import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ApiError } from '../../../core/models/auth.models';

@Component({
  selector: 'app-forgot-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.css']
})
export class ForgotPasswordComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);

  forgotForm = this.fb.group({
    correo: ['', [Validators.required, Validators.email]]
  });

  isLoading = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  onSubmit(): void {
    if (this.forgotForm.invalid) {
      this.forgotForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const correo = this.forgotForm.get('correo')?.value ?? '';
    this.authService.forgotPassword(correo).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.successMessage.set(res.mensaje);
        this.forgotForm.disable();
      },
      error: (err) => {
        this.isLoading.set(false);
        const apiError = err?.error as ApiError | undefined;
        this.errorMessage.set(
          apiError?.message ?? 'No se pudo procesar la solicitud. Intente nuevamente.'
        );
      }
    });
  }
}
