import { API_URL } from '../config/api-url';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { EstadoCuenta, Pago, PagoReporte, PagoRequest } from '../models/pago.models';

@Injectable({
  providedIn: 'root'
})
export class PagoService {
  private http = inject(HttpClient);

  private baseUrl(matriculaId: number): string {
    return `${API_URL}/matriculas/${matriculaId}/pagos`;
  }

  estadoCuenta(matriculaId: number): Observable<EstadoCuenta> {
    return this.http.get<EstadoCuenta>(this.baseUrl(matriculaId));
  }

  pagar(matriculaId: number, data: PagoRequest): Observable<Pago> {
    return this.http.post<Pago>(this.baseUrl(matriculaId), data);
  }

  reporteRecaudacion(): Observable<PagoReporte[]> {
    return this.http.get<PagoReporte[]>(`${API_URL}/pagos`);
  }

  anularPago(id: number): Observable<PagoReporte> {
    return this.http.patch<PagoReporte>(`${API_URL}/pagos/${id}/anular`, {});
  }
}
