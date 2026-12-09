import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { AuthService } from '../../core/services/auth.service';
import { PerfilService } from '../../core/services/perfil.service';
import { ApiError } from '../../core/models/auth.models';
import { PerfilResponse } from '../../core/models/perfil.models';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const nueva = control.get('passwordNueva');
  const confirmar = control.get('confirmarPassword');
  if (!nueva || !confirmar) return null;
  if (!confirmar.value) return null;
  return nueva.value === confirmar.value ? null : { noCoinciden: true };
}

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './perfil.component.html',
  styleUrls: ['./perfil.component.css']
})
export class PerfilComponent implements OnInit {
  private fb = inject(FormBuilder);
  private perfilService = inject(PerfilService);
  authService = inject(AuthService);

  perfil = signal<PerfilResponse | null>(null);

  datosForm = this.fb.group({
    nombres: ['', [Validators.required, Validators.maxLength(100)]],
    apellidos: ['', [Validators.required, Validators.maxLength(120)]],
    correo: ['', [Validators.required, Validators.email, Validators.maxLength(160)]]
  });

  passwordForm = this.fb.group(
    {
      passwordActual: ['', [Validators.required]],
      passwordNueva: ['', [Validators.required, Validators.minLength(6)]],
      confirmarPassword: ['', [Validators.required]]
    },
    { validators: passwordsMatch }
  );

  isLoading = signal(false);
  isSaving = signal(false);
  isChangingPassword = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  ngOnInit(): void {
    this.cargarPerfil();
  }

  cargarPerfil(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.perfilService.obtener().subscribe({
      next: (data) => {
        this.isLoading.set(false);
        this.perfil.set(data);
        this.datosForm.patchValue({
          nombres: data.nombres,
          apellidos: data.apellidos,
          correo: data.correo
        });
      },
      error: (err) => {
        this.isLoading.set(false);
        const apiError = err?.error as ApiError | undefined;
        this.errorMessage.set(
          apiError?.message ?? 'No se pudo cargar la información del perfil.'
        );
      }
    });
  }

  guardarDatos(): void {
    if (this.datosForm.invalid) {
      this.datosForm.markAllAsTouched();
      return;
    }

    this.isSaving.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const { nombres, apellidos, correo } = this.datosForm.value;
    const correoActual = this.authService.currentUser()?.correo;

    this.perfilService
      .actualizar({ nombres: nombres!, apellidos: apellidos!, correo: correo! })
      .subscribe({
        next: (res) => {
          this.isSaving.set(false);
          this.perfil.set(res);

          if (res.correo === correoActual) {
            const userInfo = {
              correo: res.correo,
              nombres: res.nombres,
              apellidos: res.apellidos,
              roles: res.roles
            };
            localStorage.setItem('user_info', JSON.stringify(userInfo));
            this.authService.currentUser.set(userInfo);
            this.successMessage.set('Datos actualizados correctamente.');
          } else {
            this.successMessage.set('Correo actualizado, inicia sesión de nuevo.');
            setTimeout(() => this.authService.logout(), 1500);
          }
        },
        error: (err) => {
          this.isSaving.set(false);
          const apiError = err?.error as ApiError | undefined;
          this.errorMessage.set(
            apiError?.message ?? 'No se pudieron guardar los cambios.'
          );
        }
      });
  }

  cambiarPassword(): void {
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.isChangingPassword.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const { passwordActual, passwordNueva } = this.passwordForm.value;
    this.perfilService
      .cambiarPassword({ passwordActual: passwordActual!, passwordNueva: passwordNueva! })
      .subscribe({
        next: (res) => {
          this.isChangingPassword.set(false);
          this.successMessage.set(res.mensaje);
          this.passwordForm.reset();
        },
        error: (err) => {
          this.isChangingPassword.set(false);
          const apiError = err?.error as ApiError | undefined;
          this.errorMessage.set(
            apiError?.message ?? 'No se pudo actualizar la contraseña.'
          );
        }
      });
  }
}
