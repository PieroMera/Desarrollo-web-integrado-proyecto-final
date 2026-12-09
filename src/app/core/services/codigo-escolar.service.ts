import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, of } from 'rxjs';
import { API_URL } from '../config/api-url';

@Injectable({ providedIn: 'root' })
export class CodigoEscolarService {
  private readonly http = inject(HttpClient);

  sugerir(tipo: 'ALUMNO' | 'DOCENTE') {
    return this.http.get<{ codigo: string }>(`${API_URL}/codigos-escolares/${tipo}/siguiente`)
      .pipe(map(respuesta => respuesta.codigo), catchError(() => of('')));
  }
}
