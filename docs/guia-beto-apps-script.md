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

> Es el robot **completo** (también está en `docs/robot-reservas-ayenda.gs.js`).
> Si ya tenías un robot: **borra todo** y pega este. Lee los dos formatos de correo de Ayenda,
> cancelaciones, valor, apartamento y el **teléfono del cliente** (aunque Ayenda ponga `0, 314…`).
> Nunca se detiene por un error y no duplica reservas.
>
> 👉 Lo único que cambias es la línea `SUPABASE_KEY`: pega la clave **service_role**
> (Supabase → Project Settings → API → `service_role` → Reveal → copiar).
>
> Para comprobar sin guardar nada: elige la función **`probarRobot`** → ▶ Ejecutar → mira el
> *Registro de ejecución*.

```javascript
/******************************************************************
 * ROBOT DE RESERVAS AYENDA → BETOTOURS (Google Apps Script)
 * Lee los correos de Ayenda con la etiqueta "Reservas" y los pasa
 * al calendario de BetoTours (Supabase).
 *
 * Lo ÚNICO que hay que cambiar: la línea SUPABASE_KEY (abajo).
 * Funciones:
 *   procesarReservas → la que corre sola cada 5 minutos (activador)
 *   probarRobot      → PRUEBA: muestra qué leería, SIN guardar nada
 ******************************************************************/

// 👉 Pega aquí la clave "service_role" de Supabase
//    (Supabase → Project Settings → API → service_role → Reveal → copiar)
const SUPABASE_KEY = 'PEGA_AQUI_TU_SERVICE_KEY';

const SUPABASE_URL = 'https://evodmxqehoyjfkiulrwf.supabase.co';
const GMAIL_LABEL = 'Reservas';
// Teléfonos y correos del hotel: aparecen en los correos pero NO son del cliente
const TELEFONOS_HOTEL = ['3006054141', '3332482626', '3043359788'];
const CORREOS_HOTEL = /ayenda|no-?reply|no-responder|booking\.edilberto|betotours|apartasuites/i;

// ================= 1. PROCESO AUTOMÁTICO =================
function procesarReservas() {
  if (SUPABASE_KEY.indexOf('PEGA_AQUI') >= 0) {
    Logger.log('❌ Falta pegar la clave service_role en la línea SUPABASE_KEY.');
    return;
  }
  const label = GmailApp.getUserLabelByName(GMAIL_LABEL);
  if (!label) { Logger.log('❌ No existe la etiqueta "' + GMAIL_LABEL + '" en Gmail.'); return; }
  let n = 0;
  label.getThreads(0, 50).forEach(function (thread) {
    thread.getMessages().forEach(function (msg) {
      if (!msg.isUnread()) return;
      try {
        const r = leerCorreo(msg);
        if (!r) { msg.markRead(); return; }          // no es un correo de reserva
        const ok = r.cancelada ? cancelarReserva(r.ref) : guardarReserva(r.datos);
        if (ok) {
          msg.markRead(); n++;
          Logger.log((r.cancelada ? '🚫 Cancelada ' : '✅ ') + r.ref + ' · ' + (r.datos.guest_name || '') +
            ' · apto ' + (r.datos.room_id || '?') + ' · tel ' + (r.datos.guest_phone || '—') +
            ' · $' + (r.datos.total || '—'));
        }
        // si falló, queda sin leer y se reintenta en la próxima vuelta
      } catch (e) {
        Logger.log('⚠️ Error con el correo "' + msg.getSubject() + '": ' + e);
      }
    });
  });
  Logger.log('Listo: ' + n + ' correo(s) procesados.');
}

// ================= 2. PRUEBA (no guarda nada) =================
function probarRobot() {
  const label = GmailApp.getUserLabelByName(GMAIL_LABEL);
  if (!label) { Logger.log('❌ No existe la etiqueta "' + GMAIL_LABEL + '".'); return; }
  label.getThreads(0, 5).forEach(function (thread) {
    const msg = thread.getMessages().pop();
    const r = leerCorreo(msg);
    Logger.log('📧 ' + msg.getSubject());
    Logger.log(r ? '   ' + (r.cancelada ? 'CANCELACIÓN ' : '') + JSON.stringify(r.datos) : '   (no es un correo de reserva)');
  });
}

// ================= 3. LEER EL CORREO =================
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

// ================= 4. FECHAS =================
const MESES = { ene: '01', feb: '02', mar: '03', abr: '04', may: '05', jun: '06', jul: '07', ago: '08', sep: '09', set: '09', oct: '10', nov: '11', dic: '12',
                jan: '01', apr: '04', aug: '08', dec: '12' };
const RE_FECHA = /(\d{4})-(\d{2})-(\d{2})|(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})|(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóú]{3,})\.?,?\s*(?:de\s+)?(\d{4})/;

function aISO(m) {
  if (m[1]) return m[1] + '-' + m[2] + '-' + m[3];
  if (m[4]) return m[6] + '-' + ('0' + m[5]).slice(-2) + '-' + ('0' + m[4]).slice(-2);
  const mes = MESES[m[8].slice(0, 3).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')];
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

// ================= 5. VALOR Y TELÉFONO =================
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

// ================= 6. GUARDAR EN BETOTOURS =================
// Quita campos vacíos: así un segundo correo nunca borra datos ya guardados.
function limpiar(d) {
  Object.keys(d).forEach(function (k) { if (d[k] === null || d[k] === undefined || d[k] === '') delete d[k]; });
  return d;
}
function api(metodo, ruta, cuerpo) {
  const r = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + ruta, {
    method: metodo, contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, Prefer: 'return=representation' },
    payload: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const code = r.getResponseCode();
  if (code >= 300) Logger.log('❌ Supabase ' + metodo + ' ' + code + ': ' + r.getContentText().slice(0, 300));
  return code < 300 ? JSON.parse(r.getContentText() || '[]') : null;
}
function guardarReserva(d) {
  const ref = encodeURIComponent(d.external_ref);
  const existe = api('get', 'reservations?select=id&external_ref=eq.' + ref);
  if (existe === null) return false;
  if (existe.length) {                                   // ya existe → actualizar solo lo que vino
    const cambios = JSON.parse(JSON.stringify(d)); delete cambios.status;
    return api('patch', 'reservations?external_ref=eq.' + ref, cambios) !== null;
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
