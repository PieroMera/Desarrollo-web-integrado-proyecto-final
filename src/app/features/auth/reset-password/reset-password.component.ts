import { Component, inject, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../core/services/auth.service';
import { ApiError } from '../../../core/models/auth.models';

function passwordsMatch(control: AbstractControl): ValidationErrors | null {
  const password = control.get('password');
  const confirmar = control.get('confirmarPassword');
  if (!password || !confirmar) return null;
  if (!confirmar.value) return null;
  return password.value === confirmar.value ? null : { noCoinciden: true };
}

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.css']
})
export class ResetPasswordComponent implements OnDestroy {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  private token = this.route.snapshot.queryParamMap.get('token');
  private redirectTimer?: ReturnType<typeof setTimeout>;

  resetForm = this.fb.group(
    {
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmarPassword: ['', [Validators.required]]
    },
    { validators: passwordsMatch }
  );

  isLoading = signal(false);
  errorMessage = signal<string | null>(null);
  successMessage = signal<string | null>(null);

  get tokenInvalido(): boolean {
    return !this.token;
  }

  onSubmit(): void {
    if (this.tokenInvalido || this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.successMessage.set(null);

    const password = this.resetForm.get('password')?.value ?? '';
    this.authService.resetPassword(this.token!, password).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.successMessage.set(res.mensaje);
        this.resetForm.disable();
        this.redirectTimer = setTimeout(() => this.router.navigate(['/login']), 3000);
      },
      error: (err) => {
        this.isLoading.set(false);
        const apiError = err?.error as ApiError | undefined;
        this.errorMessage.set(
          apiError?.message ?? 'No se pudo restablecer la contraseña. Intente nuevamente.'
        );
      }
    });
  }

  irALogin(): void {
    if (this.redirectTimer) {
      clearTimeout(this.redirectTimer);
    }
    this.router.navigate(['/login']);
  }

  ngOnDestroy(): void {
    if (this.redirectTimer) {
      clearTimeout(this.redirectTimer);
    }
  }
}
