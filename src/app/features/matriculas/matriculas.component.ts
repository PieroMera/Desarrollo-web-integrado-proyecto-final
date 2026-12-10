import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { MatriculaService } from '../../core/services/matricula.service';
import { AlumnoService } from '../../core/services/alumno.service';
import { AcademicoService } from '../../core/services/academico.service';
import { AuthService } from '../../core/services/auth.service';
import { EstadoMatricula, MatriculaResponse, MatriculaRequest } from '../../core/models/matricula.models';
import { AlumnoResponse } from '../../core/models/alumno.models';
import { AulaResponse } from '../../core/models/academico.models';

export type OrdenMatricula = 'id_asc' | 'id_desc' | 'grado' | 'alumno' | 'fecha_desc';

@Component({
  selector: 'app-matriculas',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule, RouterModule],
  templateUrl: './matriculas.component.html',
  styleUrls: ['./matriculas.component.css']
})
export class MatriculasComponent implements OnInit {
  matriculaService = inject(MatriculaService);
  alumnoService = inject(AlumnoService);
  academicoService = inject(AcademicoService);
  authService = inject(AuthService);
  private fb = inject(FormBuilder);

  matriculas = signal<MatriculaResponse[]>([]);
  alumnos = signal<AlumnoResponse[]>([]);
  aulas = signal<AulaResponse[]>([]);
  isLoading = signal<boolean>(false);
  modalAbierto = signal<boolean>(false);

  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);

  // Filtros y ordenamiento
  busqueda = signal<string>('');
  filtroAulaId = signal<number | 'TODAS'>('TODAS');
  filtroEstado = signal<EstadoMatricula | 'TODOS'>('TODOS');
  ordenPor = signal<OrdenMatricula>('id_asc');
  aulaSeleccionadaModal = signal<number | null>(null);
  alumnoSeleccionadoModal = signal<number | null>(null);
  busquedaModalAlumno = signal<string>('');

  matForm = this.fb.group({
    alumnoId: [null as number | null, [Validators.required]],
    aulaId: [null as number | null, [Validators.required]]
  });

  // Alumnos activos que aún NO tienen una matrícula activa
  alumnosSinMatricula = computed(() => {
    const idsMatriculados = new Set(
      this.matriculas()
        .filter(m => m.estado === 'ACTIVA')
        .map(m => m.alumnoId)
    );
    return this.alumnos()
      .filter(a => !idsMatriculados.has(a.id))
      .sort((a, b) => `${a.apellidos} ${a.nombres}`.localeCompare(`${b.apellidos} ${b.nombres}`));
  });

  // Alumnos disponibles en el modal según el aula/año seleccionado
  alumnosDisponiblesModal = computed(() => {
    const aulaId = this.aulaSeleccionadaModal();
    const aula = aulaId ? this.aulas().find(au => au.id === aulaId) : undefined;

    const idsExcluidos = new Set(
      this.matriculas()
        .filter(m => {
          if (aula) {
            return m.anio === aula.anio && m.estado !== 'RETIRADA';
          }
          return m.estado === 'ACTIVA';
        })
        .map(m => m.alumnoId)
    );

    return this.alumnos()
      .filter(a => !idsExcluidos.has(a.id))
      .sort((a, b) => `${a.apellidos} ${a.nombres}`.localeCompare(`${b.apellidos} ${b.nombres}`));
  });

  alumnosModalFiltrados = computed(() => {
    const term = this.busquedaModalAlumno().trim().toLowerCase();
    const lista = this.alumnosDisponiblesModal();
    if (!term) return lista;
    return lista.filter(a =>
      `${a.apellidos} ${a.nombres}`.toLowerCase().includes(term) ||
      a.codigoAlumno.toLowerCase().includes(term)
    );
  });

  resumenMatriculaModal = computed(() => {
    const alumnoId = this.alumnoSeleccionadoModal();
    const aulaId = this.aulaSeleccionadaModal();
    if (!alumnoId || !aulaId) return null;
    const alumno = this.alumnos().find(a => a.id === alumnoId);
    const aula = this.aulas().find(au => au.id === aulaId);
    if (!alumno || !aula) return null;
    return { alumno, aula };
  });

  // Conteo de matrículas activas por aula
  conteoPorAula = computed(() => {
    const mapa = new Map<number, number>();
    for (const m of this.matriculas()) {
      if (m.estado === 'ACTIVA') {
        mapa.set(m.aulaId, (mapa.get(m.aulaId) ?? 0) + 1);
      }
    }
    return mapa;
  });

  aulasOrdenadas = computed(() => {
    return [...this.aulas()].sort((a, b) => {
      if (a.anio !== b.anio) return b.anio - a.anio;
      if (a.nivel !== b.nivel) return a.nivel - b.nivel;
      return a.seccion.localeCompare(b.seccion);
    });
  });

  totalActivas = computed(() => this.matriculas().filter(m => m.estado === 'ACTIVA').length);

  aulasConMatriculasCount = computed(() => {
    return new Set(this.matriculas().filter(m => m.estado === 'ACTIVA').map(m => m.aulaId)).size;
  });

  matriculasFiltradas = computed(() => {
    const term = this.busqueda().trim().toLowerCase();
    const aulaId = this.filtroAulaId();
    const estado = this.filtroEstado();
    const orden = this.ordenPor();

    const filtradas = this.matriculas().filter(m => {
      if (aulaId !== 'TODAS' && m.aulaId !== aulaId) return false;
      if (estado !== 'TODOS' && m.estado !== estado) return false;
      if (term) {
        const coincide =
          m.alumno.toLowerCase().includes(term) ||
          m.codigoAlumno.toLowerCase().includes(term) ||
          `#${m.id}`.includes(term) ||
          `${m.grado} ${m.seccion}`.toLowerCase().includes(term);
        if (!coincide) return false;
      }
      return true;
    });

    return [...filtradas].sort((a, b) => {
      switch (orden) {
        case 'id_asc':
          return a.id - b.id;
        case 'id_desc':
          return b.id - a.id;
        case 'grado': {
          const cmpGrado = `${a.grado} ${a.seccion}`.localeCompare(`${b.grado} ${b.seccion}`);
          return cmpGrado !== 0 ? cmpGrado : a.alumno.localeCompare(b.alumno);
        }
        case 'alumno':
          return a.alumno.localeCompare(b.alumno);
        case 'fecha_desc':
          return b.fechaMatricula.localeCompare(a.fechaMatricula) || b.id - a.id;
        default:
          return a.id - b.id;
      }
    });
  });

  ngOnInit(): void {
    this.cargarDatos();
  }

  cargarDatos(): void {
    this.isLoading.set(true);
    this.matriculaService.getMatriculas().subscribe({
      next: (data) => {
        this.matriculas.set(data);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });

    this.alumnoService.getAlumnos().subscribe({
      next: (data) => this.alumnos.set(data.filter(a => a.estado === 'ACTIVO')),
      error: () => {}
    });

    this.academicoService.getAulas().subscribe({
      next: (data) => this.aulas.set(data),
      error: () => {}
    });
  }

  seleccionarAlumnoModal(alumnoId: number): void {
    this.alumnoSeleccionadoModal.set(alumnoId);
    this.matForm.patchValue({ alumnoId });
  }

  seleccionarAulaModal(aula: AulaResponse): void {
    if (this.getOcupacionAula(aula.id) >= aula.capacidad) return;
    this.aulaSeleccionadaModal.set(aula.id);
    this.matForm.patchValue({ aulaId: aula.id });
    const alumnoIdActual = this.alumnoSeleccionadoModal();
    if (alumnoIdActual && !this.alumnosDisponiblesModal().some(a => a.id === alumnoIdActual)) {
      this.alumnoSeleccionadoModal.set(null);
      this.matForm.patchValue({ alumnoId: null });
    }
  }

  getPorcentajeOcupacion(aula: AulaResponse): number {
    if (!aula.capacidad) return 0;
    return Math.min(100, Math.round((this.getOcupacionAula(aula.id) / aula.capacidad) * 100));
  }

  onAulaModalChange(aulaId: number | null): void {
    this.aulaSeleccionadaModal.set(aulaId);
    const alumnoIdActual = this.matForm.value.alumnoId;
    if (alumnoIdActual && !this.alumnosDisponiblesModal().some(a => a.id === alumnoIdActual)) {
      this.alumnoSeleccionadoModal.set(null);
      this.matForm.patchValue({ alumnoId: null });
    }
  }

  limpiarFiltros(): void {
    this.busqueda.set('');
    this.filtroAulaId.set('TODAS');
    this.filtroEstado.set('TODOS');
    this.ordenPor.set('id_asc');
  }

  getOcupacionAula(aulaId: number): number {
    return this.conteoPorAula().get(aulaId) ?? 0;
  }

  getIniciales(nombre: string): string {
    const partes = nombre.trim().split(/\s+/);
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return `${partes[0][0] ?? ''}${partes[1][0] ?? ''}`.toUpperCase();
  }

  getEstadoBadgeClass(estado: EstadoMatricula): string {
    switch (estado) {
      case 'ACTIVA':
        return 'bg-success-subtle text-success border border-success';
      case 'RETIRADA':
        return 'bg-danger-subtle text-danger border border-danger';
      case 'FINALIZADA':
        return 'bg-secondary-subtle text-secondary border border-secondary';
      default:
        return 'bg-light text-dark border';
    }
  }

  abrirModal(): void {
    this.matForm.reset({ alumnoId: null, aulaId: null });
    this.aulaSeleccionadaModal.set(null);
    this.alumnoSeleccionadoModal.set(null);
    this.busquedaModalAlumno.set('');
    this.mensajeError.set(null);
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    this.modalAbierto.set(false);
  }

  guardar(): void {
    if (this.matForm.invalid) {
      this.matForm.markAllAsTouched();
      return;
    }

    const payload: MatriculaRequest = {
      alumnoId: Number(this.matForm.value.alumnoId),
      aulaId: Number(this.matForm.value.aulaId)
    };

    this.matriculaService.createMatricula(payload).subscribe({
      next: (nueva) => {
        this.mensajeExito.set(`Alumno ${nueva.alumno} matriculado exitosamente en ${nueva.grado} "${nueva.seccion}".`);
        this.cerrarModal();
        this.cargarDatos();
      },
      error: (err) => {
        this.mensajeError.set(err.error?.message || 'Error al procesar matrícula.');
      }
    });
  }
}
