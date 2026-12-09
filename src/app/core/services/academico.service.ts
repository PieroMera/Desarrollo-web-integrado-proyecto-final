import { API_URL } from '../config/api-url';
﻿import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  AnioLectivoResponse,
  BloqueHorario,
  BloqueHorarioRequest,
  TramoHorario,
  PausaHorario,
  GradoResponse,
  AulaRequest,
  AulaResponse,
  CursoRequest,
  CursoResponse,
  AsignacionRequest,
  AsignacionResponse
} from '../models/academico.models';

@Injectable({
  providedIn: 'root'
})
export class AcademicoService {
  private http = inject(HttpClient);
  private baseUrl = API_URL;

  getHorarioAula(aulaId: number): Observable<BloqueHorario[]> {
    return this.http.get<BloqueHorario[]>(`${this.baseUrl}/aulas/${aulaId}/horario`);
  }

  getHorarioAlumno(alumnoId: number): Observable<BloqueHorario[]> {
    return this.http.get<BloqueHorario[]>(`${this.baseUrl}/alumnos/${alumnoId}/horario`);
  }

  getHorarioDocente(): Observable<BloqueHorario[]> {
    return this.http.get<BloqueHorario[]>(`${this.baseUrl}/docentes/mi-horario`);
  }

  getPausasHorario(): Observable<PausaHorario[]> {
    return this.http.get<PausaHorario[]>(`${this.baseUrl}/horarios/pausas`);
  }

  consultarOcupados(aulaId: number, asignacionId: number, dia: number, excluirId?: number): Observable<TramoHorario[]> {
    let params = new HttpParams().set('asignacionId', asignacionId).set('dia', dia);
    if (excluirId != null) params = params.set('excluirId', excluirId);
    return this.http.get<TramoHorario[]>(`${this.baseUrl}/aulas/${aulaId}/horario/ocupados`, { params });
  }

  guardarBloqueHorario(aulaId: number, datos: BloqueHorarioRequest, id?: number): Observable<BloqueHorario> {
    const url = `${this.baseUrl}/aulas/${aulaId}/horario`;
    return id ? this.http.put<BloqueHorario>(`${url}/${id}`, datos) : this.http.post<BloqueHorario>(url, datos);
  }

  eliminarBloqueHorario(aulaId: number, id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/aulas/${aulaId}/horario/${id}`);
  }

  getCursos(): Observable<CursoResponse[]> {
    return this.http.get<CursoResponse[]>(`${this.baseUrl}/cursos`);
  }

  createCurso(data: CursoRequest): Observable<CursoResponse> {
    return this.http.post<CursoResponse>(`${this.baseUrl}/cursos`, data);
  }

  getGrados(): Observable<GradoResponse[]> {
    return this.http.get<GradoResponse[]>(`${this.baseUrl}/grados`);
  }

  getAniosLectivos(): Observable<AnioLectivoResponse[]> {
    return this.http.get<AnioLectivoResponse[]>(`${this.baseUrl}/anios-lectivos`);
  }

  getAulas(anio?: number, grado?: number): Observable<AulaResponse[]> {
    let params = new HttpParams();
    if (anio) params = params.set('anio', anio.toString());
    if (grado) params = params.set('grado', grado.toString());
    return this.http.get<AulaResponse[]>(`${this.baseUrl}/aulas`, { params });
  }

  createAula(data: AulaRequest): Observable<AulaResponse> {
    return this.http.post<AulaResponse>(`${this.baseUrl}/aulas`, data);
  }

  getAsignaciones(aulaId?: number): Observable<AsignacionResponse[]> {
    let params = new HttpParams();
    if (aulaId) params = params.set('aulaId', aulaId.toString());
    return this.http.get<AsignacionResponse[]>(`${this.baseUrl}/asignaciones-docentes`, { params });
  }

  createAsignacion(data: AsignacionRequest): Observable<AsignacionResponse> {
    return this.http.post<AsignacionResponse>(`${this.baseUrl}/asignaciones-docentes`, data);
  }
}
