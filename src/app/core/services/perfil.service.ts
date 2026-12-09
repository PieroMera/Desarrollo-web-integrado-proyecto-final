import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config/api-url';
import {
  PerfilResponse,
  ActualizarPerfilRequest,
  CambiarPasswordRequest,
  MessageResponse
} from '../models/perfil.models';

@Injectable({
  providedIn: 'root'
})
export class PerfilService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/perfil`;

  obtener(): Observable<PerfilResponse> {
    return this.http.get<PerfilResponse>(this.apiUrl);
  }

  actualizar(req: ActualizarPerfilRequest): Observable<PerfilResponse> {
    return this.http.put<PerfilResponse>(this.apiUrl, req);
  }

  cambiarPassword(req: CambiarPasswordRequest): Observable<MessageResponse> {
    return this.http.post<MessageResponse>(`${this.apiUrl}/password`, req);
  }
}
