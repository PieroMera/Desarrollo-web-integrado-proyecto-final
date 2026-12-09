export interface PerfilResponse {
  id: number;
  nombres: string;
  apellidos: string;
  correo: string;
  activo: boolean;
  roles: string[];
  creadoEn: string;
}

export interface ActualizarPerfilRequest {
  nombres: string;
  apellidos: string;
  correo: string;
}

export interface CambiarPasswordRequest {
  passwordActual: string;
  passwordNueva: string;
}

export interface MessageResponse {
  mensaje: string;
}
