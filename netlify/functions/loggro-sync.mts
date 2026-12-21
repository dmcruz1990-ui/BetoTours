// ============================================================
// Loggro / Ayenda PMS — MODO SOMBRA: sincronización automática cada 10 minutos.
// Solo lee reservas de Loggro y las copia a la tabla aparte loggro_reservas.
// Además mantiene viva la sesión (el token vence tras 1 hora sin uso).
// No hace nada si LOGGRO_ENABLED no es "1" o si no hay sesión.
// ============================================================
import { cfg, leerSesion, sincronizar } from '../lib/loggro.mts';

export default async () => {
  if (!cfg().enabled) return new Response('apagado');
  try {
    const s = await leerSesion();
    if (!s.token) return new Response('sin sesión');
    const r = await sincronizar();
    return new Response(`ok ${r.total}`);
  } catch (e: any) {
    console.error('loggro-sync:', e?.message || e);
    return new Response('error', { status: 500 });
  }
};

export const config = { schedule: '*/10 * * * *' };
