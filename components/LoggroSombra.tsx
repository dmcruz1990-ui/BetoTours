// ============================================================
// Pestaña "Loggro (prueba)" — MODO SOMBRA, solo lectura.
// Compara las reservas que tiene Loggro/Ayenda con el calendario de la página.
// No cambia nada: ni el calendario ni Ayenda.
// ============================================================
import React, { useEffect, useMemo, useState } from 'react';
import { supabase, Reservation } from '../lib/supabase';

export type LoggroReserva = {
  id: number; status: string | null; stage: string | null; total: number | null;
  start_at: string | null; end_at: string | null; adults: number | null; children: number | null;
  creada_en: string | null; synced_at: string;
};
type Estado = {
  encendido: boolean; servidor: string; base: string; celular: string; tiene_documento: boolean;
  tiene_api_key: boolean; hotel_id: string | null; clave_servicio: boolean; ventana: { desde: string; hasta: string };
  sesion: { conectado: boolean; desde?: string | null; ultimo_ok?: string | null; ultima_sync?: string | null; ultimo_error?: string | null } | null;
  conexion: { ok: boolean; detalle: string } | null;
};

// ---------- Comparación (función pura, probada aparte) ----------
const canceladaLoggro = (r: LoggroReserva) => /cancel|anul/i.test(r.status || '');
const refAyenda = (r: Reservation) => {
  const m = String((r as any).external_ref || '').match(/^ayenda-(\d+)/i);
  return m ? Number(m[1]) : null;
};
const deAyenda = (r: Reservation) => r.source === 'ayenda' || refAyenda(r) !== null;
const totalDistinto = (a: number | null, b: number | null) => {
  if (a == null || b == null || !Number(a) || !Number(b)) return false;
  return Math.abs(Number(a) - Number(b)) > Math.max(1000, Math.abs(Number(a)) * 0.01);
};

export type Comparacion = {
  cuadran: { l: LoggroReserva; r: Reservation }[];
  diferencias: { l: LoggroReserva; r: Reservation; cambios: string[] }[];
  faltan: { l: LoggroReserva; posible: Reservation | null }[];
  sobran: Reservation[];
};

export function compararLoggro(loggro: LoggroReserva[], nuestras: Reservation[]): Comparacion {
  const porRef = new Map<number, Reservation>();
  nuestras.forEach(r => { const k = refAyenda(r); if (k !== null) porRef.set(k, r); });
  const usadas = new Set<string>();
  const out: Comparacion = { cuadran: [], diferencias: [], faltan: [], sobran: [] };

  for (const l of loggro) {
    const r = porRef.get(Number(l.id));
    if (r) {
      usadas.add(r.id);
      const cambios: string[] = [];
      if (l.start_at && l.start_at !== r.check_in) cambios.push(`Llegada: Loggro ${l.start_at} · calendario ${r.check_in}`);
      if (l.end_at && l.end_at !== r.check_out) cambios.push(`Salida: Loggro ${l.end_at} · calendario ${r.check_out}`);
      if (totalDistinto(l.total, r.total)) cambios.push(`Total: Loggro ${cop(l.total)} · calendario ${cop(r.total)}`);
      const lc = canceladaLoggro(l), rc = r.status === 'cancelled';
      if (lc && !rc) cambios.push('Cancelada en Loggro, pero activa en el calendario');
      if (!lc && rc) cambios.push('Activa en Loggro, pero cancelada en el calendario');
      (cambios.length ? out.diferencias.push({ l, r, cambios }) : out.cuadran.push({ l, r }));
    }
  }
  for (const l of loggro) {
    if (porRef.has(Number(l.id)) || canceladaLoggro(l)) continue;
    // ¿Hay una reserva con las mismas fechas que no esté ligada? (p. ej. creada a mano)
    const candidatas = nuestras.filter(r => !usadas.has(r.id) && r.status !== 'cancelled' && r.check_in === l.start_at && r.check_out === l.end_at);
    candidatas.sort((a, b) => Math.abs((a.total || 0) - (l.total || 0)) - Math.abs((b.total || 0) - (l.total || 0)));
    const posible = candidatas[0] || null;
    if (posible) usadas.add(posible.id);
    out.faltan.push({ l, posible });
  }
  const idsLoggro = new Set(loggro.map(l => Number(l.id)));
  out.sobran = nuestras.filter(r => deAyenda(r) && r.status !== 'cancelled' && !usadas.has(r.id) && !idsLoggro.has(refAyenda(r) ?? -1));
  return out;
}

// ---------- Utilidades ----------
const cop = (n: number | null | undefined) => (n == null ? '—' : '$' + Math.round(Number(n)).toLocaleString('es-CO'));
const fecha = (s?: string | null) => (s ? new Date(s.length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '—');
const fechaAno = (s: string) => new Date(s + 'T12:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
const hora = (s?: string | null) => (s ? new Date(s).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'nunca');
const ETAPA: Record<string, string> = { confirm_registered: 'Confirmada', checkin_registered: 'Hospedado', checkout_registered: 'Salió' };

async function llamar(action: string, extra: Record<string, unknown> = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const r = await fetch('/.netlify/functions/loggro', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const body = await r.json().catch(() => ({ error: `La función respondió ${r.status}. ¿Ya está desplegada en Netlify?` }));
  if (!r.ok) throw new Error(body.error || `Error ${r.status}`);
  return body;
}

// ---------- Componente ----------
const LoggroSombra: React.FC = () => {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [cargando, setCargando] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [ocupado, setOcupado] = useState('');
  const [codigoEnviado, setCodigoEnviado] = useState(false);
  const [otp, setOtp] = useState('');
  const [loggro, setLoggro] = useState<LoggroReserva[]>([]);
  const [nuestras, setNuestras] = useState<Reservation[]>([]);
  const [faltaTabla, setFaltaTabla] = useState(false);
  const [disp, setDisp] = useState<{ ini: string; fin: string; adultos: number; data: any | null }>({ ini: '', fin: '', adultos: 2, data: null });
  const [hoteles, setHoteles] = useState<any[] | null>(null);

  const cargarEstado = async () => {
    try { setEstado(await llamar('estado')); }
    catch (e: any) { setMsg({ ok: false, t: e.message }); }
  };
  const cargarDatos = async (ultimaSync?: string | null) => {
    const { data, error } = await supabase.from('loggro_reservas').select('id,status,stage,total,start_at,end_at,adults,children,creada_en,synced_at').order('start_at');
    if (error) { setFaltaTabla(/does not exist|schema cache|relation/i.test(error.message)); setLoggro([]); }
    else {
      setFaltaTabla(false);
      // Solo lo que Loggro devolvió en la última sincronización (lo demás ya no está allá).
      const corte = ultimaSync ? new Date(ultimaSync).getTime() - 120000 : 0;
      setLoggro(((data as LoggroReserva[]) || []).filter(r => new Date(r.synced_at).getTime() >= corte));
    }
  };
  const cargarNuestras = async (desde: string, hasta: string) => {
    const { data } = await supabase.from('reservations').select('*').gte('check_out', desde).lte('check_in', hasta);
    setNuestras((data as Reservation[]) || []);
  };

  useEffect(() => { (async () => { setCargando(true); await cargarEstado(); setCargando(false); })(); }, []);
  useEffect(() => {
    if (!estado) return;
    cargarDatos(estado.sesion?.ultima_sync);
    cargarNuestras(estado.ventana.desde, estado.ventana.hasta);
  }, [estado?.sesion?.ultima_sync, estado?.ventana.desde]);

  const accion = async (nombre: string, fn: () => Promise<any>) => {
    setOcupado(nombre); setMsg(null);
    try { const r = await fn(); if (r?.mensaje) setMsg({ ok: true, t: r.mensaje }); return r; }
    catch (e: any) { setMsg({ ok: false, t: e.message }); }
    finally { setOcupado(''); }
  };

  const comp = useMemo(() => compararLoggro(loggro, nuestras), [loggro, nuestras]);

  if (cargando) return <div className="text-center py-16 text-gray-400"><i className="fa-solid fa-spinner fa-spin text-2xl"></i></div>;

  const conectado = !!estado?.sesion?.conectado;
  const btn = 'px-4 py-2.5 rounded-xl font-bold text-sm disabled:opacity-50';

  return (
    <div className="space-y-5">
      <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-sm text-indigo-900">
        <p className="font-black mb-1"><i className="fa-solid fa-flask mr-2"></i>Modo sombra · solo lectura</p>
        <p>Esta pestaña <b>solo consulta</b> Loggro/Ayenda y compara con el calendario. No crea, cambia ni cancela reservas, ni aquí ni en Ayenda.</p>
      </div>

      {msg && <div className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? 'bg-green-50 text-green-800 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>{msg.t}</div>}

      {/* Estado */}
      <div className="bg-white border rounded-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-black text-lg">Estado de la conexión</h3>
          <button onClick={() => accion('estado', cargarEstado)} className={`${btn} bg-gray-100 text-gray-700`} disabled={!!ocupado}><i className="fa-solid fa-rotate mr-1.5"></i>Actualizar</button>
        </div>
        {estado ? (
          <div className="grid sm:grid-cols-2 gap-2 text-sm">
            <Linea ok={estado.encendido} t={estado.encendido ? 'Integración encendida' : 'Integración apagada (LOGGRO_ENABLED)'} />
            <Linea ok={estado.servidor === 'pruebas' ? null : true} t={`Servidor de ${estado.servidor}`} />
            <Linea ok={estado.clave_servicio} t={estado.clave_servicio ? 'Clave de servicio de Supabase lista' : 'Falta SUPABASE_SERVICE_KEY'} />
            <Linea ok={!!estado.celular} t={estado.celular ? `Celular configurado ${estado.celular}` : 'Falta LOGGRO_PHONE'} />
            <Linea ok={estado.conexion ? estado.conexion.ok : null} t={estado.conexion ? (estado.conexion.ok ? 'Loggro responde' : estado.conexion.detalle) : 'Sin probar (apagado)'} />
            <Linea ok={conectado} t={conectado ? `Sesión activa desde ${hora(estado.sesion?.desde)}` : 'Sin sesión con Loggro'} />
            <Linea ok={estado.tiene_api_key ? true : null} t={estado.tiene_api_key ? 'API Key configurada' : 'Sin API Key (disponibilidad no disponible)'} />
            <Linea ok={estado.hotel_id ? true : null} t={estado.hotel_id ? `Hotel ID ${estado.hotel_id}` : 'Sin Hotel ID'} />
            <p className="sm:col-span-2 text-gray-500 mt-1">Última sincronización: <b>{hora(estado.sesion?.ultima_sync)}</b> · se repite sola cada 10 minutos mientras haya sesión.</p>
            {estado.sesion?.ultimo_error && <p className="sm:col-span-2 text-red-600 font-semibold">Último error: {estado.sesion.ultimo_error}</p>}
          </div>
        ) : <p className="text-sm text-gray-500">No se pudo leer el estado. Si la función aún no está desplegada, espera unos minutos.</p>}
      </div>

      {faltaTabla && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 text-sm text-amber-900">
          Falta crear las tablas del modo sombra en Supabase: corre el archivo <code>supabase/migrations/0005_loggro_sombra.sql</code> en el SQL Editor.
        </div>
      )}

      {/* Conectar */}
      {estado?.encendido && (
        <div className="bg-white border rounded-2xl p-5">
          <h3 className="font-black text-lg mb-1">Conectar con Loggro</h3>
          {conectado ? (
            <div className="flex flex-wrap gap-2 items-center">
              <span className="text-sm text-green-700 font-semibold"><i className="fa-solid fa-circle-check mr-1"></i>Conectado</span>
              <button onClick={() => accion('sync', async () => { const r = await llamar('sincronizar'); await cargarEstado(); return r; })} disabled={!!ocupado} className={`${btn} bg-indigo-600 text-white`}>
                {ocupado === 'sync' ? <i className="fa-solid fa-spinner fa-spin mr-1.5"></i> : <i className="fa-solid fa-arrows-rotate mr-1.5"></i>}Sincronizar ahora
              </button>
              <button onClick={() => { if (confirm('¿Cerrar la sesión con Loggro? La sincronización se detiene hasta pedir otro código.')) accion('off', async () => { const r = await llamar('desconectar'); await cargarEstado(); return r; }); }} disabled={!!ocupado} className={`${btn} bg-gray-100 text-gray-700`}>Desconectar</button>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-600 mb-3">Loggro enviará un código por SMS y WhatsApp al celular <b>{estado.celular || '(sin configurar)'}</b>. Escríbelo aquí. El permiso dura 1 hora y se mantiene solo mientras sincroniza.</p>
              <p className="text-xs text-amber-700 mb-3"><i className="fa-solid fa-triangle-exclamation mr-1"></i>Según la documentación de Loggro, cada inicio de sesión invalida el anterior. Si Beto usa la app de Ayenda con este mismo número, confirma con soporte que no lo saque.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => accion('otp', async () => { const r = await llamar('enviar_codigo'); setCodigoEnviado(true); return r; })} disabled={!!ocupado || !estado.celular} className={`${btn} bg-indigo-600 text-white`}>
                  <i className="fa-solid fa-comment-sms mr-1.5"></i>{codigoEnviado ? 'Reenviar código' : 'Enviar código'}
                </button>
                {codigoEnviado && <>
                  <input value={otp} onChange={e => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Código" className="border rounded-xl px-3 py-2 w-32 text-center font-bold tracking-widest" />
                  <button onClick={() => accion('val', async () => { const r = await llamar('validar_codigo', { otp }); setOtp(''); setCodigoEnviado(false); await cargarEstado(); return r; })} disabled={!!ocupado || !otp.trim()} className={`${btn} bg-green-600 text-white`}>Conectar</button>
                </>}
              </div>
            </>
          )}
        </div>
      )}

      {/* Comparación */}
      {estado?.sesion?.ultima_sync && !faltaTabla && (
        <div className="bg-white border rounded-2xl p-5">
          <h3 className="font-black text-lg mb-1">Loggro vs. calendario</h3>
          <p className="text-xs text-gray-500 mb-4">Del {fechaAno(estado.ventana.desde)} al {fechaAno(estado.ventana.hasta)} · {loggro.length} reservas en Loggro.</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
            <Contador n={comp.cuadran.length} t="Cuadran" c="green" />
            <Contador n={comp.diferencias.length} t="Con diferencias" c="amber" />
            <Contador n={comp.faltan.length} t="En Loggro, no en el calendario" c="red" />
            <Contador n={comp.sobran.length} t="En el calendario, no en Loggro" c="gray" />
          </div>

          {comp.diferencias.length > 0 && <Seccion titulo="Con diferencias">
            {comp.diferencias.map(({ l, r, cambios }) => (
              <Fila key={l.id} izq={`#${l.id} · ${r.guest_name} · ${r.room_name || r.room_id}`} der={ETAPA[l.stage || ''] || l.stage || ''}>
                {cambios.map((c, i) => <li key={i}>{c}</li>)}
              </Fila>
            ))}
          </Seccion>}

          {comp.faltan.length > 0 && <Seccion titulo="En Loggro pero no en el calendario">
            {comp.faltan.map(({ l, posible }) => (
              <Fila key={l.id} izq={`#${l.id} · ${fecha(l.start_at)} → ${fecha(l.end_at)} · ${cop(l.total)} · ${l.adults ?? '?'} adultos`} der={ETAPA[l.stage || ''] || l.stage || ''}>
                {posible
                  ? <li>Puede ser <b>{posible.guest_name}</b> en {posible.room_name || posible.room_id} (mismas fechas, {cop(posible.total)}), pero no está ligada al #{l.id}.</li>
                  : <li>No hay ninguna reserva con esas fechas en el calendario. Revisa si el correo de Ayenda llegó.</li>}
              </Fila>
            ))}
          </Seccion>}

          {comp.sobran.length > 0 && <Seccion titulo="En el calendario (Ayenda) pero no en Loggro">
            {comp.sobran.map(r => (
              <Fila key={r.id} izq={`${r.guest_name} · ${r.room_name || r.room_id} · ${fecha(r.check_in)} → ${fecha(r.check_out)}`} der={(r as any).external_ref || ''}>
                <li>Loggro no la devolvió. Puede estar cancelada allá o fuera de las fechas consultadas.</li>
              </Fila>
            ))}
          </Seccion>}

          {!comp.diferencias.length && !comp.faltan.length && !comp.sobran.length && loggro.length > 0 &&
            <p className="text-green-700 font-bold text-sm"><i className="fa-solid fa-circle-check mr-1"></i>Todo cuadra con Loggro.</p>}
        </div>
      )}

      {/* Disponibilidad y tarifas (API Key) */}
      {estado?.encendido && estado.tiene_api_key && (
        <div className="bg-white border rounded-2xl p-5">
          <h3 className="font-black text-lg mb-3">Disponibilidad y tarifas en Loggro</h3>
          {!estado.hotel_id ? (
            <div className="text-sm">
              <p className="mb-2 text-gray-600">Falta el Hotel ID. Búscalo con la cédula configurada:</p>
              <button onClick={() => accion('hotel', async () => { const r = await llamar('buscar_hotel'); setHoteles(r.hoteles || []); return { mensaje: `${(r.hoteles || []).length} hotel(es) encontrados.` }; })} disabled={!!ocupado || !estado.tiene_documento} className={`${btn} bg-indigo-600 text-white`}>Buscar mi hotel</button>
              {hoteles && <ul className="mt-3 space-y-1">{hoteles.map(h => <li key={h.hotel_id}><b>{h.hotel_id}</b> · {h.name} · {h.status}</li>)}</ul>}
              {hoteles && hoteles.length > 0 && <p className="mt-2 text-gray-500">Pon ese número en Netlify como <code>LOGGRO_HOTEL_ID</code>.</p>}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 items-end mb-4 text-sm">
                <label>Llegada<br /><input type="date" value={disp.ini} onChange={e => setDisp({ ...disp, ini: e.target.value })} className="border rounded-xl px-3 py-2" /></label>
                <label>Salida<br /><input type="date" value={disp.fin} onChange={e => setDisp({ ...disp, fin: e.target.value })} className="border rounded-xl px-3 py-2" /></label>
                <label>Adultos<br /><input type="number" min={1} max={20} value={disp.adultos} onChange={e => setDisp({ ...disp, adultos: Number(e.target.value) })} className="border rounded-xl px-3 py-2 w-20" /></label>
                <button onClick={() => accion('disp', async () => { const r = await llamar('disponibilidad', { start_date: disp.ini, end_date: disp.fin, adults: disp.adultos }); setDisp(d => ({ ...d, data: r.data })); })} disabled={!!ocupado || !disp.ini} className={`${btn} bg-indigo-600 text-white`}>Consultar</button>
              </div>
              {disp.data && (
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-gray-500"><th className="py-1">Tipo de habitación</th><th>Disponibles</th><th>Tarifas ({disp.data.currency || 'COP'})</th></tr></thead>
                  <tbody>{(disp.data.room_types || []).map((t: any) => (
                    <tr key={t.id} className="border-t"><td className="py-2 font-semibold">{t.name}</td><td>{t.availability}</td>
                      <td>{(t.total_rates || []).map((x: any) => `${x.rate_plan}: ${cop(x.value)}`).join(' · ') || '—'}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};

const Linea: React.FC<{ ok: boolean | null; t: string }> = ({ ok, t }) => (
  <p className={ok === true ? 'text-green-700' : ok === false ? 'text-red-600' : 'text-gray-500'}>
    <i className={`fa-solid ${ok === true ? 'fa-circle-check' : ok === false ? 'fa-circle-xmark' : 'fa-circle-minus'} mr-1.5`}></i>{t}
  </p>
);
const Contador: React.FC<{ n: number; t: string; c: 'green' | 'amber' | 'red' | 'gray' }> = ({ n, t, c }) => {
  const cls = { green: 'bg-green-50 text-green-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700', gray: 'bg-gray-100 text-gray-600' }[c];
  return <div className={`rounded-xl p-3 ${cls}`}><p className="text-2xl font-black">{n}</p><p className="text-xs font-semibold">{t}</p></div>;
};
const Seccion: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="mb-4"><p className="font-bold text-sm mb-2">{titulo}</p><div className="space-y-2">{children}</div></div>
);
const Fila: React.FC<{ izq: string; der: string; children: React.ReactNode }> = ({ izq, der, children }) => (
  <div className="border rounded-xl p-3 text-sm">
    <div className="flex justify-between gap-2 font-semibold"><span>{izq}</span><span className="text-gray-400 text-xs">{der}</span></div>
    <ul className="list-disc ml-5 mt-1 text-gray-600">{children}</ul>
  </div>
);

export default LoggroSombra;
