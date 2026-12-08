export type EstadoAsistencia = 'ASISTIO' | 'TARDANZA' | 'FALTA' | 'JUSTIFICADA';

export interface AsistenciaRequest {
  matriculaId: number;
  fecha: string; // YYYY-MM-DD
  bloqueHorarioId?: number;
  estado: EstadoAsistencia;
  observacion?: string;
}

export type EstadoJustificacion = 'PENDIENTE' | 'ACEPTADA' | 'RECHAZADA';

export const ETIQUETA_JUSTIFICACION: Record<EstadoJustificacion, string> = {
  PENDIENTE: 'Pendiente de revisión',
  ACEPTADA: 'Aceptada',
  RECHAZADA: 'Rechazada'
};

export interface AsistenciaResponse {
  id: number;
  matriculaId: number;
  codigoAlumno: string;
  alumno: string;
  bloqueHorarioId?: number | null;
  cursoClase?: string | null;
  inicioClase?: string | null;
  finClase?: string | null;
  motivoJustificacion?: string | null;
  estadoJustificacion?: EstadoJustificacion | null;
  fecha: string;
  estado: EstadoAsistencia;
  observacion?: string;
}