export type RolCodigo = 'ADMIN' | 'DIRECTOR' | 'DOCENTE' | 'APODERADO';

export interface RolUsuario {
  codigo: RolCodigo;
  etiqueta: string;
}

export const ROLES_USUARIO: RolUsuario[] = [
  { codigo: 'ADMIN', etiqueta: 'Administrador' },
  { codigo: 'DIRECTOR', etiqueta: 'Director' },
  { codigo: 'DOCENTE', etiqueta: 'Docente' },
  { codigo: 'APODERADO', etiqueta: 'Apoderado' }
];

export interface UsuarioResponse {
  id: number;
  nombres: string;
  apellidos: string;
  correo: string;
  activo: boolean;
  roles: RolCodigo[];
  creadoEn: string;
}

export interface CrearUsuarioRequest {
  nombres: string;
  apellidos: string;
  correo: string;
  password: string;
  roles: string[];
}

export interface EstadoUsuarioRequest {
  activo: boolean;
}
