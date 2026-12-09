import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { API_URL } from '../../core/config/api-url';

type Tipo = 'PRACTICA' | 'PARTICIPACION' | 'MENSUAL' | 'BIMESTRAL';

interface EvaluacionRegistrada {
  bimestre: number;
  tipo: Tipo;
  semana: number;
  nota: number | null;
}

@Component({
  selector: 'app-desglose-evaluaciones',
  standalone: true,
  imports: [DecimalPipe, FormsModule],
  template: `
    <section class="border rounded p-3 bg-light mb-3">
      <h6 class="fw-bold mb-3">Evaluaciones del bimestre {{ bimestre() }}</h6>
      @if (cargando()) {
        <p class="text-muted small mb-0" role="status">Cargando evaluaciones…</p>
      } @else if (error()) {
        <p class="text-danger small mb-0" role="alert">No se pudieron consultar las evaluaciones de este estudiante.</p>
      } @else if (!hayEvaluaciones()) {
        <p class="text-muted small mb-0">Aún no hay evaluaciones individuales registradas para este bimestre.</p>
      } @else {
        @if (promedioPendiente()) {
          <p class="small text-muted mb-2">
            Promedio pendiente. Falta registrar una nota en una o más categorías.
            @if (notaFinal() !== null) { La nota final que aparece arriba es un registro previo. }
          </p>
        }
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead><tr><th scope="col">Evaluación</th><th scope="col">Semana</th><th scope="col">Nota</th>
              @if (editable()) { <th scope="col">Acción</th> }
            </tr></thead>
            <tbody>
              @for (grupo of grupos(); track grupo.tipo) {
                @for (item of grupo.evaluaciones; track item.semana) {
                  <tr>
                    <td>{{ grupo.nombre }}</td><td>{{ item.semana }}</td>
                    <td>
                      @if (item.nota === null) {
                        <span class="text-muted">Ausente</span>
                      } @else {
                        <strong>{{ item.nota | number:'1.0-2' }}</strong>
                      }
                    </td>
                    @if (editable()) {
                      <td>
                        <button type="button" class="btn btn-sm btn-outline-primary" [disabled]="guardando()"
                                (click)="abrirCorreccion(item)">Corregir</button>
                      </td>
                    }
                  </tr>
                } @empty {
                  <tr><td>{{ grupo.nombre }}</td><td>—</td><td class="text-muted">Pendiente</td>
                    @if (editable()) { <td></td> }
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }
      @if (editable() && correccionActiva(); as item) {
        <form class="border rounded bg-white p-3 mt-3" (ngSubmit)="guardar(item)">
          <p class="fw-semibold mb-2">{{ nombreTipo(item.tipo) }} · Semana {{ item.semana }}</p>
          <label class="form-check mb-2">
            <input class="form-check-input" type="checkbox" name="ausente" [(ngModel)]="ausente"
                   [disabled]="guardando()">
            <span class="form-check-label">Ausente</span>
          </label>
          @if (!ausente) {
            <label class="form-label">Nota (0–20)
              <input type="number" class="form-control" name="nota" [(ngModel)]="nota" required
                     min="0" max="20" step="0.01" [disabled]="guardando()">
            </label>
          }
          <div class="d-flex gap-2">
            <button type="submit" class="btn btn-sm btn-primary" [disabled]="guardando() || (!ausente && nota === null)">
              Guardar corrección
            </button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="guardando()"
                    (click)="seleccion.set(null)">Cancelar</button>
          </div>
        </form>
      }
      @if (mensaje()) { <p class="text-success small mt-2 mb-0" role="status">{{ mensaje() }}</p> }
      @if (errorGuardar()) { <p class="text-danger small mt-2 mb-0" role="alert">{{ errorGuardar() }}</p> }
    </section>
  `
})
export class DesgloseEvaluacionesComponent {
  private readonly http = inject(HttpClient);
  readonly aulaId = input.required<number>();
  readonly cursoId = input.required<number>();
  readonly matriculaId = input.required<number>();
  readonly bimestre = input.required<number>();
  readonly notaFinal = input<number | null>(null);
  readonly editable = input(false);
  readonly cambiosGuardados = output<void>();
  readonly sinEvaluaciones = output<boolean>();
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly errorGuardar = signal('');
  readonly mensaje = signal('');
  readonly guardando = signal(false);
  readonly seleccion = signal<EvaluacionRegistrada | null>(null);
  readonly correccionActiva = computed(() => {
    const item = this.seleccion();
    return item?.bimestre === this.bimestre() ? item : null;
  });
  ausente = false;
  nota: number | null = null;
  private readonly evaluaciones = signal<EvaluacionRegistrada[]>([]);
  private readonly categorias: { tipo: Tipo; nombre: string }[] = [
    { tipo: 'PRACTICA', nombre: 'Práctica' },
    { tipo: 'PARTICIPACION', nombre: 'Participación' },
    { tipo: 'MENSUAL', nombre: 'Examen mensual' },
    { tipo: 'BIMESTRAL', nombre: 'Examen bimestral' }
  ];
  private readonly evaluacionesDelBimestre = computed(() =>
    this.evaluaciones().filter(e => e.bimestre === this.bimestre())
  );
  readonly hayEvaluaciones = computed(() => this.evaluacionesDelBimestre().length > 0);
  readonly grupos = computed(() => this.categorias.map(categoria => ({
    ...categoria,
    evaluaciones: this.evaluacionesDelBimestre().filter(e => e.tipo === categoria.tipo)
  })));
  readonly promedioPendiente = computed(() =>
    this.grupos().some(grupo => !grupo.evaluaciones.some(item => item.nota !== null))
  );

  constructor() {
    effect(() => this.sinEvaluaciones.emit(!this.cargando() && !this.error() && !this.hayEvaluaciones()));
    effect(onCleanup => {
      const ruta = this.ruta();
      this.evaluaciones.set([]);
      this.seleccion.set(null);
      this.errorGuardar.set('');
      this.mensaje.set('');
      this.cargando.set(true);
      this.error.set(false);
      const solicitud = this.http.get<EvaluacionRegistrada[]>(ruta).subscribe({
        next: evaluaciones => {
          this.evaluaciones.set(evaluaciones);
          this.cargando.set(false);
        },
        error: () => {
          this.error.set(true);
          this.cargando.set(false);
        }
      });
      onCleanup(() => solicitud.unsubscribe());
    });
  }

  abrirCorreccion(item: EvaluacionRegistrada): void {
    this.nota = item.nota;
    this.ausente = item.nota === null;
    this.seleccion.set(item);
    this.mensaje.set('');
    this.errorGuardar.set('');
  }

  guardar(item: EvaluacionRegistrada): void {
    if (this.guardando()) return;
    const nota = this.ausente ? null : this.nota;
    if (!this.ausente && (nota === null || !Number.isFinite(nota) || nota < 0 || nota > 20)) {
      this.errorGuardar.set('Ingresa una nota entre 0 y 20.');
      return;
    }
    const ruta = this.ruta();
    this.errorGuardar.set('');
    this.guardando.set(true);
    this.http.patch<EvaluacionRegistrada[]>(`${ruta}/${item.bimestre}/${item.tipo}/${item.semana}`, { nota })
      .subscribe({
        next: evaluaciones => {
          this.guardando.set(false);
          if (ruta !== this.ruta()) return;
          this.evaluaciones.set(evaluaciones);
          this.seleccion.set(null);
          this.mensaje.set('Corrección guardada.');
          this.cambiosGuardados.emit();
        },
        error: (error: HttpErrorResponse) => {
          this.guardando.set(false);
          if (ruta === this.ruta()) this.errorGuardar.set(error.error?.message || 'No se pudo guardar la corrección.');
        }
      });
  }

  nombreTipo(tipo: Tipo): string {
    return this.categorias.find(c => c.tipo === tipo)?.nombre ?? tipo;
  }

  private ruta(): string {
    return `${API_URL}/aulas/${this.aulaId()}/cursos/${this.cursoId()}/evaluaciones/matriculas/${this.matriculaId()}`;
  }
}
