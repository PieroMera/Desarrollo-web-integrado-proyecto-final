export type TipoPago = 'MATRICULA' | 'PENSION';
export type MetodoPago = 'TARJETA' | 'YAPE' | 'EFECTIVO' | 'TRANSFERENCIA';
export type EstadoPago = 'PENDIENTE' | 'PAGADO' | 'ANULADO';

export interface Pago {
  id: number;
  tipo: TipoPago;
  periodo: number;
  monto: number;
  metodo: MetodoPago | null;
  estado: EstadoPago;
  nroOperacion: string | null;
  fechaPago: string | null;
}

export interface EstadoCuenta {
  matriculaId: number;
  alumno: string;
  montoMatricula: number;
  montoPension: number;
  totalPagado: number;
  totalPendiente: number;
  matriculaPagada: boolean;
  pensionesPagadas: number;
  totalPensiones: number;
  pagos: Pago[];
}

export interface PagoRequest {
  tipo: TipoPago;
  periodo?: number | null;
  metodo: MetodoPago;
  nroOperacion?: string;
}

export interface PagoReporte {
  id: number;
  matriculaId: number;
  codigoAlumno: string;
  alumno: string;
  grado: string;
  seccion: string;
  tipo: TipoPago;
  periodo: number;
  concepto: string;
  monto: number;
  metodo: MetodoPago | null;
  estado: EstadoPago;
  nroOperacion: string | null;
  fechaPago: string | null;
  registradoPor: string | null;
  creadoEn: string;
}
