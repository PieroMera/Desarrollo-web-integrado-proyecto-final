import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AcademicoService } from '../../core/services/academico.service';
import { AsignacionResponse, BloqueHorario, BloqueHorarioRequest, TramoHorario } from '../../core/models/academico.models';

@Component({
  selector: 'app-horario',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './horario.component.html',
  styleUrl: './horario.component.css'
})
export class HorarioComponent {
  private api = inject(AcademicoService);
  private fb = inject(FormBuilder);

  aulaId = input<number>();
  alumnoId = input<number>();
  editable = input(false);
  asignaciones = input<AsignacionResponse[]>([]);

  bloques = signal<BloqueHorario[]>([]);
  cargando = signal(true);
  guardando = signal(false);
  errorCarga = signal('');
  errorEdicion = signal('');
  editando = signal<BloqueHorario | null>(null);
  mostrarFormulario = signal(false);
  porEliminar = signal<number | null>(null);
  cursoArrastrado = signal<number | null>(null);
  diaSobrevolado = signal<number | null>(null);
  ocupados = signal<TramoHorario[] | null>(null);
  errorDisponibilidad = signal('');
  consultandoDisponibilidad = signal(false);
  dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

  form = this.fb.group({
    asignacionId: [null as number | null, Validators.required],
    dia: [1, Validators.required],
    inicio: ['', Validators.required],
    fin: ['', Validators.required]
  });

  private valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  private asignacionElegida = computed(() => this.valores().asignacionId);
  private diaElegido = computed(() => this.valores().dia);

  horasDisponibles = computed(() => {
    const ocupados = this.ocupados();
    const borrador = this.borrador();
    if (!ocupados || !borrador) return [];

    const duracionActual = borrador.inicio && borrador.fin
      ? this.enMinutos(borrador.fin) - this.enMinutos(borrador.inicio)
      : 0;
    const duracion = duracionActual > 0 ? duracionActual : 45;
    const opciones: TramoHorario[] = [];
    for (let minuto = 8 * 60; minuto + duracion <= 13 * 60; minuto += 30) {
      const inicio = this.hora(minuto);
      const fin = this.hora(minuto + duracion);
      if (!this.seCruza(inicio, fin, ocupados)) opciones.push({ inicio, fin });
    }
    return opciones;
  });

  borrador = computed(() => {
    if (!this.mostrarFormulario()) return null;
    const { dia, inicio, fin, asignacionId } = this.valores();
    const asignacion = this.asignaciones().find(item => item.id === asignacionId);
    return {
      dia: dia ?? 1,
      inicio: inicio ?? '',
      fin: fin ?? '',
      curso: asignacion?.curso ?? 'Selecciona un curso',
      docente: asignacion?.docente ?? ''
    };
  });

  semana = computed(() => {
    const borrador = this.borrador();
    const idEnEdicion = borrador ? this.editando()?.id : undefined;
    return this.dias.map((nombre, indice) => {
      const dia = indice + 1;
      const clases = this.bloques()
        .filter(bloque => bloque.dia === dia && bloque.id !== idEnEdicion)
        .map(bloque => ({
          ...bloque,
          inicio: bloque.inicio.slice(0, 5),
          fin: bloque.fin.slice(0, 5),
          borrador: false
        }));

      const tarjetas = borrador?.dia === dia
        ? [...clases, { ...borrador, id: null, borrador: true }]
        : clases;

      return { nombre, tarjetas: tarjetas.sort((a, b) => a.inicio.localeCompare(b.inicio)) };
    });
  });

  conflictoBorrador = computed(() => {
    const borrador = this.borrador();
    if (!borrador?.inicio || !borrador.fin) return '';
    if (borrador.inicio >= borrador.fin) return 'La hora de fin debe ser posterior a la de inicio.';

    const cruce = this.bloques().some(bloque =>
      bloque.id !== this.editando()?.id && bloque.dia === borrador.dia
      && bloque.inicio.slice(0, 5) < borrador.fin && bloque.fin.slice(0, 5) > borrador.inicio
    );
    if (cruce) return 'Ya hay una clase de esta sección en ese horario.';
    return this.seCruza(borrador.inicio, borrador.fin, this.ocupados() ?? [])
      ? 'El docente asignado ya tiene una clase en ese horario.'
      : '';
  });

  constructor() {
    effect(limpiar => {
      const aula = this.aulaId();
      const alumno = this.alumnoId();
      this.bloques.set([]);
      this.errorCarga.set('');
      this.errorEdicion.set('');
      this.mostrarFormulario.set(false);
      this.porEliminar.set(null);
      this.guardando.set(false);
      this.cargando.set(true);
      const origen = alumno ? this.api.getHorarioAlumno(alumno) : this.api.getHorarioAula(aula!);
      const solicitud = origen.subscribe({
        next: bloques => {
          this.bloques.set(bloques);
          this.cargando.set(false);
        },
        error: err => {
          this.errorCarga.set(err.error?.message || 'No se pudo cargar el horario.');
          this.cargando.set(false);
        }
      });
      limpiar(() => solicitud.unsubscribe());
    });

    effect(limpiar => {
      const aulaId = this.aulaId();
      const asignacionId = this.asignacionElegida();
      const dia = this.diaElegido();
      const excluirId = this.editando()?.id;
      this.ocupados.set(null);
      this.errorDisponibilidad.set('');
      this.consultandoDisponibilidad.set(false);
      if (!this.editable() || !this.mostrarFormulario() || !aulaId || !asignacionId || !dia) return;

      this.consultandoDisponibilidad.set(true);
      const consulta = this.api.consultarOcupados(aulaId, asignacionId, dia, excluirId).subscribe({
        next: tramos => {
          this.ocupados.set(tramos);
          this.consultandoDisponibilidad.set(false);
        },
        error: () => {
          this.errorDisponibilidad.set('No se pudo consultar la disponibilidad. Puedes ingresar la hora manualmente.');
          this.consultandoDisponibilidad.set(false);
        }
      });
      limpiar(() => consulta.unsubscribe());
    });
  }

  iniciarArrastre(evento: DragEvent, asignacionId: number): void {
    if (this.guardando() || !evento.dataTransfer) return;
    evento.dataTransfer.effectAllowed = 'copy';
    evento.dataTransfer.setData('text/plain', String(asignacionId));
    this.cursoArrastrado.set(asignacionId);
  }

  marcarDestino(evento: DragEvent, dia: number): void {
    if (this.cursoArrastrado() === null || this.guardando()) return;
    evento.preventDefault();
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'copy';
    this.diaSobrevolado.set(dia);
  }

  colocarCurso(evento: DragEvent, dia: number): void {
    const asignacionId = this.cursoArrastrado();
    if (asignacionId === null || this.guardando()) return;
    evento.preventDefault();
    this.terminarArrastre();
    this.abrirFormulario(undefined, asignacionId, dia);
  }

  terminarArrastre(): void {
    this.cursoArrastrado.set(null);
    this.diaSobrevolado.set(null);
  }

  usarHora(tramo: TramoHorario): void {
    this.form.patchValue(tramo);
  }

  abrirFormulario(bloque?: BloqueHorario, asignacionId?: number, dia?: number): void {
    this.editando.set(bloque ?? null);
    this.porEliminar.set(null);
    this.errorEdicion.set('');
    this.form.reset({
      asignacionId: bloque?.asignacionId ?? asignacionId ?? null,
      dia: bloque?.dia ?? dia ?? 1,
      inicio: bloque?.inicio.slice(0, 5) ?? '',
      fin: bloque?.fin.slice(0, 5) ?? ''
    });
    this.mostrarFormulario.set(true);
  }

  guardar(): void {
    const aula = this.aulaId();
    if (!aula || !this.editable() || this.form.invalid || this.guardando() || this.conflictoBorrador()) return;
    const { asignacionId, dia, inicio, fin } = this.form.getRawValue();
    const datos: BloqueHorarioRequest = { asignacionId: asignacionId!, dia: dia!, inicio: inicio!, fin: fin! };
    this.guardando.set(true);
    this.errorEdicion.set('');
    this.api.guardarBloqueHorario(aula, datos, this.editando()?.id).subscribe({
      next: bloque => {
        if (this.aulaId() !== aula) return;
        this.bloques.update(lista => [...lista.filter(item => item.id !== bloque.id), bloque]
          .sort((a, b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio)));
        this.mostrarFormulario.set(false);
        this.guardando.set(false);
      },
      error: err => this.mostrarError(aula, err.error?.message)
    });
  }

  eliminar(id: number): void {
    const aula = this.aulaId();
    if (!aula || !this.editable() || this.guardando()) return;
    this.guardando.set(true);
    this.errorEdicion.set('');
    this.api.eliminarBloqueHorario(aula, id).subscribe({
      next: () => {
        if (this.aulaId() !== aula) return;
        this.bloques.update(lista => lista.filter(bloque => bloque.id !== id));
        this.porEliminar.set(null);
        this.guardando.set(false);
      },
      error: err => this.mostrarError(aula, err.error?.message)
    });
  }

  private seCruza(inicio: string, fin: string, tramos: TramoHorario[]): boolean {
    return tramos.some(tramo => tramo.inicio.slice(0, 5) < fin && tramo.fin.slice(0, 5) > inicio);
  }

  private enMinutos(hora: string): number {
    const [horas, minutos] = hora.split(':').map(Number);
    return horas * 60 + minutos;
  }

  private hora(minutos: number): string {
    return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
  }

  private mostrarError(aula: number, mensaje?: string): void {
    if (this.aulaId() !== aula) return;
    this.errorEdicion.set(mensaje || 'No se pudo guardar el cambio en el horario.');
    this.guardando.set(false);
  }
}
