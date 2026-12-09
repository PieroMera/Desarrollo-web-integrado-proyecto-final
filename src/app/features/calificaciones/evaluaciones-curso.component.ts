import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { API_URL } from '../../core/config/api-url';
import { MatriculaResponse } from '../../core/models/matricula.models';

type Tipo = 'PRACTICA' | 'PARTICIPACION' | 'MENSUAL' | 'BIMESTRAL';
type Estado = 'PENDIENTE' | 'AUSENTE' | 'CALIFICADA';
interface Marca { matriculaId: number; estado: Estado; nota: number | null; }
interface NotaGuardada { matriculaId: number; tipo: Tipo; semana: number; nota: number | null; }
interface Planilla {
  evaluaciones: NotaGuardada[];
  promedios: { matriculaId: number; nota: number; calculada: boolean }[];
}

@Component({
  selector: 'app-evaluaciones-curso',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="card mb-4">
      <div class="card-body">
        <h5 class="card-title">Evaluaciones del curso</h5>
        <p class="text-muted">{{ contexto() }}</p>
        <fieldset class="row g-3 mb-3" [disabled]="guardando()">
          <label class="col-md-3">Bimestre
            <select class="form-select" [ngModel]="bimestre()" (ngModelChange)="bimestre.set($event)">
              @for (n of bimestres; track n) { <option [ngValue]="n">{{ n }}</option> }
            </select>
          </label>
          <label class="col-md-5">Evaluación
            <select class="form-select" [ngModel]="tipo()" (ngModelChange)="tipo.set($event)">
              @for (opcion of tipos; track opcion.id) { <option [ngValue]="opcion.id">{{ opcion.nombre }}</option> }
            </select>
          </label>
          <label class="col-md-4">Semana
            <select class="form-select" [ngModel]="semanaActiva()" (ngModelChange)="semana.set($event)"
                    [disabled]="semanasDisponibles().length === 1">
              @for (n of semanasDisponibles(); track n) { <option [ngValue]="n">{{ n }}</option> }
            </select>
          </label>
        </fieldset>
        @if (cargando()) {
          <p class="text-muted" role="status">Cargando planilla…</p>
        } @else if (!matriculas().length && !error()) {
          <p class="text-muted mb-0">No hay matrículas activas en esta aula.</p>
        } @else if (planilla()) {
          <p class="small text-muted">El promedio se calcula cuando hay al menos una nota en cada categoría.
            Las ausencias y las evaluaciones pendientes quedan fuera del cálculo.</p>
          <input class="form-control mb-3" type="search" aria-label="Filtrar estudiantes"
                 placeholder="Buscar estudiante por nombre o código" [ngModel]="busqueda()"
                 (ngModelChange)="busqueda.set($event)" />
          <div class="table-responsive">
            <table class="table align-middle">
              <thead><tr><th>Estudiante</th><th>Estado</th><th>Nota (0–20)</th><th>Nota bimestral</th><th>Resumen</th></tr></thead>
              <tbody>
                @for (m of alumnosVisibles(); track m.id) {
                  @let marca = marcaActual(m.id);
                  <tr>
                    <th scope="row">{{ m.alumno }}</th>
                    <td>
                      <select class="form-select" [attr.aria-label]="'Estado de ' + m.alumno"
                              [ngModel]="marca.estado" (ngModelChange)="cambiarEstado(m.id, $event)"
                              [disabled]="guardando()">
                        <option value="PENDIENTE">Pendiente</option>
                        <option value="CALIFICADA">Calificada</option>
                        <option value="AUSENTE">Ausente</option>
                      </select>
                    </td>
                    <td>
                      <input type="number" class="form-control" min="0" max="20" step="0.01"
                             [attr.aria-label]="'Nota de ' + m.alumno" [ngModel]="marca.nota"
                             (ngModelChange)="editar(m.id, 'CALIFICADA', $event)"
                             [disabled]="marca.estado !== 'CALIFICADA' || guardando()" />
                    </td>
                    <td>
                      @if (promedios().get(m.id); as promedio) {
                        {{ promedio.nota }}
                        @if (!promedio.calculada) {
                          <small class="d-block text-muted">Nota previa · promedio pendiente</small>
                        }
                      } @else {
                        Pendiente
                      }
                    </td>
                    <td>
                      <button type="button" class="btn btn-outline-secondary btn-sm"
                              [disabled]="guardando() || borradores().size > 0" (click)="verResumen.emit(m)">Ver resumen</button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="text-muted">No hay estudiantes que coincidan con la búsqueda.</td></tr>
                }
              </tbody>
            </table>
          </div>
          <button type="button" class="btn btn-primary" [disabled]="guardando() || !cambios().size"
                  (click)="guardar()">Guardar evaluaciones</button>
        }
        @if (mensaje()) { <p class="text-success mt-2 mb-0" role="status">{{ mensaje() }}</p> }
        @if (error()) { <p class="text-danger mt-2 mb-0" role="alert">{{ error() }}</p> }
      </div>
    </section>
  `
})
export class EvaluacionesCursoComponent {
  private readonly http = inject(HttpClient);
  readonly aulaId = input.required<number>();
  readonly cursoId = input.required<number>();
  readonly matriculas = input.required<MatriculaResponse[]>();
  readonly contexto = input.required<string>();
  readonly version = input(0);
  readonly verResumen = output<MatriculaResponse>();
  readonly busqueda = signal('');
  readonly alumnosVisibles = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    return this.matriculas().filter(m => m.alumno.toLowerCase().includes(texto)
      || m.codigoAlumno.toLowerCase().includes(texto));
  });
  readonly bimestre = signal(1);
  readonly tipo = signal<Tipo>('PRACTICA');
  readonly semana = signal(1);
  readonly bimestres = [1, 2, 3, 4];
  readonly tipos: { id: Tipo; nombre: string }[] = [
    { id: 'PRACTICA', nombre: 'Práctica (30 %)' },
    { id: 'PARTICIPACION', nombre: 'Participación (15 %)' },
    { id: 'MENSUAL', nombre: 'Examen mensual (20 %)' },
    { id: 'BIMESTRAL', nombre: 'Examen bimestral (35 %)' }
  ];
  readonly semanasDisponibles = computed(() =>
    this.tipo() === 'MENSUAL' ? [4] : this.tipo() === 'BIMESTRAL' ? [8] : [1, 2, 3, 4, 5, 6, 7, 8]
  );
  readonly semanaActiva = computed(() =>
    this.semanasDisponibles().includes(this.semana()) ? this.semana() : this.semanasDisponibles()[0]
  );
  readonly planilla = signal<Planilla | null>(null);
  readonly borradores = signal(new Map<string, Map<number, Marca>>());
  readonly cambios = computed(() => this.borradores().get(this.clave()) ?? new Map<number, Marca>());
  readonly guardando = signal(false);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  readonly promedios = computed(() => new Map(this.planilla()?.promedios.map(p => [p.matriculaId, p])));
  private readonly notasActuales = computed(() => new Map(
    this.planilla()?.evaluaciones.filter(n => n.tipo === this.tipo() && n.semana === this.semanaActiva())
      .map(n => [n.matriculaId, n])
  ));

  constructor() {
    effect(onCleanup => {
      this.version();
      const url = this.url();
      this.planilla.set(null);
      this.error.set('');
      this.mensaje.set('');
      this.cargando.set(true);
      const carga = this.http.get<Planilla>(url).subscribe({
        next: planilla => {
          this.planilla.set(planilla);
          this.cargando.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.error.set(error.error?.message || 'No se pudo cargar la planilla.');
          this.cargando.set(false);
        }
      });
      onCleanup(() => carga.unsubscribe());
    });
  }

  marcaActual(id: number): Marca {
    const editada = this.cambios().get(id);
    if (editada) return editada;
    const nota = this.notasActuales().get(id);
    if (!nota) return { matriculaId: id, estado: 'PENDIENTE', nota: null };
    return { matriculaId: id, estado: nota.nota === null ? 'AUSENTE' : 'CALIFICADA', nota: nota.nota };
  }

  cambiarEstado(id: number, estado: Estado): void {
    this.editar(id, estado, estado === 'CALIFICADA' ? this.marcaActual(id).nota : null);
  }

  editar(matriculaId: number, estado: Estado, nota: number | null): void {
    const clave = this.clave();
    const cambios = new Map(this.cambios());
    cambios.set(matriculaId, { matriculaId, estado, nota });
    this.borradores.update(borradores => new Map(borradores).set(clave, cambios));
    this.mensaje.set('');
    this.error.set('');
  }

  guardar(): void {
    if (this.guardando()) return;
    const url = this.url();
    const clave = this.clave();
    const marcas = [...this.cambios().values()];
    if (marcas.some(m => m.estado === 'CALIFICADA' && (m.nota === null || m.nota < 0 || m.nota > 20))) {
      this.error.set('Completa las notas de los alumnos marcados como calificados.');
      return;
    }
    this.guardando.set(true);
    this.error.set('');
    this.http.put<Planilla>(url, { tipo: this.tipo(), semana: this.semanaActiva(), marcas }).subscribe({
      next: planilla => {
        this.borradores.update(borradores => {
          const actualizados = new Map(borradores);
          actualizados.delete(clave);
          return actualizados;
        });
        if (this.url() === url) this.planilla.set(planilla);
        this.guardando.set(false);
        this.mensaje.set('Evaluaciones guardadas y promedios actualizados.');
      },
      error: (error: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(error.error?.message || 'No se pudieron guardar las evaluaciones.');
      }
    });
  }

  private clave(): string {
    return `${this.url()}/${this.tipo()}/${this.semanaActiva()}`;
  }

  private url(): string {
    return `${API_URL}/aulas/${this.aulaId()}/cursos/${this.cursoId()}/evaluaciones/${this.bimestre()}`;
  }
}
