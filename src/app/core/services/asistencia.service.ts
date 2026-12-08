import { API_URL } from '../config/api-url';
﻿import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AsistenciaRequest, AsistenciaResponse } from '../models/asistencia.models';

@Injectable({
  providedIn: 'root'
})
export class AsistenciaService {
  private http = inject(HttpClient);
  private apiUrl = `${API_URL}/asistencias`;

  getAsistencias(fecha: string, aulaId: number, bloqueHorarioId?: number): Observable<AsistenciaResponse[]> {
    let params = new HttpParams().set('fecha', fecha).set('aulaId', aulaId);
    if (bloqueHorarioId != null) params = params.set('bloqueHorarioId', bloqueHorarioId);
    return this.http.get<AsistenciaResponse[]>(this.apiUrl, { params });
  }

  registrarAsistencia(data: AsistenciaRequest): Observable<AsistenciaResponse> {
    return this.http.post<AsistenciaResponse>(this.apiUrl, data);
  }

  corregirAsistencia(id: number, cambios: Pick<AsistenciaRequest, 'estado' | 'observacion'>): Observable<AsistenciaResponse> {
    return this.http.patch<AsistenciaResponse>(`${this.apiUrl}/${id}`, cambios);
  }

  solicitarJustificacion(id: number, motivo: string): Observable<AsistenciaResponse> {
    return this.http.post<AsistenciaResponse>(`${this.apiUrl}/${id}/justificacion`, { motivo });
  }

  revisarJustificacion(id: number, aceptada: boolean): Observable<AsistenciaResponse> {
    return this.http.patch<AsistenciaResponse>(`${this.apiUrl}/${id}/justificacion`, { aceptada });
  }

  getAsistenciasPorMatricula(matriculaId: number): Observable<AsistenciaResponse[]> {
    return this.http.get<AsistenciaResponse[]>(`${this.apiUrl}/matricula/${matriculaId}`);
  }

  getAsistenciasPorAlumno(alumnoId: number): Observable<AsistenciaResponse[]> {
    return this.http.get<AsistenciaResponse[]>(`${this.apiUrl}/alumno/${alumnoId}`);
  }
}