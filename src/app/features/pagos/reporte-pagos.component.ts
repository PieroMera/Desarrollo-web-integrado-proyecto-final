import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PagoService } from '../../core/services/pago.service';
import { AuthService } from '../../core/services/auth.service';
import { EstadoPago, MetodoPago, PagoReporte } from '../../core/models/pago.models';

const ETIQUETAS_METODO: Record<MetodoPago, string> = {
  TARJETA: 'Tarjeta',
  YAPE: 'Yape',
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia'
};

type FiltroCartera = 'TODOS' | 'CON_DEUDA' | 'AL_DIA';

interface ResumenAlumno {
  matriculaId: number;
  alumno: string;
  codigoAlumno: string;
  grado: string;
  seccion: string;
  pagos: PagoReporte[];
  total: number;
  pagado: number;
  pendiente: number;
  totalCuotas: number;
  pagadas: number;
  tieneDeuda: boolean;
}

function normalizar(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

@Component({
  selector: 'app-reporte-pagos',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './reporte-pagos.component.html',
  styleUrls: ['./reporte-pagos.component.css']
})
export class ReportePagosComponent implements OnInit {
  private pagoService = inject(PagoService);
  authService = inject(AuthService);

  pagos = signal<PagoReporte[]>([]);
  isLoading = signal<boolean>(false);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);

  filtroTexto = signal<string>('');
  filtroCartera = signal<FiltroCartera>('TODOS');
  expandido = signal<number | null>(null);

  pagoAAnular = signal<PagoReporte | null>(null);
  anulando = signal<boolean>(false);

  alumnos = computed<ResumenAlumno[]>(() => {
    const mapa = new Map<number, ResumenAlumno>();

    for (const p of this.pagos()) {
      let a = mapa.get(p.matriculaId);
      if (!a) {
        a = {
          matriculaId: p.matriculaId,
          alumno: p.alumno,
          codigoAlumno: p.codigoAlumno,
          grado: p.grado,
          seccion: p.seccion,
          pagos: [],
          total: 0,
          pagado: 0,
          pendiente: 0,
          totalCuotas: 0,
          pagadas: 0,
          tieneDeuda: false
        };
        mapa.set(p.matriculaId, a);
      }
      a.pagos.push(p);
      a.total += Number(p.monto);
      a.totalCuotas += 1;
      if (p.estado === 'PAGADO') {
        a.pagado += Number(p.monto);
        a.pagadas += 1;
      } else if (p.estado === 'PENDIENTE') {
        a.pendiente += Number(p.monto);
      }
    }

    const lista = Array.from(mapa.values());
    for (const a of lista) {
      a.pagos.sort((x, y) => {
        if (x.tipo !== y.tipo) return x.tipo === 'MATRICULA' ? -1 : 1;
        return x.periodo - y.periodo;
      });
      a.tieneDeuda = a.pendiente > 0;
    }

    return lista.sort((a, b) => {
      if (a.tieneDeuda !== b.tieneDeuda) return a.tieneDeuda ? -1 : 1;
      if (b.pendiente !== a.pendiente) return b.pendiente - a.pendiente;
      return a.alumno.localeCompare(b.alumno);
    });
  });

  alumnosFiltrados = computed(() => {
    const texto = normalizar(this.filtroTexto());
    const cartera = this.filtroCartera();
    return this.alumnos().filter(a => {
      const coincideTexto = !texto
        || normalizar(`${a.alumno} ${a.codigoAlumno} ${a.grado} ${a.seccion}`).includes(texto);
      const coincideCartera = cartera === 'TODOS'
        || (cartera === 'CON_DEUDA' && a.tieneDeuda)
        || (cartera === 'AL_DIA' && !a.tieneDeuda);
      return coincideTexto && coincideCartera;
    });
  });

  totalRecaudado = computed(() =>
    this.pagos().filter(p => p.estado === 'PAGADO').reduce((s, p) => s + Number(p.monto), 0));
  cobrosPendientes = computed(() => this.pagos().filter(p => p.estado === 'PENDIENTE').length);
  montoPendiente = computed(() =>
    this.pagos().filter(p => p.estado === 'PENDIENTE').reduce((s, p) => s + Number(p.monto), 0));
  alumnosConDeuda = computed(() => this.alumnos().filter(a => a.tieneDeuda).length);

  canAnnul = computed(() => this.authService.hasRole('ADMIN'));

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.isLoading.set(true);
    this.pagoService.reporteRecaudacion().subscribe({
      next: (data) => {
        this.pagos.set(data);
        this.isLoading.set(false);
      },
      error: () => {
        this.mensajeError.set('No se pudo cargar el reporte de recaudación.');
        this.isLoading.set(false);
      }
    });
  }

  toggle(matriculaId: number): void {
    this.expandido.update(actual => actual === matriculaId ? null : matriculaId);
  }

  estaExpandido(matriculaId: number): boolean {
    return this.expandido() === matriculaId;
  }

  porcentajePagado(a: ResumenAlumno): number {
    return a.totalCuotas ? Math.round((a.pagadas * 100) / a.totalCuotas) : 0;
  }

  iniciales(nombre: string): string {
    const partes = (nombre || '').trim().split(/\s+/);
    const primera = partes[0]?.charAt(0) ?? '';
    const segunda = partes[1]?.charAt(0) ?? '';
    return (primera + segunda).toUpperCase();
  }

  soles(monto: number): string {
    return `S/ ${Number(monto ?? 0).toFixed(2)}`;
  }

  metodoLabel(metodo: MetodoPago | null): string {
    return metodo ? ETIQUETAS_METODO[metodo] : '—';
  }

  estadoBadge(estado: EstadoPago): string {
    switch (estado) {
      case 'PAGADO':
        return 'bg-success-subtle text-success border border-success';
      case 'PENDIENTE':
        return 'bg-warning-subtle text-warning-emphasis border border-warning';
      case 'ANULADO':
        return 'bg-danger-subtle text-danger border border-danger';
      default:
        return 'bg-light text-dark border';
    }
  }

  pedirAnular(p: PagoReporte): void {
    this.pagoAAnular.set(p);
  }

  cancelarAnular(): void {
    if (this.anulando()) return;
    this.pagoAAnular.set(null);
  }

  confirmarAnular(): void {
    const p = this.pagoAAnular();
    if (!p) return;

    this.anulando.set(true);
    this.pagoService.anularPago(p.id).subscribe({
      next: (actualizado) => {
        this.anulando.set(false);
        this.pagoAAnular.set(null);
        this.pagos.update(lista => lista.map(x => x.id === actualizado.id ? actualizado : x));
        this.mensajeExito.set(
          `Pago anulado: ${actualizado.alumno} — ${actualizado.concepto}. El cobro volvió a estar pendiente.`
        );
        this.mensajeError.set(null);
      },
      error: (err) => {
        this.anulando.set(false);
        this.pagoAAnular.set(null);
        this.mensajeError.set(err.error?.message || 'No se pudo anular el pago.');
      }
    });
  }
}
