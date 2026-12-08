import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { HorarioComponent } from '../horario/horario.component';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AcademicoService } from '../../core/services/academico.service';
import { MatriculaService } from '../../core/services/matricula.service';
import { DocenteService } from '../../core/services/docente.service';
import { AuthService } from '../../core/services/auth.service';
import { AulaResponse, AulaRequest, GradoResponse, AnioLectivoResponse, AsignacionResponse, CursoResponse, AsignacionRequest } from '../../core/models/academico.models';
import { MatriculaResponse } from '../../core/models/matricula.models';
import { DocenteResponse } from '../../core/models/docente.models';

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-aulas',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, HorarioComponent],
  templateUrl: './aulas.component.html',
  styleUrls: ['./aulas.component.css']
})
export class AulasComponent implements OnInit {
  academicoService = inject(AcademicoService);
  matriculaService = inject(MatriculaService);
  docenteService = inject(DocenteService);
  authService = inject(AuthService);
  private fb = inject(FormBuilder);

  aulas = signal<AulaResponse[]>([]);
  grados = signal<GradoResponse[]>([]);
  anios = signal<AnioLectivoResponse[]>([]);
  matriculas = signal<MatriculaResponse[]>([]);
  asignaciones = signal<AsignacionResponse[]>([]);
  cursos = signal<CursoResponse[]>([]);
  docentes = signal<DocenteResponse[]>([]);

  aulaSeleccionada = signal<AulaResponse | null>(null);
  isLoading = signal<boolean>(false);
  modalAbierto = signal<boolean>(false);
  modalAsignarAbierto = signal(false);
  cargandoOpciones = signal(false);
  opcionesListas = signal(false);
  guardandoAsignacion = signal(false);
  errorAsignacion = signal('');

  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);

  isDocente(): boolean {
    return this.authService.hasRole('DOCENTE') && !this.authService.hasAnyRole(['ADMIN', 'DIRECTOR']);
  }

  asignacionesDocente = computed(() => {
    if (!this.isDocente()) return [];
    const user = this.authService.currentUser();
    if (!user) return [];
    const normApellidos = normalizar(user.apellidos);
    return this.asignaciones().filter(a => normalizar(a.docente).includes(normApellidos));
  });

  aulasAMostrar = computed(() => {
    if (!this.isDocente()) {
      return this.aulas();
    }
    const aulaIds = new Set(this.asignacionesDocente().map(a => a.aulaId));
    return this.aulas().filter(a => aulaIds.has(a.id));
  });

  asignacionesDelAula = computed(() =>
    this.asignaciones().filter(asignacion => asignacion.aulaId === this.aulaSeleccionada()?.id)
  );

  alumnosDelAula = computed(() => {
    const aula = this.aulaSeleccionada();
    if (!aula) return [];
    return this.matriculas().filter(m => m.aulaId === aula.id);
  });

  aulaForm = this.fb.group({
    gradoId: [null as number | null, [Validators.required]],
    anioLectivoId: [null as number | null, [Validators.required]],
    seccion: ['', [Validators.required, Validators.maxLength(5)]],
    capacidad: [25, [Validators.required, Validators.min(1)]]
  });

  asignarForm = this.fb.group({
    aulaId: [null as number | null, [Validators.required]],
    cursoId: [null as number | null, [Validators.required]],
    docenteId: [null as number | null, [Validators.required]]
  });

  private aulaDestino = toSignal(this.asignarForm.controls.aulaId.valueChanges, { initialValue: null });

  cursosPorAsignar = computed(() => {
    const aulaId = this.aulaDestino();
    if (!aulaId || !this.opcionesListas()) return [];
    const yaAsignados = new Set(this.asignaciones()
      .filter(asignacion => asignacion.aulaId === aulaId)
      .map(asignacion => asignacion.cursoId));
    return this.cursos().filter(curso => !yaAsignados.has(curso.id));
  });

  constructor() {
    this.asignarForm.controls.aulaId.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.asignarForm.controls.cursoId.reset();
    });
  }

  ngOnInit(): void {
    this.cargarDatos();
  }

  cargarDatos(): void {
    this.isLoading.set(true);
    this.academicoService.getAulas().subscribe({
      next: (data) => {
        this.aulas.set(data);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });

    this.academicoService.getGrados().subscribe({
      next: (data) => this.grados.set(data),
      error: () => {}
    });

    this.academicoService.getAniosLectivos().subscribe({
      next: (data) => this.anios.set(data),
      error: () => {}
    });

    this.matriculaService.getMatriculas().subscribe({
      next: (data) => this.matriculas.set(data),
      error: () => {}
    });

    this.academicoService.getAsignaciones().subscribe({
      next: (data) => this.asignaciones.set(data),
      error: () => {}
    });

  }

  seleccionarAula(aula: AulaResponse): void {
    if (this.aulaSeleccionada()?.id === aula.id) {
      this.aulaSeleccionada.set(null);
    } else {
      this.aulaSeleccionada.set(aula);
    }
  }

  contarAlumnos(aulaId: number): number {
    return this.matriculas().filter(m => m.aulaId === aulaId).length;
  }

  getCursosEnAula(aulaId: number): string[] {
    if (this.isDocente()) {
      return this.asignacionesDocente().filter(a => a.aulaId === aulaId).map(a => a.curso);
    }
    return this.asignaciones().filter(a => a.aulaId === aulaId).map(a => `${a.curso} (${a.docente})`);
  }

  abrirModal(): void {
    const anioActivo = this.anios().find(a => a.activo)?.id || null;
    this.aulaForm.reset({
      gradoId: this.grados()[0]?.id || null,
      anioLectivoId: anioActivo,
      seccion: 'A',
      capacidad: 25
    });
    this.mensajeError.set(null);
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    this.modalAbierto.set(false);
  }

  abrirModalAsignar(aulaId?: number): void {
    this.asignarForm.reset({
      aulaId: aulaId || this.aulaSeleccionada()?.id || this.aulas()[0]?.id || null,
      cursoId: null,
      docenteId: null
    });
    this.mensajeError.set(null);
    this.modalAsignarAbierto.set(true);
    this.cargarOpcionesAsignacion();
  }

  cargarOpcionesAsignacion(): void {
    if (this.cargandoOpciones()) return;
    this.errorAsignacion.set('');
    this.opcionesListas.set(false);
    this.cargandoOpciones.set(true);
    forkJoin({
      asignaciones: this.academicoService.getAsignaciones(),
      cursos: this.academicoService.getCursos(),
      docentes: this.docenteService.getDocentes()
    }).subscribe({
      next: ({ asignaciones, cursos, docentes }) => {
        this.asignaciones.set(asignaciones);
        this.cursos.set(cursos);
        this.docentes.set(docentes);
        this.opcionesListas.set(true);
        this.cargandoOpciones.set(false);
        const cursoId = this.asignarForm.controls.cursoId.value;
        if (cursoId && !this.cursosPorAsignar().some(curso => curso.id === cursoId)) {
          this.asignarForm.controls.cursoId.reset();
        }
      },
      error: err => {
        this.errorAsignacion.set(err.error?.message || 'No se pudieron cargar los cursos y docentes.');
        this.cargandoOpciones.set(false);
      }
    });
  }

  cerrarModalAsignar(): void {
    this.modalAsignarAbierto.set(false);
  }

  guardarAsignacion(): void {
    if (this.guardandoAsignacion() || !this.opcionesListas()) return;
    if (this.asignarForm.invalid) {
      this.asignarForm.markAllAsTouched();
      return;
    }

    const payload: AsignacionRequest = {
      aulaId: Number(this.asignarForm.value.aulaId),
      cursoId: Number(this.asignarForm.value.cursoId),
      docenteId: Number(this.asignarForm.value.docenteId)
    };

    if (!this.cursosPorAsignar().some(curso => curso.id === payload.cursoId)) {
      this.errorAsignacion.set('Selecciona un curso disponible para esta sección.');
      return;
    }

    this.errorAsignacion.set('');
    this.guardandoAsignacion.set(true);
    this.academicoService.createAsignacion(payload).subscribe({
      next: (nueva) => {
        this.mensajeExito.set(`Curso "${nueva.curso}" asignado exitosamente al aula ${nueva.aula} con el docente ${nueva.docente}.`);
        this.asignaciones.update(asignaciones => [...asignaciones, nueva]);
        this.guardandoAsignacion.set(false);
        this.cerrarModalAsignar();
      },
      error: (err) => {
        this.guardandoAsignacion.set(false);
        if (err.status === 409) this.cargarOpcionesAsignacion();
        this.errorAsignacion.set(err.error?.message || 'Error al asignar curso al aula.');
      }
    });
  }

  guardar(): void {
    if (this.aulaForm.invalid) {
      this.aulaForm.markAllAsTouched();
      return;
    }

    const payload: AulaRequest = {
      gradoId: Number(this.aulaForm.value.gradoId),
      anioLectivoId: Number(this.aulaForm.value.anioLectivoId),
      seccion: this.aulaForm.value.seccion!.toUpperCase(),
      capacidad: Number(this.aulaForm.value.capacidad)
    };

    this.academicoService.createAula(payload).subscribe({
      next: (nueva) => {
        this.mensajeExito.set(`Aula ${nueva.grado} - "${nueva.seccion}" registrada.`);
        this.cerrarModal();
        this.cargarDatos();
      },
      error: (err) => {
        this.mensajeError.set(err.error?.message || 'Error al crear aula.');
      }
    });
  }
}