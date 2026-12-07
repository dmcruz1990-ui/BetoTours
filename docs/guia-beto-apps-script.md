# Guía para Beto — Conectar las reservas de Ayenda al calendario

⏱️ Toma ~10 minutos. Se hace **una sola vez**.

> ⚠️ **MUY IMPORTANTE:** todo esto se hace desde el **correo de Gmail donde te
> llegan las reservas de Ayenda** (los correos de `no-responder@ayenda.co`).
> Tiene que ser ese mismo correo, no otro.

---

## Paso 1 — Crear la "etiqueta" en Gmail
1. Abre **Gmail** (con el correo donde llegan las reservas).
2. Abre un correo de reserva de Ayenda.
3. Arriba a la derecha del correo, toca los **⋮ (tres puntitos)** → **"Filtrar mensajes similares"**.
4. Toca **"Crear filtro"**.
5. Marca la casilla **"Aplicar la etiqueta"** → **"Elegir etiqueta" → "Nueva etiqueta"** → escribe **Reservas** → Crear.
6. Toca **"Crear filtro"**.

✅ Listo: desde ahora todos los correos de Ayenda quedan marcados con la etiqueta "Reservas".

---

## Paso 2 — Crear el robot (Apps Script)
1. Entra a **script.google.com** (con el MISMO correo).
2. Toca **"Nuevo proyecto"**.
3. Borra todo el texto que aparezca y **pega el código** que está más abajo.
4. Toca el **💾 (Guardar)**.

---

## Paso 3 — Darle permiso (solo la primera vez)
1. Arriba, donde dice la función, deja **`procesarReservas`** y toca **▶ Ejecutar**.
2. Google te pide permiso para leer el correo → **"Revisar permisos"** → elige tu cuenta.
3. Si sale un aviso *"Google no verificó esta app"*:
   → toca **"Configuración avanzada"** → **"Ir a (nombre del proyecto) (no seguro)"** → **"Permitir"**.
   *(Es seguro, es tu propio robot.)*

---

## Paso 4 — Dejarlo trabajando solo
1. En el menú de la izquierda, toca el **⏰ (Activadores / Triggers)**.
2. Botón **"+ Añadir activador"** (abajo a la derecha).
3. Configura así:
   - Función: **procesarReservas**
   - Fuente del evento: **Según tiempo**
   - Tipo: **Temporizador por minutos** → **Cada 5 minutos**
4. **Guardar**.

✅ ¡Listo! Cada reserva nueva de Ayenda entrará sola al calendario, en su apartamento, en menos de 5 minutos.

---

## Probar
- Espera (o haz) una reserva nueva en Ayenda.
- Deja el correo **sin abrir**.
- En 5 minutos, abre el calendario de BetoTours → debe aparecer sola. 🎉

---

## El código para pegar (Paso 2)

> Es el robot **completo v2** (también está en `docs/robot-reservas-ayenda.gs.js`).
> Si ya tenías un robot: **borra todo** y pega este.
>
> **Después de pegar (en este orden):**
> 1. En la línea `SUPABASE_KEY` pega la clave **SECRETA**: Supabase → Project Settings → API Keys →
>    *Secret keys* (empieza por `sb_secret_`) o, en *Legacy API keys*, la `service_role`.
>    ⚠️ **No** la `sb_publishable_` (esa es pública: Supabase rechaza las reservas con error 401/42501).
> 2. 💾 Guardar.
> 3. Ejecuta **`instalarActivador`** una vez (borra activadores viejos y deja el de cada 5 min).
>    *(Esto reemplaza el Paso 4 de esta guía.)*
> 4. Ejecuta **`diagnosticoRobot`**: todo debe salir ✅.
> 5. Ejecuta **`procesarReservas`**: pasa al calendario las reservas de los últimos 21 días que falten.
>
> Si alguna vez corrió con una clave equivocada: corrige la clave, ejecuta **`reiniciarMemoria`** y luego
> **`procesarReservas`** (vuelve a revisar todo sin duplicar).
>
> v2 ya **no depende de que el correo esté sin leer**: aunque abras los correos de Ayenda en el
> celular, el robot los pasa igual. Si estuvo caído, recupera solo lo que faltó, **une** las reservas
> que hayas metido a mano (mismo apto, fechas y primer nombre) en vez de duplicarlas, y no le
> reenvía correos atrasados a clientes de reservas viejas.

```javascript
/******************************************************************
 * ROBOT DE RESERVAS AYENDA → BETOTOURS (Google Apps Script)  · v2
 * Lee los correos de Ayenda y los pasa al calendario de BetoTours.
 *
 * Lo ÚNICO que hay que cambiar: la línea SUPABASE_KEY (abajo).
 *
 * Funciones (elegirlas arriba en el selector y darle ▶ Ejecutar):
 *   instalarActivador → UNA VEZ: deja el robot corriendo solo cada 5 min
 *   diagnosticoRobot  → revisa todo y dice qué falla (no guarda nada)
 *   procesarReservas  → pasa las reservas al calendario (la usa el activador)
 *   probarRobot       → muestra qué leería de los últimos correos, sin guardar
 *   reiniciarMemoria  → si corrió con una clave mala: hace que revise todo otra vez
 *   verTelefonos      → muestra cómo viene el teléfono en los últimos correos
 *
 * v2: ya NO depende de que el correo esté "sin leer". Revisa los correos de
 * Ayenda de las últimas 3 semanas (con la etiqueta o sin ella) y recuerda
 * cuáles ya pasó. Si el robot estuvo caído, recupera lo que faltó solo.
 ******************************************************************/

// 👉 Pega aquí la clave "service_role" (o "secret") de Supabase
//    (Supabase → Project Settings → API Keys → service_role / secret → copiar)
const SUPABASE_KEY = 'PEGA_AQUI_TU_SERVICE_KEY';

const SUPABASE_URL = 'https://evodmxqehoyjfkiulrwf.supabase.co';
const GMAIL_LABEL = 'Reservas';
const DIAS_ATRAS = 21;   // revisa los correos de Ayenda de los últimos 21 días
const BUSQUEDA = '(label:' + GMAIL_LABEL + ' OR from:ayenda.co) newer_than:' + DIAS_ATRAS + 'd';
// Teléfonos y correos del hotel: aparecen en los correos pero NO son del cliente
const TELEFONOS_HOTEL = ['3006054141', '3332482626', '3043359788'];
const CORREOS_HOTEL = /ayenda|no-?reply|no-responder|booking\.edilberto|betotours|apartasuites/i;

// ================= 1. PROCESO AUTOMÁTICO =================
function procesarReservas() {
  if (claveFaltante()) return;
  const hechos = cargarProcesados();
  // Todos los correos de Ayenda recientes, del más viejo al más nuevo
  // (así una cancelación siempre se aplica DESPUÉS de su reserva)
  const correos = [];
  GmailApp.search(BUSQUEDA, 0, 100).forEach(function (th) {
    th.getMessages().forEach(function (msg) { if (!hechos[msg.getId()]) correos.push(msg); });
  });
  correos.sort(function (a, b) { return a.getDate() - b.getDate(); });

  let n = 0;
  correos.forEach(function (msg) {
    try {
      const r = leerCorreo(msg);
      if (!r) { hechos[msg.getId()] = Date.now(); return; }   // no es un correo de reserva
      // Correo de hace más de 3 horas = reserva recuperada: entra al calendario SIN reenviar correos
      if (Date.now() - msg.getDate().getTime() > 3 * 3600 * 1000) r.datos.note = (r.datos.note || '') + ' · recuperada';
      const ok = r.cancelada ? cancelarReserva(r.ref) : guardarReserva(r.datos, msg.getSubject());
      if (ok) {
        hechos[msg.getId()] = Date.now(); n++;
        Logger.log((r.cancelada ? '🚫 Cancelada ' : '✅ ') + r.ref + ' · ' + (r.datos.guest_name || '') +
          ' · apto ' + (r.datos.room_id || '?') + ' · tel ' + (r.datos.guest_phone || '—') + ' · $' + (r.datos.total || '—'));
      }
      // si falló, NO se marca: se reintenta en la próxima vuelta
    } catch (e) {
      Logger.log('⚠️ Error con el correo "' + msg.getSubject() + '": ' + e);
    }
  });
  guardarProcesados(hechos);
  Logger.log('Listo: ' + n + ' reserva(s) pasadas al calendario. Revisados: ' + correos.length + ' correo(s) nuevos.');
}

// Recuerda qué correos ya pasó (sin depender de "leído / no leído")
function cargarProcesados() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('procesados') || '{}'); }
  catch (e) { return {}; }
}
function guardarProcesados(h) {
  const limite = Date.now() - (DIAS_ATRAS + 7) * 86400000;     // olvida lo muy viejo
  const ids = Object.keys(h).filter(function (k) { return h[k] > limite; })
    .sort(function (a, b) { return h[b] - h[a]; }).slice(0, 300);
  const out = {}; ids.forEach(function (k) { out[k] = h[k]; });
  PropertiesService.getScriptProperties().setProperty('procesados', JSON.stringify(out));
}
function claveFaltante() {
  if (SUPABASE_KEY.indexOf('PEGA_AQUI') >= 0 || SUPABASE_KEY.length < 20) {
    Logger.log('❌ Falta pegar la clave de Supabase en la línea SUPABASE_KEY.');
    return true;
  }
  if (claveEsPublica()) {
    Logger.log('❌ Pegaste la clave PÚBLICA (publishable/anon). El robot necesita la clave SECRETA: ' +
      'Supabase → Project Settings → API Keys → "Secret keys" (empieza por sb_secret_) o, en "Legacy API keys", la service_role.');
    return true;
  }
  return false;
}
function claveEsPublica() {
  if (SUPABASE_KEY.indexOf('sb_publishable_') === 0) return true;
  try {   // clave antigua tipo JWT: mirar el rol
    const p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(SUPABASE_KEY.split('.')[1])).getDataAsString());
    return p.role === 'anon';
  } catch (e) { return false; }
}

// Borra la memoria de "correos ya pasados" para que el robot los vuelva a revisar todos
// (úsalo si el robot corrió con una clave mala). No duplica reservas.
function reiniciarMemoria() {
  PropertiesService.getScriptProperties().deleteProperty('procesados');
  Logger.log('✅ Memoria borrada. Ahora ejecuta procesarReservas.');
}

// ================= 2. INSTALAR EL ACTIVADOR (una vez) =================
// Borra los activadores viejos (también los que apuntan a funciones que ya no existen)
// y deja uno nuevo: procesarReservas cada 5 minutos.
function instalarActivador() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('procesarReservas').timeBased().everyMinutes(5).create();
  Logger.log('✅ Activador instalado: procesarReservas cada 5 minutos.');
}

// ================= 3. DIAGNÓSTICO (no guarda nada) =================
function diagnosticoRobot() {
  Logger.log('— DIAGNÓSTICO DEL ROBOT —');
  // 1. Clave
  if (claveFaltante()) return;
  const prueba = api('get', 'reservations?select=id&limit=1');
  Logger.log(prueba === null ? '❌ 1. La clave de Supabase NO funciona (mira el error de arriba). Cópiala de nuevo.' : '✅ 1. Clave de Supabase OK');
  // 2. Activador
  const acts = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  if (acts.indexOf('procesarReservas') < 0) Logger.log('❌ 2. No hay activador de procesarReservas → ejecuta instalarActivador. Activadores actuales: ' + (acts.join(', ') || 'ninguno'));
  else if (acts.some(function (a) { return a !== 'procesarReservas'; })) Logger.log('⚠️ 2. Hay activadores viejos (' + acts.join(', ') + ') → ejecuta instalarActivador para limpiarlos');
  else Logger.log('✅ 2. Activador OK (procesarReservas)');
  // 3. Correos
  const hilos = GmailApp.search(BUSQUEDA, 0, 100);
  let total = 0, reservas = 0, pendientes = 0; const hechos = cargarProcesados();
  hilos.forEach(function (th) { th.getMessages().forEach(function (m) {
    total++; const r = leerCorreo(m); if (r) { reservas++; if (!hechos[m.getId()]) pendientes++; }
  }); });
  Logger.log((reservas ? '✅' : '⚠️') + ' 3. Correos de Ayenda (últimos ' + DIAS_ATRAS + ' días): ' + total + ' · reservas reconocidas: ' + reservas + ' · por pasar al calendario: ' + pendientes);
  if (total && !reservas) Logger.log('   ⚠️ Hay correos pero no reconozco reservas: ejecuta probarRobot y manda captura.');
  if (!total) Logger.log('   ⚠️ No encontré correos de Ayenda. ¿Los correos llegan a ESTE Gmail?');
  Logger.log('— Si todo está ✅, ejecuta procesarReservas para pasar lo pendiente —');
}

// ================= 4. PRUEBA (no guarda nada) =================
function probarRobot() {
  GmailApp.search(BUSQUEDA, 0, 5).forEach(function (thread) {
    const msg = thread.getMessages().pop();
    const r = leerCorreo(msg);
    Logger.log('📧 ' + msg.getSubject());
    Logger.log(r ? '   ' + (r.cancelada ? 'CANCELACIÓN ' : '') + JSON.stringify(r.datos) : '   (no es un correo de reserva)');
  });
}

// Muestra las líneas de los últimos correos que tienen pinta de teléfono
// (para ajustar el robot si Ayenda cambia el formato). No guarda nada.
function verTelefonos() {
  GmailApp.search(BUSQUEDA, 0, 3).forEach(function (th) {
    const m = th.getMessages().pop();
    const t = (m.getPlainBody() || '') + '\n' + htmlATexto(m.getBody());
    Logger.log('📧 ' + m.getSubject() + '  →  detectado: ' + (telefonoDe(t) || 'NINGUNO'));
    t.split('\n').filter(function (l) { return /tel|cel|m[oó]vil|whats|phone|contacto|\d[\d\s-]{6,}/i.test(l); })
      .slice(0, 12).forEach(function (l) { Logger.log('     ' + l.trim().slice(0, 150)); });
  });
}

// ================= 5. LEER EL CORREO =================
function htmlATexto(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&#43;|&plus;/g, '+').replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n');
}

function leerCorreo(msg) {
  const asunto = msg.getSubject() || '';
  const texto = (msg.getPlainBody() || '') + '\n' + htmlATexto(msg.getBody());
  const g = function (re) { const m = texto.match(re); return m ? m[1].trim() : ''; };

  // Número de reserva
  const ref = g(/N[uú]mero\s+(?:[uú]nico\s+)?de\s+(?:tu\s+|la\s+)?reserva\s*:?\s*#?\s*(\d{5,})/i)
           || g(/Reserva\s*(?:N[°o.º]|#)\s*:?\s*(\d{5,})/i)
           || ((asunto.match(/(\d{6,})/) || [])[1] || '');
  if (!ref) return null;

  // Cancelación
  if (/cancel/i.test(asunto)) return { ref: ref, cancelada: true, datos: { external_ref: 'ayenda-' + ref } };

  // Fechas
  const ci = fechaTras(texto, ['check\\s*-?\\s*in', 'fecha de ingreso', 'ingreso', 'llegada', 'entrada']);
  const co = fechaTras(texto, ['check\\s*-?\\s*out', 'fecha de salida', 'salida']);
  let checkIn = ci, checkOut = co;
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    const todas = todasLasFechas(texto);
    checkIn = checkIn || todas[0];
    checkOut = (checkOut && checkOut > checkIn) ? checkOut : todas.filter(function (d) { return d > checkIn; })[0];
  }
  if (!checkIn || !checkOut) return null;

  // Apartamento
  const aptoTexto = g(/Reserva en\s+(.+?),\s*Medell[ií]n/i) || g(/Hotel\s*:\s*([^\n]+)/i)
                 || g(/Alojamiento\s*:\s*([^\n]+)/i) || g(/Habitaci[oó]n\s*:\s*([^\n]+)/i)
                 || g(/(TORRE DE PRADO\s*-?\s*\d{3}\s*B?)/i);
  const roomId = aptoDe(aptoTexto) || aptoDe(g(/(TORRE DE PRADO\s*-?\s*\d{3}\s*B?)/i));

  // Cliente
  let nombre = g(/Nombre\s+Completo\s*:\s*([^\n]+)/i) || g(/Nombre(?:\s+del\s+hu[eé]sped)?\s*:\s*([^\n]+)/i)
            || g(/Hu[eé]sped(?:\s+principal)?\s*:\s*([^\n]+)/i) || g(/Hola,?\s+([A-Za-zÁÉÍÓÚáéíóúÑñ ]{3,40})[,!\n]/i);
  if (!nombre && asunto.indexOf(':') >= 0) nombre = asunto.split(':').pop().trim();
  nombre = nombre.replace(/\s{2,}.*$/, '').replace(/[,;|].*$/, '').trim().slice(0, 80);

  const correos = (texto.match(/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi) || []).filter(function (e) { return !CORREOS_HOTEL.test(e); });
  const adultos = Number(g(/(\d+)\s*Adultos?/i)) || 0;
  const ninos = Number(g(/(\d+)\s*Ni[ñn]os?/i)) || 0;
  const huespedes = (adultos + ninos) || Number(g(/Hu[eé]spedes\s*:\s*(\d+)/i)) || 1;
  const total = montoDe(g(/Total(?:\s+a\s+pagar)?\s*:\s*([\$0-9.,\s]+?)\s*(?:COP|Pago|Estado|\n|$)/i))
             || montoDe(g(/Valor\s+total\s*:\s*([A-Z\$0-9.,\s]+?)\s*(?:Si\b|\n|$)/i))
             || montoDe(g(/Total\s*:\s*(\$?\s*[\d.,]+)/i));

  return {
    ref: ref, cancelada: false,
    datos: limpiar({
      external_ref: 'ayenda-' + ref,
      room_id: roomId,
      room_name: aptoTexto ? aptoTexto.slice(0, 120) : null,
      guest_name: nombre || null,
      guest_phone: telefonoDe(texto),
      guest_email: correos[0] || null,
      check_in: checkIn,
      check_out: checkOut,
      guests: huespedes,
      total: total,
      status: 'confirmed',
      source: 'ayenda',
      note: 'Ref ' + ref,
    }),
  };
}

// Apartamento a partir del texto ("…TORRE DE PRADO 303", "201 B", "Penthouse"…)
function aptoDe(t) {
  t = String(t || '');
  if (/201\s*-?\s*b\b/i.test(t)) return '201b';
  if (/pent\s*house/i.test(t)) return '601';
  if (/casita/i.test(t)) return 'casita';
  if (/finca/i.test(t)) return 'finca';
  const m = t.match(/\b(\d{3})\b/);
  return m ? m[1] : '';
}

// ================= 6. FECHAS =================
const MESES = { ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dic: '12',
                jan: '01', apr: '04', aug: '08', dec: '12' };
const RE_FECHA = /(\d{4})-(\d{2})-(\d{2})|(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})|(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóú]{3,})\.?,?\s*(?:de\s+)?(\d{4})/;

function aISO(m) {
  if (m[1]) return m[1] + '-' + m[2] + '-' + m[3];
  if (m[4]) return m[6] + '-' + ('0' + m[5]).slice(-2) + '-' + ('0' + m[4]).slice(-2);
  const mes = MESES[m[8].slice(0, 3).toLowerCase()];
  return mes ? m[9] + '-' + mes + '-' + ('0' + m[7]).slice(-2) : '';
}
function fechaTras(texto, etiquetas) {
  for (let i = 0; i < etiquetas.length; i++) {
    const re = new RegExp(etiquetas[i] + '\\s*:?\\s*', 'ig'); let m;
    while ((m = re.exec(texto))) {
      const trozo = texto.slice(re.lastIndex, re.lastIndex + 60);
      const f = trozo.match(RE_FECHA);
      if (f && f.index < 25) { const iso = aISO(f); if (iso) return iso; }
    }
  }
  return '';
}
function todasLasFechas(texto) {
  const re = new RegExp(RE_FECHA.source, 'g'); const out = []; let m;
  while ((m = re.exec(texto))) { const iso = aISO(m); if (iso && out.indexOf(iso) < 0) out.push(iso); }
  return out.sort();
}

// ================= 7. VALOR Y TELÉFONO =================
function montoDe(s) {
  if (!s) return null;
  const d = String(s).replace(/[^\d.,]/g, '');
  const m = d.match(/^(.*)[.,](\d{2})$/);
  const x = Number((m ? m[1] : d).replace(/[.,]/g, ''));
  return x || null;
}
function normalizarTel(s) {
  // Ayenda pone el fijo vacío como "0" antes del celular: "0, 314…" / "0 - 314…"
  s = String(s).replace(/^\s*0\s*[-\/,;|]+\s*/, '');
  const tieneMas = /^\s*\(?\+/.test(s);
  let dig = s.replace(/\D/g, '');
  if (dig.length === 11 && dig.indexOf('03') === 0) dig = dig.slice(1);
  if (dig.length < 7 || dig.length > 15) return null;
  if (TELEFONOS_HOTEL.indexOf(dig.slice(-10)) >= 0) return null;
  return (tieneMas ? '+' : '') + dig;
}
function telefonoDe(texto) {
  const conEtiqueta = /(?:tel[eé]fonos?|celular(?:es)?|m[oó]vil|whats\s?app|phone|tel\.?|n[uú]mero de contacto|contacto)\s*[:\-]?\s*(\(?\+?\d[\d\s().,\/\-]{5,}\d)/gi;
  const sueltos = /(?:\(?\+\d{1,3}\)?[\s.\-]?)?\b3\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}\b|\(?\+\d{1,3}\)?[\s.\-]?\d[\d\s.\-]{6,13}\d/g;
  const res = [conEtiqueta, sueltos];
  for (let i = 0; i < res.length; i++) {
    const re = res[i]; re.lastIndex = 0; let m;
    while ((m = re.exec(texto))) {
      const partes = String(m[1] || m[0]).split(/[,\/]/);
      for (let j = 0; j < partes.length; j++) { const n = normalizarTel(partes[j]); if (n) return n; }
    }
  }
  return null;
}

// ================= 8. GUARDAR EN BETOTOURS =================
// Quita campos vacíos: así un segundo correo nunca borra datos ya guardados.
function limpiar(d) {
  Object.keys(d).forEach(function (k) { if (d[k] === null || d[k] === undefined || d[k] === '') delete d[k]; });
  return d;
}
function api(metodo, ruta, cuerpo) {
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + ruta, {
    method: metodo, contentType: 'application/json', muteHttpExceptions: true,
    headers: SUPABASE_KEY.indexOf('sb_') === 0
      ? { apikey: SUPABASE_KEY, Prefer: 'return=representation' }
      : { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, Prefer: 'return=representation' },
    payload: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const code = r.getResponseCode();
  if (code >= 300) Logger.log('❌ Supabase ' + metodo + ' ' + code + ': ' + r.getContentText().slice(0, 300));
  return code < 300 ? JSON.parse(r.getContentText() || '[]') : null;
}
function primerNombre(n) {
  return String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().split(/\s+/)[0] || '';
}
function vacio(k, v) {
  if (v === null || v === undefined || v === '') return true;
  if (k === 'guest_phone') return String(v).replace(/\D/g, '').length < 7;   // un "0" cuenta como vacío
  if (k === 'room_id') return v === 'sin-apto';
  return false;
}
function guardarReserva(d, asunto) {
  const ref = encodeURIComponent(d.external_ref);
  const existe = api('get', 'reservations?select=*&external_ref=eq.' + ref);
  if (existe === null) return false;
  if (existe.length) {
    // Ya existe: solo completa lo que falta (no pisa lo que Beto corrigió a mano).
    // Si el correo es de MODIFICACIÓN de Ayenda, sí actualiza todo.
    const actual = existe[0], completo = /modific|cambio de fecha/i.test(asunto || ''), cambios = {};
    Object.keys(d).forEach(function (k) {
      if (k === 'status' || k === 'note') return;
      if (completo || vacio(k, actual[k])) cambios[k] = d[k];
    });
    if (!Object.keys(cambios).length) return true;
    const hecho = api('patch', 'reservations?external_ref=eq.' + ref, cambios);
    return hecho !== null && hecho.length > 0;    // [] = no se guardó (permisos): se reintenta
  }
  // ¿Beto ya la metió a mano? (mismo apto, fechas que se cruzan y mismo primer nombre) → unirlas, no duplicar
  if (d.room_id && d.guest_name) {
    const manuales = api('get', 'reservations?select=id,guest_name&room_id=eq.' + encodeURIComponent(d.room_id) +
      '&status=neq.cancelled&external_ref=is.null&check_in=lt.' + d.check_out + '&check_out=gt.' + d.check_in);
    if (manuales === null) return false;
    const mismas = manuales.filter(function (m) { return primerNombre(m.guest_name) === primerNombre(d.guest_name); });
    if (mismas.length === 1) {
      Logger.log('🔗 Unida con la reserva que ya estaba a mano: ' + mismas[0].guest_name);
      const unida = api('patch', 'reservations?id=eq.' + mismas[0].id, d);
      return unida !== null && unida.length > 0;
    }
  }
  if (!d.room_id) { d.room_id = 'sin-apto'; d.note = (d.note || '') + ' · ⚠️ apartamento no detectado'; }
  if (!d.guest_name) d.guest_name = 'Huésped Ayenda ' + d.external_ref.replace('ayenda-', '');
  return api('post', 'reservations', d) !== null;
}
function cancelarReserva(ref) {
  return api('patch', 'reservations?external_ref=eq.' + encodeURIComponent('ayenda-' + ref), { status: 'cancelled' }) !== null;
}
```

---

## Si quieren manejarlo desde OTRO correo (opcional)
Si Beto prefiere que el robot viva en otro Gmail (no en el que recibe las reservas):
1. En el correo que **recibe** las reservas: Gmail → ⚙️ **Configuración → Reenvío y POP/IMAP** → **Añadir dirección de reenvío** → poner el otro correo → confirmar.
2. Luego hacer toda esta guía en ese **otro** correo.
