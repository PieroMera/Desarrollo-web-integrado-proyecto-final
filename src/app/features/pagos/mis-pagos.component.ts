import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { MatriculaService } from '../../core/services/matricula.service';
import { MatriculaResponse } from '../../core/models/matricula.models';

@Component({
  selector: 'app-mis-pagos',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './mis-pagos.component.html',
  styleUrls: ['./mis-pagos.component.css']
})
export class MisPagosComponent implements OnInit {
  private matriculaService = inject(MatriculaService);

  matriculas = signal<MatriculaResponse[]>([]);
  isLoading = signal<boolean>(true);
  mensajeError = signal<string | null>(null);

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.isLoading.set(true);
    this.mensajeError.set(null);
    this.matriculaService.getMisMatriculas().subscribe({
      next: (data) => {
        this.matriculas.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.mensajeError.set(err.error?.message || 'No se pudieron cargar tus matrículas.');
        this.isLoading.set(false);
      }
    });
  }

  getIniciales(nombre: string): string {
    return nombre
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  }
}
