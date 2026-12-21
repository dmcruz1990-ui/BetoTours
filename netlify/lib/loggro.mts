// ============================================================
// Loggro / Ayenda PMS — núcleo del MODO SOMBRA (solo lectura)
//
// Reglas de seguridad de este módulo:
//   • Apagado por defecto: sin LOGGRO_ENABLED=1 no llama a Loggro.
//   • Por defecto apunta al servidor de PRUEBAS (staging). Producción solo si
//     LOGGRO_BASE=https://aos.ayenda.co está puesto a propósito en Netlify.
//   • Nunca crea, modifica ni cancela reservas en Loggro. Los únicos POST son
//     los de iniciar sesión (pedir código y validarlo).
//   • Nunca escribe en `reservations`: solo en las tablas aparte
//     `loggro_sesion` y `loggro_reservas`.
//
// Variables de entorno (Netlify → Site configuration → Environment variables):
//   LOGGRO_ENABLED        "1" para encender. Cualquier otro valor = apagado.
//   LOGGRO_BASE           URL del PMS. Por defecto http://staging-aos.ayenda.co (pruebas).
//   LOGGRO_PHONE          celular con el que se entra a Ayenda (sin +57).
//   LOGGRO_AREA_CODE      indicativo del país. Por defecto 57.
//   LOGGRO_DOCUMENTO      cédula/NIT del dueño del hotel (para buscar el hotel_id).
//   LOGGRO_API_KEY        API Key de integración externa (X-Api-Key). Opcional.
//   LOGGRO_HOTEL_ID       id del hotel en Loggro. Opcional (se averigua con LOGGRO_DOCUMENTO).
//   SUPABASE_SERVICE_KEY  clave de servicio de Supabase (ya existe para los correos).
// ============================================================

export const SUPABASE_URL = process.env.SUPABASE_URL || 'https://evodmxqehoyjfkiulrwf.supabase.co';
export const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY
  || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2b2RteHFlaG95amZraXVscndmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzMjg3ODksImV4cCI6MjA5NTkwNDc4OX0.OOPmj5K_MP4kjjQshsbNZoBf1WNykLtBHugxl56WYrc';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';

const env = (k: string) => (process.env[k] || '').trim();
export const cfg = () => {
  const base = (env('LOGGRO_BASE') || 'http://staging-aos.ayenda.co').replace(/\/+$/, '');
  return {
    enabled: env('LOGGRO_ENABLED') === '1',
    base,
    produccion: /\/\/aos\.ayenda\.co$/i.test(base),
    phone: env('LOGGRO_PHONE').replace(/\D/g, ''),
    areaCode: Number(env('LOGGRO_AREA_CODE') || 57),
    documento: env('LOGGRO_DOCUMENTO').replace(/[^\dA-Za-z]/g, ''),
    apiKey: env('LOGGRO_API_KEY'),
    hotelId: env('LOGGRO_HOTEL_ID'),
    serviceKey: !!SERVICE_KEY,
  };
};

// Ventana que se sincroniza y se compara: 30 días atrás hasta 365 adelante.
export const VENTANA_ATRAS = 30;
export const VENTANA_ADELANTE = 365;
const hoyBogota = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
const sumarDias = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10);
};
export const ventana = () => { const h = hoyBogota(); return { desde: sumarDias(h, -VENTANA_ATRAS), hasta: sumarDias(h, VENTANA_ADELANTE) }; };

// ---------- Supabase (tablas aparte, con la clave de servicio) ----------
async function sb(path: string, init: RequestInit = {}) {
  if (!SERVICE_KEY) throw new Error('Falta SUPABASE_SERVICE_KEY en Netlify.');
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${txt.slice(0, 200)}`);
  return txt ? JSON.parse(txt) : null;
}

export type Sesion = { token: string | null; token_at: string | null; last_ok_at: string | null; last_sync_at: string | null; last_error: string | null };
export async function leerSesion(): Promise<Sesion> {
  const rows = await sb('loggro_sesion?id=eq.1&select=token,token_at,last_ok_at,last_sync_at,last_error');
  return rows?.[0] || { token: null, token_at: null, last_ok_at: null, last_sync_at: null, last_error: null };
}
export async function guardarSesion(campos: Partial<Sesion>) {
  await sb('loggro_sesion?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: 1, ...campos, updated_at: new Date().toISOString() }),
  });
}

// ---------- Llamadas a Loggro ----------
export class LoggroError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
function explicar(status: number, body: any): string {
  const e = body?.errors || {};
  const t = [e.title, e.details].filter(Boolean).join(' — ');
  if (status === 401) return `Loggro no aceptó las credenciales (401)${t ? ': ' + t : ''}.`;
  if (status === 429) return 'Demasiados intentos de inicio de sesión (máximo 5 por hora). Esperen un rato.';
  if (status === 503) return 'El servicio de códigos SMS/WhatsApp de Loggro está caído. Intenten en unos minutos.';
  if (status === 404) return `Loggro respondió 404 (no encontrado)${t ? ': ' + t : ''}.`;
  if (status === 422) return `Loggro rechazó los datos (422)${t ? ': ' + t : ''}.`;
  return `Loggro respondió ${status}${t ? ': ' + t : ''}.`;
}

async function loggro(method: 'GET' | 'POST' | 'DELETE', path: string, opts: { token?: string; apiKey?: string; body?: unknown } = {}) {
  const c = cfg();
  if (!c.enabled) throw new LoggroError(0, 'La integración con Loggro está apagada (LOGGRO_ENABLED).');
  // Candado: este módulo jamás crea ni modifica datos en Loggro, salvo el inicio/cierre de sesión.
  const permitido = method === 'GET' || path.startsWith('/api/v1/sessions');
  if (!permitido) throw new LoggroError(0, `Bloqueado por modo sombra: ${method} ${path}`);

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.apiKey) headers['X-Api-Key'] = opts.apiKey;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  let r: Response;
  try {
    r = await fetch(c.base + path, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: ctrl.signal });
  } catch (e: any) {
    throw new LoggroError(0, `No se pudo conectar con ${c.base}: ${e?.name === 'AbortError' ? 'tardó demasiado' : e?.message || e}`);
  } finally { clearTimeout(t); }
  const txt = await r.text();
  let body: any = null; try { body = txt ? JSON.parse(txt) : null; } catch { body = { raw: txt.slice(0, 300) }; }
  if (!r.ok) throw new LoggroError(r.status, explicar(r.status, body));
  return { body, headers: r.headers };
}

export async function salud() {
  const { body } = await loggro('GET', '/api/status');
  return body;
}

export async function enviarCodigo() {
  const c = cfg();
  if (!c.phone) throw new LoggroError(0, 'Falta LOGGRO_PHONE en Netlify.');
  await loggro('POST', '/api/v1/sessions/send_otp', { body: { phone: c.phone, area_code: c.areaCode } });
  // Loggro siempre responde "OTP sent" (aunque el número no exista o haya espera de 2 min).
}

export async function validarCodigo(otp: string) {
  const c = cfg();
  const limpio = String(otp || '').replace(/\D/g, '');
  if (!limpio) throw new LoggroError(0, 'Escribe el código que llegó por SMS o WhatsApp.');
  const { body } = await loggro('POST', '/api/v1/sessions', { body: { phone: c.phone, area_code: c.areaCode, otp: limpio } });
  if (!body?.token) throw new LoggroError(0, 'Loggro no devolvió el token.');
  const ahora = new Date().toISOString();
  await guardarSesion({ token: body.token, token_at: ahora, last_ok_at: ahora, last_error: null });
}

export async function cerrarSesion() {
  const s = await leerSesion();
  if (s.token) { try { await loggro('DELETE', '/api/v1/sessions', { token: s.token }); } catch { /* da igual: lo olvidamos */ } }
  await guardarSesion({ token: null, token_at: null, last_error: null });
}

// Trae todas las reservas de la ventana (solo lectura) y las guarda en loggro_reservas.
export async function sincronizar(): Promise<{ total: number; paginas: number }> {
  const s = await leerSesion();
  if (!s.token) throw new LoggroError(0, 'No hay sesión con Loggro. Pide un código y conéctate primero.');
  const { desde, hasta } = ventana();
  const corrida = new Date().toISOString();
  let pagina = 1, paginas = 1, total = 0;
  try {
    do {
      const q = new URLSearchParams({ limit: '50', page: String(pagina), 'search_all_date_fields[start_date]': desde, 'search_all_date_fields[end_date]': hasta });
      const { body, headers } = await loggro('GET', `/api/v1/hotels/reservations?${q}`, { token: s.token });
      paginas = Math.min(Number(headers.get('Total-Pages') || 1), 60);
      const filas = (Array.isArray(body?.data) ? body.data : []).filter((r: any) => r && r.id != null).map((r: any) => ({
        id: r.id, status: r.status ?? null, stage: r.stage ?? null, total: r.total ?? null,
        start_at: r.start_at ?? null, end_at: r.end_at ?? null, adults: r.adults ?? null, children: r.children ?? null,
        creada_en: r.created_at ?? null, raw: r, synced_at: corrida,
      }));
      if (filas.length) {
        await sb('loggro_reservas?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(filas) });
      }
      total += filas.length;
      pagina++;
    } while (pagina <= paginas);
  } catch (e: any) {
    if (e instanceof LoggroError && e.status === 401) {
      await guardarSesion({ token: null, last_error: 'La sesión con Loggro venció. Hay que pedir un código nuevo.' });
    } else {
      await guardarSesion({ last_error: String(e?.message || e).slice(0, 300) });
    }
    throw e;
  }
  await guardarSesion({ last_ok_at: corrida, last_sync_at: corrida, last_error: null });
  return { total, paginas };
}

export async function buscarHotel() {
  const c = cfg();
  if (!c.apiKey) throw new LoggroError(0, 'Falta LOGGRO_API_KEY en Netlify.');
  if (!c.documento) throw new LoggroError(0, 'Falta LOGGRO_DOCUMENTO en Netlify.');
  const { body } = await loggro('GET', `/api/v1/hotels/find_by?${new URLSearchParams({ hotel_document_number: c.documento })}`, { apiKey: c.apiKey });
  return (body?.data || []).map((h: any) => ({ hotel_id: h.hotel_id, name: h.name, status: h.status }));
}

export async function disponibilidad(start_date: string, end_date: string, adults: number) {
  const c = cfg();
  if (!c.apiKey) throw new LoggroError(0, 'Falta LOGGRO_API_KEY en Netlify.');
  if (!c.hotelId) throw new LoggroError(0, 'Falta LOGGRO_HOTEL_ID en Netlify.');
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  if (!fecha.test(start_date) || (end_date && !fecha.test(end_date))) throw new LoggroError(0, 'Fechas inválidas.');
  const q = new URLSearchParams({ start_date, adults: String(Math.max(1, Math.min(20, Number(adults) || 1))) });
  if (end_date) q.set('end_date', end_date);
  const { body } = await loggro('GET', `/api/v1/hotels/${encodeURIComponent(c.hotelId)}/availability?${q}`, { apiKey: c.apiKey });
  return body?.data || null;
}
