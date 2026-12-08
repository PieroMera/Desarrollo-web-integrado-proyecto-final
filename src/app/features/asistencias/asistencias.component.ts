import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { AlumnoService } from '../../core/services/alumno.service';
import { AsistenciaService } from '../../core/services/asistencia.service';
import { AcademicoService } from '../../core/services/academico.service';
import { MatriculaService } from '../../core/services/matricula.service';
import { AuthService } from '../../core/services/auth.service';
import { AsistenciaRequest, AsistenciaResponse, EstadoAsistencia, ETIQUETA_JUSTIFICACION } from '../../core/models/asistencia.models';
import { CursoResponse, AulaResponse, AsignacionResponse, BloqueHorario } from '../../core/models/academico.models';
import { MatriculaResponse } from '../../core/models/matricula.models';

interface AlumnoHistorial {
  alumno: string;
  codigoAlumno: string;
  grado?: string;
  seccion?: string;
  anio?: number;
}

function getFechaLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-asistencias',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './asistencias.component.html',
  styleUrls: ['./asistencias.component.css']
})
export class AsistenciasComponent implements OnInit {
  asistenciaService = inject(AsistenciaService);
  private route = inject(ActivatedRoute);
  private alumnoService = inject(AlumnoService);
  alumnoDesdeFicha = signal(false);
  academicoService = inject(AcademicoService);
  matriculaService = inject(MatriculaService);
  authService = inject(AuthService);

  // Datos base
  cursos = signal<CursoResponse[]>([]);
  aulas = signal<AulaResponse[]>([]);
  asignaciones = signal<AsignacionResponse[]>([]);
  matriculas = signal<MatriculaResponse[]>([]);
  asistencias = signal<AsistenciaResponse[]>([]);

  // Selección activa del flujo jerárquico (Paso 1 -> Paso 2 -> Paso 3)
  cursoSeleccionado = signal<CursoResponse | null>(null);
  aulaSeleccionada = signal<AulaResponse | null>(null);
  fecha = signal<string>(getFechaLocal());
  horarioAula = signal<BloqueHorario[]>([]);
  bloqueSeleccionado = signal<number | null>(null);
  cargandoHorario = signal(false);
  errorHorario = signal('');

  clasesDelDia = computed(() => {
    const fecha = this.fecha();
    const dia = new Date(fecha + 'T00:00:00Z').getUTCDay();
    const cursoId = this.cursoSeleccionado()?.id;
    const docentes = this.isDocente() ? new Set(this.asignacionesDocente().map(a => a.docenteId)) : null;
    return this.horarioAula().filter(bloque =>
      bloque.cursoId === cursoId && bloque.dia === dia && (!docentes || docentes.has(bloque.docenteId))
    );
  });

  // Filtros
  filtroTexto = signal<string>('');

  // Modales y estados
  etiquetasJustificacion = ETIQUETA_JUSTIFICACION;
  revisandoJustificacion = signal(false);
  errorHistorial = signal('');
  edicionHistorial = signal<AsistenciaResponse | null>(null);
  estadoCorreccion = signal<EstadoAsistencia>('ASISTIO');
  observacionCorreccion = signal('');
  guardandoCorreccion = signal(false);
  estadosCorreccion: EstadoAsistencia[] = ['ASISTIO', 'TARDANZA', 'FALTA', 'JUSTIFICADA'];
  alumnoHistorial = signal<AlumnoHistorial | null>(null);
  historialAsistencias = signal<AsistenciaResponse[]>([]);
  cargandoHistorial = signal<boolean>(false);

  alumnoObservacion = signal<MatriculaResponse | null>(null);
  textoObservacion = signal<string>('');

  // Estados de carga y mensajes
  cargando = signal<boolean>(false);
  guardandoAlumnoId = signal<number | null>(null);
  marcandoTodos = signal<boolean>(false);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);

  isDocente(): boolean {
    return this.authService.hasRole('DOCENTE') && !this.authService.hasAnyRole(['ADMIN', 'DIRECTOR']);
  }

  // Asignaciones del docente logueado
  asignacionesDocente = computed(() => {
    if (!this.isDocente()) return [];
    const user = this.authService.currentUser();
    if (!user) return [];
    const normApellidos = normalizar(user.apellidos);
    return this.asignaciones().filter(a => normalizar(a.docente).includes(normApellidos));
  });

  // PASO 1: Cursos disponibles para mostrar en las tarjetas
  cursosDisponibles = computed(() => {
    if (!this.isDocente()) {
      return this.cursos();
    }
    const misCursoIds = new Set(this.asignacionesDocente().map(a => a.cursoId));
    return this.cursos().filter(c => misCursoIds.has(c.id));
  });

  // PASO 2: Aulas donde se dicta el curso seleccionado
  aulasDisponibles = computed(() => {
    const curso = this.cursoSeleccionado();
    if (!curso) return [];

    let asigs = this.asignaciones();
    if (this.isDocente()) {
      asigs = this.asignacionesDocente();
    }

    const aulaIdsDelCurso = new Set(
      asigs.filter(a => a.cursoId === curso.id).map(a => a.aulaId)
    );

    return this.aulas().filter(au => aulaIdsDelCurso.has(au.id));
  });

  // PASO 3: Estudiantes del aula seleccionada filtrados por texto
  alumnosDelAula = computed(() => {
    const aula = this.aulaSeleccionada();
    if (!aula) return [];

    let list = this.matriculas().filter(m => m.aulaId === aula.id && m.estado === 'ACTIVA');
    const q = normalizar(this.filtroTexto());
    if (q) {
      list = list.filter(m =>
        normalizar(m.alumno).includes(q) || normalizar(m.codigoAlumno).includes(q)
      );
    }
    return list;
  });

  // Mapa de asistencias indexado por matriculaId para acceso instantáneo O(1)
  asistenciasMap = computed(() => {
    const mapa = new Map<number, AsistenciaResponse>();
    for (const a of this.asistencias()) {
      mapa.set(a.matriculaId, a);
    }
    return mapa;
  });

  // Resumen del día (KPIs en vivo)
  resumenDia = computed(() => {
    const aula = this.aulaSeleccionada();
    if (!aula) {
      return { total: 0, asistio: 0, tardanza: 0, falta: 0, justificada: 0, sinMarcar: 0, porcentaje: 0 };
    }

    const todosMatriculados = this.matriculas().filter(m => m.aulaId === aula.id && m.estado === 'ACTIVA');
    const total = todosMatriculados.length;
    const mapa = this.asistenciasMap();

    let asistio = 0;
    let tardanza = 0;
    let falta = 0;
    let justificada = 0;

    for (const m of todosMatriculados) {
      const reg = mapa.get(m.id);
      if (reg) {
        if (reg.estado === 'ASISTIO') asistio++;
        else if (reg.estado === 'TARDANZA') tardanza++;
        else if (reg.estado === 'FALTA') falta++;
        else if (reg.estado === 'JUSTIFICADA') justificada++;
      }
    }

    const marcados = asistio + tardanza + falta + justificada;
    const sinMarcar = total - marcados;
    const porcentaje = total > 0 ? Math.round(((asistio + tardanza) / total) * 100) : 0;

    return { total, asistio, tardanza, falta, justificada, sinMarcar, porcentaje };
  });

  ngOnInit(): void {
    const alumnoId = Number(this.route.snapshot.queryParamMap.get('alumnoId'));
    this.cargarDatosIniciales();
    if (Number.isSafeInteger(alumnoId) && alumnoId > 0) {
      this.alumnoDesdeFicha.set(true);
      this.alumnoService.getAlumnoById(alumnoId).subscribe({
        next: alumno => this.cargarHistorial(
          { alumno: `${alumno.nombres} ${alumno.apellidos}`, codigoAlumno: alumno.codigoAlumno },
          this.asistenciaService.getAsistenciasPorAlumno(alumnoId)
        ),
        error: err => this.mensajeError.set(err.error?.message || 'No se pudo abrir la ficha del alumno.')
      });
    }
  }

  cargarDatosIniciales(): void {
    this.cargando.set(true);

    this.academicoService.getCursos().subscribe({
      next: (data) => this.cursos.set(data),
      error: () => {}
    });

    this.academicoService.getAulas().subscribe({
      next: (data) => this.aulas.set(data),
      error: () => {}
    });

    this.academicoService.getAsignaciones().subscribe({
      next: (data) => this.asignaciones.set(data),
      error: () => {}
    });

    this.matriculaService.getMatriculas().subscribe({
      next: (data) => {
        this.matriculas.set(data);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false)
    });
  }

  irAPaso1(): void {
    this.irAPaso(1);
  }

  // Navegación del Wizard
  irAPaso(paso: number): void {
    if (paso === 1) {
      this.cursoSeleccionado.set(null);
      this.aulaSeleccionada.set(null);
      this.asistencias.set([]);
    } else if (paso === 2) {
      this.aulaSeleccionada.set(null);
      this.asistencias.set([]);
    }
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
  }

  seleccionarCurso(curso: CursoResponse): void {
    this.cursoSeleccionado.set(curso);
    this.aulaSeleccionada.set(null);
    this.asistencias.set([]);
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
  }

  seleccionarAula(aula: AulaResponse): void {
    this.aulaSeleccionada.set(aula);
    this.filtroTexto.set('');
    this.mensajeExito.set(null);
    this.mensajeError.set(null);
    this.errorHorario.set('');
    this.horarioAula.set([]);
    this.asistencias.set([]);
    this.bloqueSeleccionado.set(null);
    this.cargandoHorario.set(true);
    this.academicoService.getHorarioAula(aula.id).subscribe({
      next: horario => {
        if (this.aulaSeleccionada()?.id !== aula.id) return;
        this.horarioAula.set(horario);
        this.cargandoHorario.set(false);
        this.consultarAsistencias();
      },
      error: err => {
        if (this.aulaSeleccionada()?.id !== aula.id) return;
        this.cargandoHorario.set(false);
        this.errorHorario.set(err.error?.message || 'No se pudo cargar el horario de la sección.');
      }
    });
  }

  seleccionarClase(id: number | null): void {
    this.bloqueSeleccionado.set(id);
    this.consultarAsistencias();
  }

  consultarAsistencias(): void {
    const aula = this.aulaSeleccionada();
    const fecha = this.fecha();
    if (!aula || !fecha) return;

    const clases = this.clasesDelDia();
    const bloqueActual = this.bloqueSeleccionado();
    const bloqueId = clases.some(clase => clase.id === bloqueActual)
      ? bloqueActual
      : clases.length === 1 ? clases[0].id : null;
    this.bloqueSeleccionado.set(bloqueId);
    this.asistencias.set([]);
    this.cargando.set(!!bloqueId);
    if (!bloqueId) return;

    const seleccionVigente = () =>
      this.fecha() === fecha && this.aulaSeleccionada()?.id === aula.id && this.bloqueSeleccionado() === bloqueId;
    this.asistenciaService.getAsistencias(fecha, aula.id, bloqueId).subscribe({
      next: data => {
        if (!seleccionVigente()) return;
        this.asistencias.set(data);
        this.cargando.set(false);
      },
      error: err => {
        if (!seleccionVigente()) return;
        this.cargando.set(false);
        this.mensajeError.set(err.error?.message || 'Error al consultar asistencia.');
      }
    });
  }

  getAsistenciaAlumno(matriculaId: number): AsistenciaResponse | undefined {
    return this.asistenciasMap().get(matriculaId);
  }

  marcarAsistencia(m: MatriculaResponse, estado: EstadoAsistencia, observacion?: string): void {
    const bloqueHorarioId = this.bloqueSeleccionado();
    if (!bloqueHorarioId || this.cargando() || this.marcandoTodos() || this.guardandoAlumnoId()) return;
    this.guardandoAlumnoId.set(m.id);
    const asistActual = this.getAsistenciaAlumno(m.id);

    const payload: AsistenciaRequest = {
      matriculaId: m.id,
      bloqueHorarioId,
      fecha: this.fecha(),
      estado,
      observacion: observacion !== undefined ? observacion : asistActual?.observacion
    };

    this.asistenciaService.registrarAsistencia(payload).subscribe({
      next: (res) => {
        this.guardandoAlumnoId.set(null);
        if (this.fecha() !== payload.fecha || this.bloqueSeleccionado() !== bloqueHorarioId) return;
        const filtrados = this.asistencias().filter(a => a.matriculaId !== m.id);
        this.asistencias.set([...filtrados, res]);
      },
      error: (err) => {
        this.guardandoAlumnoId.set(null);
        this.mensajeError.set(err.error?.message || 'Error al guardar asistencia.');
      }
    });
  }

  marcarTodosAsistio(): void {
    const aula = this.aulaSeleccionada();
    const bloqueHorarioId = this.bloqueSeleccionado();
    if (!aula || !bloqueHorarioId || this.cargando() || this.marcandoTodos() || this.guardandoAlumnoId()) return;
    const alumnos = this.matriculas().filter(m => m.aulaId === aula.id && m.estado === 'ACTIVA');
    if (alumnos.length === 0) return;

    const fecha = this.fecha();
    this.marcandoTodos.set(true);
    let pendientes = alumnos.length;
    let errores = 0;

    const terminar = () => {
      pendientes--;
      if (pendientes) return;
      this.marcandoTodos.set(false);
      if (this.fecha() !== fecha || this.bloqueSeleccionado() !== bloqueHorarioId) return;

      if (errores) this.mensajeError.set(`Quedaron ${errores} registros sin actualizar.`);
      else this.mensajeExito.set('Se marcó ASISTIÓ en esta clase para toda la sección.');
      this.consultarAsistencias();
    };

    alumnos.forEach(m => {
      this.asistenciaService.registrarAsistencia({
        matriculaId: m.id,
        bloqueHorarioId,
        fecha,
        estado: 'ASISTIO',
        observacion: this.getAsistenciaAlumno(m.id)?.observacion
      }).subscribe({
        next: terminar,
        error: () => { errores++; terminar(); }
      });
    });
  }

  // Navegación de fechas
  cambiarFecha(dias: number): void {
    const partes = this.fecha().split('-').map(Number);
    const d = new Date(partes[0], partes[1] - 1, partes[2]);
    d.setDate(d.getDate() + dias);

    // No permitir fecha futura
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    if (d > hoy) return;

    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    this.fecha.set(`${y}-${m}-${day}`);
    this.consultarAsistencias();
  }

  irAHoy(): void {
    this.fecha.set(getFechaLocal());
    this.consultarAsistencias();
  }

  irAAyer(): void {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    this.fecha.set(`${y}-${m}-${day}`);
    this.consultarAsistencias();
  }

  esFechaFutura(): boolean {
    const partes = this.fecha().split('-').map(Number);
    const sel = new Date(partes[0], partes[1] - 1, partes[2]);
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    return sel >= hoy;
  }

  // Modal Observación
  abrirModalObservacion(m: MatriculaResponse): void {
    this.alumnoObservacion.set(m);
    const asist = this.getAsistenciaAlumno(m.id);
    this.textoObservacion.set(asist?.observacion || '');
  }

  guardarObservacion(): void {
    const m = this.alumnoObservacion();
    if (!m) return;
    const asist = this.getAsistenciaAlumno(m.id);
    const estado: EstadoAsistencia = asist ? asist.estado : 'ASISTIO';
    this.marcarAsistencia(m, estado, this.textoObservacion());
    this.alumnoObservacion.set(null);
  }

  // Modal Historial
  abrirModalHistorial(m: MatriculaResponse): void {
    this.cargarHistorial(m, this.asistenciaService.getAsistenciasPorMatricula(m.id));
  }

  private cargarHistorial(alumno: AlumnoHistorial, asistencias: Observable<AsistenciaResponse[]>): void {
    this.errorHistorial.set('');
    this.edicionHistorial.set(null);
    this.historialAsistencias.set([]);
    this.alumnoHistorial.set(alumno);
    this.cargandoHistorial.set(true);
    asistencias.subscribe({
      next: (data) => {
        if (this.alumnoHistorial() !== alumno) return;
        this.historialAsistencias.set(data);
        this.cargandoHistorial.set(false);
      },
      error: err => {
        if (this.alumnoHistorial() !== alumno) return;
        this.errorHistorial.set(err.error?.message || 'No se pudo cargar el historial de asistencia.');
        this.cargandoHistorial.set(false);
      }
    });
  }

  editarAsistencia(asistencia: AsistenciaResponse): void {
    this.errorHistorial.set('');
    this.estadoCorreccion.set(asistencia.estado);
    this.observacionCorreccion.set(asistencia.observacion ?? '');
    this.edicionHistorial.set(asistencia);
  }

  guardarCorreccion(asistencia: AsistenciaResponse): void {
    const observacion = this.observacionCorreccion().trim();
    if (this.guardandoCorreccion() || this.revisandoJustificacion() || observacion.length > 200) return;

    const alumno = this.alumnoHistorial();
    this.errorHistorial.set('');
    this.guardandoCorreccion.set(true);
    this.asistenciaService.corregirAsistencia(asistencia.id, {
      estado: this.estadoCorreccion(),
      observacion
    }).subscribe({
      next: respuesta => {
        this.reflejarCambioHistorial(respuesta);
        if (this.edicionHistorial() === asistencia) this.edicionHistorial.set(null);
        this.guardandoCorreccion.set(false);
      },
      error: err => {
        if (this.alumnoHistorial() === alumno) {
          this.errorHistorial.set(err.error?.message || 'No se pudo guardar la corrección.');
        }
        this.guardandoCorreccion.set(false);
      }
    });
  }

  private reflejarCambioHistorial(respuesta: AsistenciaResponse): void {
    this.historialAsistencias.update(lista => lista.map(registro => registro.id === respuesta.id ? respuesta : registro));
    this.asistencias.update(lista => lista.map(registro => registro.id === respuesta.id ? respuesta : registro));
  }

  revisarJustificacion(id: number, aceptada: boolean): void {
    if (this.revisandoJustificacion() || this.guardandoCorreccion()) return;

    const alumno = this.alumnoHistorial();
    this.errorHistorial.set('');
    this.revisandoJustificacion.set(true);
    this.asistenciaService.revisarJustificacion(id, aceptada).subscribe({
      next: respuesta => {
        this.reflejarCambioHistorial(respuesta);
        if (this.edicionHistorial()?.id === id) this.edicionHistorial.set(null);
        this.revisandoJustificacion.set(false);
      },
      error: err => {
        if (this.alumnoHistorial() === alumno) {
          this.errorHistorial.set(err.error?.message || 'No se pudo revisar la justificación.');
        }
        this.revisandoJustificacion.set(false);
      }
    });
  }

  cerrarModalHistorial(): void {
    this.alumnoHistorial.set(null);
    this.edicionHistorial.set(null);
    this.historialAsistencias.set([]);
  }

  // Estadísticas del historial del alumno
  resumenHistorialAlumno = computed(() => {
    const hist = this.historialAsistencias();
    const total = hist.length;
    let asistio = 0, tardanza = 0, falta = 0, justificada = 0;
    for (const h of hist) {
      if (h.estado === 'ASISTIO') asistio++;
      else if (h.estado === 'TARDANZA') tardanza++;
      else if (h.estado === 'FALTA') falta++;
      else if (h.estado === 'JUSTIFICADA') justificada++;
    }
    const porcentaje = total > 0 ? Math.round(((asistio + tardanza) / total) * 100) : 0;
    return { total, asistio, tardanza, falta, justificada, porcentaje };
  });

  // Aulas asignadas para un curso
  getAulasDeCurso(cursoId: number): string[] {
    let asigs = this.asignaciones();
    if (this.isDocente()) {
      asigs = this.asignacionesDocente();
    }
    return asigs
      .filter(a => a.cursoId === cursoId)
      .map(a => a.aula);
  }

  // Total de alumnos de un aula
  getTotalAlumnosAula(aulaId: number): number {
    return this.matriculas().filter(m => m.aulaId === aulaId).length;
  }

  getBadgeClass(estado: EstadoAsistencia): string {
    switch (estado) {
      case 'ASISTIO': return 'bg-success text-white';
      case 'TARDANZA': return 'bg-warning text-dark';
      case 'FALTA': return 'bg-danger text-white';
      case 'JUSTIFICADA': return 'bg-info text-dark';
      default: return 'bg-secondary text-white';
    }
  }
}
