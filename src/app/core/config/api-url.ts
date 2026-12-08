const host = globalThis.location?.hostname;
const esLocal = !host || ['localhost', '127.0.0.1', '[::1]'].includes(host);

export const API_URL = esLocal
  ? 'http://localhost:8080/api/v1'
  : 'https://backend-intranet-academica-production.up.railway.app/api/v1';
