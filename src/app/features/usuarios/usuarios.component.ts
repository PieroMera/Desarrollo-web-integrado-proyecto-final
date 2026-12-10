import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { UsuarioService } from '../../core/services/usuario.service';
import { AuthService } from '../../core/services/auth.service';
import { DocenteService } from '../../core/services/docente.service';
import { ApoderadoService } from '../../core/services/apoderado.service';
import { RolCodigo, ROLES_USUARIO, UsuarioResponse } from '../../core/models/usuario.models';

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-usuarios',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule],
  templateUrl: './usuarios.component.html',
  styleUrls: ['./usuarios.component.css']
})
export class UsuariosComponent implements OnInit {
  private usuarioService = inject(UsuarioService);
  private authService = inject(AuthService);
  private docenteService = inject(DocenteService);
  private apoderadoService = inject(ApoderadoService);
  private fb = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);

  esDocenteForm = signal<boolean>(false);
  esApoderadoForm = signal<boolean>(false);

  usuarios = signal<UsuarioResponse[]>([]);
  isLoading = signal<boolean>(false);
  modalAbierto = signal<boolean>(false);
  saving = signal<boolean>(false);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);
  errorFormulario = signal<string | null>(null);

  filtroTexto = signal<string>('');
  filtroRol = signal<RolCodigo | 'TODOS'>('TODOS');
  filtroEstado = signal<'TODOS' | 'ACTIVOS' | 'INACTIVOS'>('TODOS');

  usuarioAConfirmar = signal<UsuarioResponse | null>(null);
  cambiandoEstado = signal<boolean>(false);

  readonly rolesCatalogo = ROLES_USUARIO;

  usuarioForm = this.fb.group({
    nombres: ['', [Validators.required, Validators.maxLength(100)]],
    apellidos: ['', [Validators.required, Validators.maxLength(120)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(160)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
    roles: this.fb.group({
      ADMIN: [false],
      DIRECTOR: [false],
      DOCENTE: [false],
      APODERADO: [true]
    }),
    documento: [''],
    especialidad: [''],
    telefono: ['']
  });

  usuariosFiltrados = computed(() => {
    const texto = normalizar(this.filtroTexto());
    const rol = this.filtroRol();
    const estado = this.filtroEstado();
    return this.usuarios().filter(u => {
      const coincideTexto = !texto || normalizar(`${u.nombres} ${u.apellidos} ${u.correo}`).includes(texto);
      const coincideRol = rol === 'TODOS' || u.roles.includes(rol);
      const coincideEstado = estado === 'TODOS'
        || (estado === 'ACTIVOS' && u.activo)
        || (estado === 'INACTIVOS' && !u.activo);
      return coincideTexto && coincideRol && coincideEstado;
    });
  });

  totalActivos = computed(() => this.usuarios().filter(u => u.activo).length);
  totalInactivos = computed(() => this.usuarios().filter(u => !u.activo).length);

  ngOnInit(): void {
    this.cargar();
    this.sincronizarRoles();
    this.usuarioForm.get('roles')!.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.sincronizarRoles());
  }

  cargar(): void {
    this.isLoading.set(true);
    this.usuarioService.listar().subscribe({
      next: (data) => {
        this.usuarios.set([...data].sort((a, b) => a.apellidos.localeCompare(b.apellidos)));
        this.isLoading.set(false);
      },
      error: () => {
        this.mensajeError.set('No se pudieron cargar los usuarios.');
        this.isLoading.set(false);
      }
    });
  }

  abrirModal(): void {
    this.usuarioForm.reset({
      nombres: '',
      apellidos: '',
      correo: '',
      password: '',
      roles: { ADMIN: false, DIRECTOR: false, DOCENTE: false, APODERADO: true },
      documento: '',
      especialidad: '',
      telefono: ''
    });
    this.errorFormulario.set(null);
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    if (this.saving()) return;
    this.modalAbierto.set(false);
  }

  guardar(): void {
    if (this.usuarioForm.invalid) {
      this.usuarioForm.markAllAsTouched();
      return;
    }

    const roles = this.rolesSeleccionados();
    if (roles.length === 0) {
      this.errorFormulario.set('Seleccione al menos un rol para el usuario.');
      return;
    }

    const v = this.usuarioForm.value;
    const documento = (v.documento ?? '').trim();
    const especialidad = (v.especialidad ?? '').trim();
    const telefono = (v.telefono ?? '').trim();

    if (roles.includes('APODERADO') && !documento) {
      this.errorFormulario.set('El documento (DNI) es obligatorio para el rol Apoderado.');
      return;
    }

    this.saving.set(true);
    this.errorFormulario.set(null);

    this.usuarioService.crear({
      nombres: (v.nombres ?? '').trim(),
      apellidos: (v.apellidos ?? '').trim(),
      correo: (v.correo ?? '').trim(),
      password: v.password ?? '',
      roles
    }).pipe(
      switchMap((nuevo) => this.crearPerfiles(nuevo, roles, documento, especialidad, telefono))
    ).subscribe({
      next: (nuevo) => {
        this.saving.set(false);
        this.mensajeExito.set(
          `Usuario ${nuevo.nombres} ${nuevo.apellidos} creado correctamente${this.detallePerfiles(roles)}.`
        );
        this.mensajeError.set(null);
        this.cerrarModal();
        this.cargar();
      },
      error: (err) => {
        this.saving.set(false);
        const mensaje = err.error?.message || 'No se pudo completar el registro del usuario.';
        this.errorFormulario.set(
          `${mensaje} Si la cuenta de acceso ya se creó, complete la ficha desde su módulo correspondiente.`
        );
      }
    });
  }

  private crearPerfiles(usuario: UsuarioResponse, roles: string[], documento: string,
                        especialidad: string, telefono: string): Observable<UsuarioResponse> {
    const tareas: Observable<unknown>[] = [];

    if (roles.includes('DOCENTE')) {
      tareas.push(this.docenteService.createDocente({
        usuarioId: usuario.id,
        especialidad: especialidad || undefined,
        telefono: telefono || undefined
      }));
    }

    if (roles.includes('APODERADO')) {
      tareas.push(this.apoderadoService.createApoderado({
        usuarioId: usuario.id,
        documento,
        telefono: telefono || undefined
      }));
    }

    if (tareas.length === 0) return of(usuario);
    return forkJoin(tareas).pipe(map(() => usuario));
  }

  private detallePerfiles(roles: string[]): string {
    const docente = roles.includes('DOCENTE');
    const apoderado = roles.includes('APODERADO');
    if (docente && apoderado) return ' y sus fichas de docente y apoderado';
    if (docente) return ' y su ficha de docente';
    if (apoderado) return ' y su ficha de apoderado';
    return '';
  }

  sincronizarRoles(): void {
    const roles = this.rolesSeleccionados();
    this.esDocenteForm.set(roles.includes('DOCENTE'));
    this.esApoderadoForm.set(roles.includes('APODERADO'));
  }

  rolesSeleccionados(): string[] {
    const roles = this.usuarioForm.getRawValue().roles;
    if (!roles) return [];
    return Object.entries(roles)
      .filter(([, marcado]) => !!marcado)
      .map(([codigo]) => codigo);
  }

  etiquetaRol(codigo: string): string {
    return this.rolesCatalogo.find(r => r.codigo === codigo)?.etiqueta ?? codigo;
  }

  claseRol(codigo: string): string {
    switch (codigo) {
      case 'ADMIN':
        return 'bg-danger-subtle text-danger border border-danger-subtle';
      case 'DIRECTOR':
        return 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
      case 'DOCENTE':
        return 'bg-primary-subtle text-primary border border-primary-subtle';
      case 'APODERADO':
        return 'bg-success-subtle text-success border border-success-subtle';
      default:
        return 'bg-light text-dark border';
    }
  }

  esUsuarioActual(u: UsuarioResponse): boolean {
    return normalizar(u.correo) === normalizar(this.authService.currentUser()?.correo ?? '');
  }

  pedirConfirmacion(u: UsuarioResponse): void {
    this.usuarioAConfirmar.set(u);
  }

  cancelarConfirmacion(): void {
    if (this.cambiandoEstado()) return;
    this.usuarioAConfirmar.set(null);
  }

  confirmarCambioEstado(): void {
    const u = this.usuarioAConfirmar();
    if (!u) return;

    this.cambiandoEstado.set(true);
    this.usuarioService.cambiarEstado(u.id, !u.activo).subscribe({
      next: (actualizado) => {
        this.cambiandoEstado.set(false);
        this.usuarioAConfirmar.set(null);
        this.usuarios.update(lista => lista.map(x => x.id === actualizado.id ? actualizado : x));
        this.mensajeExito.set(
          `Usuario ${actualizado.nombres} ${actualizado.apellidos} ${actualizado.activo ? 'activado' : 'desactivado'} correctamente.`
        );
        this.mensajeError.set(null);
      },
      error: (err) => {
        this.cambiandoEstado.set(false);
        this.usuarioAConfirmar.set(null);
        this.mensajeError.set(err.error?.message || 'No se pudo cambiar el estado del usuario.');
      }
    });
  }
}
