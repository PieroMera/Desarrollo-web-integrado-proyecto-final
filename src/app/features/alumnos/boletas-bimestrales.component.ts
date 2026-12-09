import { Component, effect, inject, input, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { API_URL } from '../../core/config/api-url';
import { MatriculaResponse } from '../../core/models/matricula.models';

interface BoletaPublicada {
  matriculaId: number;
  anio: number;
  bimestre: number;
}

@Component({
  selector: 'app-boletas-bimestrales',
  standalone: true,
  imports: [FormsModule],
  template: `
    <section class="rounded border bg-light p-3 mb-3">
      <h6 class="fw-bold">Boletas bimestrales</h6>
      @if (administrar()) {
        @if (matriculas().length) {
          <form (ngSubmit)="publicar()" class="row g-2 align-items-end">
            <label class="col-md-4">Matrícula
              <select class="form-select" name="matricula" [(ngModel)]="matriculaId" required>
                <option [ngValue]="null">Seleccionar</option>
                @for (m of matriculas(); track m.id) {
                  <option [ngValue]="m.id">{{ m.anio }} · {{ m.grado }} {{ m.seccion }}</option>
                }
              </select>
            </label>
            <label class="col-md-2">Bimestre
              <select class="form-select" name="bimestre" [(ngModel)]="bimestre">
                @for (n of [1, 2, 3, 4]; track n) { <option [ngValue]="n">{{ n }}</option> }
              </select>
            </label>
            <label class="col-md-3">Asistencia desde
              <input type="date" class="form-control" name="desde" [(ngModel)]="desde" required>
            </label>
            <label class="col-md-3">Hasta
              <input type="date" class="form-control" name="hasta" [(ngModel)]="hasta" [min]="desde" required>
            </label>
            <div class="col-12">
              @if (bimestre === 4) {
                <p class="small text-muted mb-2">La cuarta boleta incluye el resumen anual de notas por curso.</p>
              }
              <button class="btn btn-primary" type="submit" [disabled]="ocupado() || !matriculaId || !desde || !hasta">
                {{ yaPublicada() ? 'Volver a publicar PDF' : 'Publicar PDF' }}
              </button>
            </div>
          </form>
        } @else {
          <p class="small mb-0">Este estudiante no tiene matrículas disponibles.</p>
        }
      }
      @if (cargando()) {
        <p class="small text-muted mb-0 mt-2">Cargando boletas…</p>
      } @else if (!administrar() && !error() && !publicadas().length) {
        <p class="small text-muted mb-0">Aún no hay boletas publicadas.</p>
      }
      @if (publicadas().length) {
        <div class="d-flex flex-wrap gap-2 mt-3">
          @for (boleta of publicadas(); track boleta.matriculaId + ':' + boleta.bimestre) {
            <button type="button" class="btn btn-sm btn-outline-primary" [disabled]="ocupado()"
                    (click)="descargar(boleta)">
              Descargar PDF · {{ boleta.anio }} · Bimestre {{ boleta.bimestre }}
              @if (boleta.bimestre === 4) { <span> · Resumen anual</span> }
            </button>
          }
        </div>
      }
      @if (mensaje()) { <p class="text-success small mb-0 mt-2" role="status">{{ mensaje() }}</p> }
      @if (error()) { <p class="text-danger small mb-0 mt-2" role="alert">{{ error() }}</p> }
    </section>
  `
})
export class BoletasBimestralesComponent {
  private readonly http = inject(HttpClient);
  readonly alumnoId = input.required<number>();
  readonly administrar = input(false);
  readonly matriculas = input<MatriculaResponse[]>([]);
  readonly publicadas = signal<BoletaPublicada[]>([]);
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly mensaje = signal('');
  matriculaId: number | null = null;
  bimestre = 1;
  desde = '';
  hasta = '';

  constructor() {
    effect((onCleanup) => {
      const alumnoId = this.alumnoId();
      this.matriculaId = null;
      this.publicadas.set([]);
      this.error.set('');
      this.mensaje.set('');
      this.cargando.set(true);
      const solicitud = this.http.get<BoletaPublicada[]>(this.url(alumnoId)).subscribe({
        next: (boletas) => {
          this.publicadas.set(boletas);
          this.cargando.set(false);
        },
        error: () => {
          this.error.set('No se pudieron consultar las boletas.');
          this.cargando.set(false);
        }
      });
      onCleanup(() => solicitud.unsubscribe());
    });
  }

  yaPublicada(): boolean {
    return this.publicadas().some(b => b.matriculaId === this.matriculaId && b.bimestre === this.bimestre);
  }

  publicar(): void {
    const alumnoId = this.alumnoId();
    const { matriculaId, bimestre, desde, hasta } = this;
    const matricula = this.matriculas().find(m => m.id === matriculaId);
    if (!matricula || !desde || !hasta || this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set('');
    this.mensaje.set('');
    this.http.put(this.url(alumnoId), { matriculaId, bimestre, desde, hasta }).subscribe({
      next: () => {
        this.ocupado.set(false);
        if (alumnoId !== this.alumnoId()) return;
        this.publicadas.update(lista => [
          ...lista.filter(b => b.matriculaId !== matricula.id || b.bimestre !== bimestre),
          { matriculaId: matricula.id, anio: matricula.anio, bimestre }
        ].sort((a, b) => b.anio - a.anio || b.bimestre - a.bimestre));
        this.mensaje.set('Boleta publicada. El apoderado ya puede descargarla.');
      },
      error: (error: HttpErrorResponse) => {
        this.ocupado.set(false);
        if (alumnoId !== this.alumnoId()) return;
        this.error.set(error.error?.message || 'No se pudo publicar la boleta.');
      }
    });
  }

  descargar(boleta: BoletaPublicada): void {
    if (this.ocupado()) return;
    this.ocupado.set(true);
    this.error.set('');
    this.http.get(`${this.url(this.alumnoId())}/${boleta.matriculaId}/${boleta.bimestre}/pdf`, {
      responseType: 'blob'
    }).subscribe({
      next: (pdf) => {
        const enlace = document.createElement('a');
        const url = URL.createObjectURL(pdf);
        enlace.href = url;
        enlace.download = `boleta-${boleta.anio}-bimestre-${boleta.bimestre}.pdf`;
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.ocupado.set(false);
      },
      error: () => {
        this.ocupado.set(false);
        this.error.set('No se pudo descargar la boleta.');
      }
    });
  }

  private url(id: number): string {
    return `${API_URL}/alumnos/${id}/boletas`;
  }
}
