import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { PagoService } from '../../core/services/pago.service';
import { AuthService } from '../../core/services/auth.service';
import {
  EstadoCuenta,
  EstadoPago,
  MetodoPago,
  Pago,
  PagoRequest,
  TipoPago
} from '../../core/models/pago.models';

const ETIQUETAS_METODO: Record<MetodoPago, string> = {
  TARJETA: 'Tarjeta',
  YAPE: 'Yape',
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia'
};

@Component({
  selector: 'app-pagos',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './pagos.component.html',
  styleUrls: ['./pagos.component.css']
})
export class PagosComponent implements OnInit {
  private pagoService = inject(PagoService);
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private fb = inject(FormBuilder);

  matriculaId = Number(this.route.snapshot.paramMap.get('matriculaId'));

  estadoCuenta = signal<EstadoCuenta | null>(null);
  isLoading = signal<boolean>(true);
  saving = signal<boolean>(false);
  mensajeExito = signal<string | null>(null);
  mensajeError = signal<string | null>(null);
  errorTarjeta = signal<string | null>(null);

  modalAbierto = signal<boolean>(false);
  seleccion = signal<{ tipo: TipoPago; periodo: number | null; etiqueta: string } | null>(null);

  metodoSeleccionado = signal<MetodoPago>('YAPE');

  pagoForm = this.fb.group({
    metodo: ['YAPE' as MetodoPago, [Validators.required]],
    numeroTarjeta: [''],
    titular: [''],
    vencimiento: [''],
    cvv: ['']
  });

  canPay = computed(() => this.authService.hasRole('APODERADO'));
  esTarjeta = computed(() => this.metodoSeleccionado() === 'TARJETA');
  esYape = computed(() => this.metodoSeleccionado() === 'YAPE');

  /** Número Yape de demostración de la institución. */
  readonly numeroYape = '999 888 777';

  get correoBoleta(): string {
    return this.authService.currentUser()?.correo ?? '';
  }

  matriculaPago = computed<Pago | null>(
    () => this.estadoCuenta()?.pagos.find((p) => p.tipo === 'MATRICULA') ?? null
  );

  pensiones = computed<Pago[]>(
    () =>
      (this.estadoCuenta()?.pagos ?? [])
        .filter((p) => p.tipo === 'PENSION')
        .sort((a, b) => a.periodo - b.periodo)
  );

  porcentajePensiones = computed(() => {
    const e = this.estadoCuenta();
    if (!e || e.totalPensiones === 0) return 0;
    return Math.round((e.pensionesPagadas / e.totalPensiones) * 100);
  });

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.isLoading.set(true);
    this.mensajeError.set(null);
    this.pagoService.estadoCuenta(this.matriculaId).subscribe({
      next: (data) => {
        this.estadoCuenta.set(data);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.mensajeError.set(err.error?.message || 'No se pudo cargar el estado de cuenta.');
        this.isLoading.set(false);
      }
    });
  }

  abrirPagoMatricula(): void {
    this.abrirModal('MATRICULA', null, 'Matrícula');
  }

  abrirPagoPension(p: Pago): void {
    this.abrirModal('PENSION', p.periodo, `Pensión cuota ${p.periodo}`);
  }

  private abrirModal(tipo: TipoPago, periodo: number | null, etiqueta: string): void {
    if (!this.canPay()) return;
    this.pagoForm.reset({
      metodo: 'YAPE',
      numeroTarjeta: '',
      titular: '',
      vencimiento: '',
      cvv: ''
    });
    this.metodoSeleccionado.set('YAPE');
    this.seleccion.set({ tipo, periodo, etiqueta });
    this.mensajeError.set(null);
    this.errorTarjeta.set(null);
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    this.modalAbierto.set(false);
    this.seleccion.set(null);
  }

  elegirMetodo(metodo: MetodoPago): void {
    this.metodoSeleccionado.set(metodo);
    this.pagoForm.patchValue({ metodo });
    this.errorTarjeta.set(null);
  }

  /** Solo dígitos, agrupados cada 4 con espacios (máx. 16 dígitos). */
  onNumeroTarjetaInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digitos = input.value.replace(/\D/g, '').slice(0, 16);
    const formateado = (digitos.match(/.{1,4}/g) ?? []).join(' ');
    input.value = formateado;
    this.pagoForm.patchValue({ numeroTarjeta: formateado }, { emitEvent: false });
  }

  /** Solo dígitos (máx. 4). No acepta letras. */
  onCvvInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digitos = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digitos;
    this.pagoForm.patchValue({ cvv: digitos }, { emitEvent: false });
  }

  /** Solo dígitos y formatea como MM/AA (máx. 4 dígitos). No acepta letras. */
  onVencimientoInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digitos = input.value.replace(/\D/g, '').slice(0, 4);
    const formateado = digitos.length >= 3
      ? `${digitos.slice(0, 2)}/${digitos.slice(2)}`
      : digitos;
    input.value = formateado;
    this.pagoForm.patchValue({ vencimiento: formateado }, { emitEvent: false });
  }

  confirmarPago(): void {
    const sel = this.seleccion();
    if (!sel) return;

    const metodo = this.metodoSeleccionado();

    if (metodo === 'TARJETA') {
      const numero = (this.pagoForm.value.numeroTarjeta ?? '').replace(/\s+/g, '');
      const titular = (this.pagoForm.value.titular ?? '').trim();
      const vencimiento = (this.pagoForm.value.vencimiento ?? '').trim();
      const cvv = (this.pagoForm.value.cvv ?? '').trim();

      if (!/^\d{16}$/.test(numero)) {
        this.errorTarjeta.set('El número de tarjeta debe tener exactamente 16 dígitos.');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(vencimiento)) {
        this.errorTarjeta.set('El vencimiento debe tener el formato MM/AA (ej. 12/31).');
        return;
      }
      if (!titular || !cvv) {
        this.errorTarjeta.set('Complete el titular y el CVV de la tarjeta.');
        return;
      }
      this.errorTarjeta.set(null);
    }

    const body: PagoRequest = {
      tipo: sel.tipo,
      metodo
    };
    if (sel.tipo === 'PENSION' && sel.periodo != null) {
      body.periodo = sel.periodo;
    }

    this.saving.set(true);
    this.pagoService.pagar(this.matriculaId, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.cerrarModal();
        this.mensajeExito.set(
          `${sel.etiqueta} registrada correctamente con ${ETIQUETAS_METODO[body.metodo]}. ` +
          `Boleta enviada a ${this.correoBoleta || 'tu correo'}.`
        );
        this.cargar();
      },
      error: (err) => {
        this.saving.set(false);
        this.mensajeError.set(err.error?.message || 'No se pudo registrar el pago.');
      }
    });
  }

  getMes(periodo: number): string {
    return `Cuota ${periodo}`;
  }

  metodoLabel(metodo: MetodoPago | null): string {
    return metodo ? ETIQUETAS_METODO[metodo] : '—';
  }

  soles(monto: number): string {
    return `S/ ${Number(monto ?? 0).toFixed(2)}`;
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

  puedePagarPension(p: Pago): boolean {
    return this.canPay() && this.estadoCuenta()?.matriculaPagada === true && p.estado === 'PENDIENTE';
  }

  get metodos(): MetodoPago[] {
    return ['YAPE', 'TARJETA', 'EFECTIVO', 'TRANSFERENCIA'];
  }

  get etiquetaMetodo(): Record<MetodoPago, string> {
    return ETIQUETAS_METODO;
  }
}
