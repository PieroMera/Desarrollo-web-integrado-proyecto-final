import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AcademicoService } from '../../core/services/academico.service';
import { AsignacionResponse, BloqueHorario, BloqueHorarioRequest } from '../../core/models/academico.models';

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
  dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];

  form = this.fb.group({
    asignacionId: [null as number | null, Validators.required],
    dia: [1, Validators.required],
    inicio: ['', Validators.required],
    fin: ['', Validators.required]
  });

  private valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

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
    return cruce ? 'Ya hay una clase de esta sección en ese horario.' : '';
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
  }

  abrirFormulario(bloque?: BloqueHorario): void {
    this.editando.set(bloque ?? null);
    this.porEliminar.set(null);
    this.errorEdicion.set('');
    this.form.reset({
      asignacionId: bloque?.asignacionId ?? null,
      dia: bloque?.dia ?? 1,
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

  private mostrarError(aula: number, mensaje?: string): void {
    if (this.aulaId() !== aula) return;
    this.errorEdicion.set(mensaje || 'No se pudo guardar el cambio en el horario.');
    this.guardando.set(false);
  }
}
