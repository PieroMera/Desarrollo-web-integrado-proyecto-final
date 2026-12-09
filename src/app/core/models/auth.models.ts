export interface LoginRequest {
  correo: string;
  password: string;
}

export interface AuthResponse {
  token: string;
  tipo: string;
  expiraEnSegundos: number;
  correo: string;
  nombres: string;
  apellidos: string;
  roles: string[];
}

export interface UsuarioInfo {
  correo: string;
  nombres: string;
  apellidos: string;
  roles: string[];
}

export interface ForgotPasswordRequest {
  correo: string;
}

export interface ResetPasswordRequest {
  token: string;
  password: string;
}

export interface MessageResponse {
  mensaje: string;
}

export interface ApiError {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  details?: string[] | null;
}