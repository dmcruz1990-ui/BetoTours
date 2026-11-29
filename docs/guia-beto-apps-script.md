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

```javascript
const SUPABASE_URL = 'https://evodmxqehoyjfkiulrwf.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV2b2RteHFlaG95amZraXVscndmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzMjg3ODksImV4cCI6MjA5NTkwNDc4OX0.OOPmj5K_MP4kjjQshsbNZoBf1WNykLtBHugxl56WYrc';
const GMAIL_LABEL = 'Reservas';

function procesarReservas() {
  const label = GmailApp.getUserLabelByName(GMAIL_LABEL);
  if (!label) return;
  label.getThreads(0, 30).forEach(thread => {
    thread.getMessages().forEach(msg => {
      if (!msg.isUnread()) return;
      const data = parseEmailAyenda(msg);
      if (data) enviarASupabase(completarDatos(data));
      msg.markRead();
    });
  });
}

function parseEmailAyenda(msg) {
  const body = msg.getPlainBody();
  const subject = msg.getSubject() || '';
  const g = (re) => { const m = body.match(re); return m ? m[1].trim() : ''; };
  const ref = g(/N[uú]mero [UÚ]nico de Reserva:\s*(\d+)/i);
  const checkin  = g(/Checkin:\s*(\d{4}-\d{2}-\d{2})/i);
  const checkout = g(/Checkout:\s*(\d{4}-\d{2}-\d{2})/i);
  if (!ref || !checkin || !checkout) return null;
  const nombre   = g(/Nombre Completo:\s*(.+)/i) || subject.split(':').pop().trim();
  const telefono = g(/Tel[eé]fonos?:\s*([+\d][\d\s-]*)/i);
  const emailRaw = g(/Email:\s*(\S+)/i);
  const email    = /@/.test(emailRaw) ? emailRaw : null;
  const totalStr = g(/Total:\s*\$?\s*([\d.,]+)/i);
  const total    = totalStr ? Number(totalStr.replace(/[^\d]/g, '')) : null;
  const estado   = g(/Estado:\s*([A-Za-zÁÉÍÓÚáéíóú]+)/i).toLowerCase();
  const status   = /cancel/.test(estado + ' ' + subject.toLowerCase()) ? 'cancelled'
                 : /(confirm|ok|aprob)/.test(estado) ? 'confirmed' : 'pending';
  const aptoText = g(/Reserva en\s+(.+?),\s*Medell[ií]n/i);
  const roomId   = (aptoText.match(/\d{3}/) || [])[0]
                 || (/penthouse/i.test(aptoText) ? '601' : /casita/i.test(aptoText) ? 'casita' : /finca/i.test(aptoText) ? 'finca' : '');
  return {
    external_ref: 'ayenda-' + ref, room_id: roomId, room_name: aptoText,
    guest_name: nombre, guest_phone: telefono || null, guest_email: email,
    check_in: checkin, check_out: checkout, guests: 1,
    status: status, source: 'ayenda', note: 'Ref ' + ref,
  };
}

function enviarASupabase(data) {
  UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/reservations?on_conflict=external_ref', {
    method: 'post', contentType: 'application/json',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, Prefer: 'resolution=merge-duplicates,return=minimal' },
    payload: JSON.stringify(data), muteHttpExceptions: true,
  });
}

// ===== PARCHE TELÉFONO (pegar al final del robot) =====
// Números del hotel / de Beto: aparecen en los correos pero NUNCA son del cliente.
const TELEFONOS_HOTEL = ['3006054141', '3332482626', '3043359788'];

function normalizarTel(s) {
  // Ayenda pone el fijo vacío como "0" antes del celular: "0, 314..." / "0 - 314..."
  s = String(s).replace(/^\s*0\s*[-\/,;|]+\s*/, '');
  const tieneMas = /^\s*\(?\+/.test(s);
  let digitos = s.replace(/\D/g, '');
  if (digitos.length === 11 && digitos.startsWith('03')) digitos = digitos.slice(1);
  if (digitos.length < 7 || digitos.length > 15) return null;
  if (TELEFONOS_HOTEL.includes(digitos.slice(-10))) return null;
  return (tieneMas ? '+' : '') + digitos;
}

// Busca el teléfono del cliente en el texto plano y en el HTML del correo.
function telefonoDe(msg) {
  const html = (msg.getBody() || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|td|th|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#43;|&plus;/g, '+');
  const textos = [msg.getPlainBody() || '', html];
  const conEtiqueta = /(?:tel[eé]fonos?|celular(?:es)?|m[oó]vil|whats\s?app|phone|tel\.?|n[uú]mero de contacto|contacto)\s*[:\-]?\s*(\(?\+?\d[\d\s().\-]{5,}\d)/gi;
  const sueltos = /(?:\(?\+\d{1,3}\)?[\s.\-]?)?\b3\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}\b|\(?\+\d{1,3}\)?[\s.\-]?\d[\d\s.\-]{6,13}\d/g;
  for (const re of [conEtiqueta, sueltos]) {
    for (const t of textos) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(t))) { const n = normalizarTel(m[1] || m[0]); if (n) return n; }
    }
  }
  return null;
}

// Completa el teléfono si falta y quita los campos vacíos, para que un segundo
// correo de la misma reserva NO borre el teléfono que ya estaba guardado.
// Se usa así: enviarASupabase(completarDatos(data))  ← no necesita el correo:
// lo busca solo en Gmail por el número de reserva. NUNCA detiene el robot.
function completarDatos(data, msg) {
  if (!data) return data;
  let tel = null;
  try {
    tel = data.guest_phone ? normalizarTel(data.guest_phone) : null;
    if (!tel) {
      if (!msg) {
        const ref = String(data.external_ref || data.note || '').replace(/\D/g, '');
        if (ref.length >= 5) {
          const hilos = GmailApp.search('"' + ref + '"', 0, 1);
          if (hilos.length) msg = hilos[0].getMessages().pop();
        }
      }
      if (msg) tel = telefonoDe(msg);
    }
  } catch (e) {
    Logger.log('completarDatos (no detiene el robot): ' + e);
  }
  data.guest_phone = tel;
  Object.keys(data).forEach(k => { if (data[k] === null || data[k] === undefined || data[k] === '') delete data[k]; });
  return data;
}

// PRUEBA: Ejecutar ▶ probarTelefono y mirar el "Registro de ejecución".
// Muestra, para los últimos correos de la etiqueta, qué teléfono detecta el robot.
function probarTelefono() {
  const label = GmailApp.getUserLabelByName('Reservas');
  if (!label) { Logger.log('No existe la etiqueta "Reservas"'); return; }
  label.getThreads(0, 5).forEach(th => {
    const msg = th.getMessages().pop();
    const lineas = (msg.getPlainBody() || '').split('\n')
      .filter(l => /tel|cel|m[oó]vil|whats|phone|contacto/i.test(l)).slice(0, 5);
    Logger.log('📧 ' + msg.getSubject());
    Logger.log('   Líneas con teléfono: ' + JSON.stringify(lineas));
    Logger.log('   Teléfono detectado: ' + (telefonoDe(msg) || 'NINGUNO'));
  });
}
```

---

## 🔧 Parche: el teléfono del cliente no llega o llega en "0" (para el robot que YA tienes)
Síntoma: en el panel y en el correo de aviso la reserva de Ayenda sale **sin teléfono o con "0"**.
Ayenda escribe `Teléfonos: 0, 3001234567` (fijo vacío + celular) y el robot viejo se quedaba con el `0`.
Causas que corrige: (1) el teléfono venía como `Celular:`, con `(+57)` o solo en el HTML del
correo; (2) cuando llegan dos correos de la misma reserva, el segundo borraba el teléfono.

1. **script.google.com** → abre el proyecto del robot.
2. Baja hasta el **final** del código y pega el bloque de abajo.
3. Usa **Buscar (Ctrl+F)** y busca `enviarASupabase(`. Cada vez que aparezca
   `enviarASupabase(data)` cámbialo por `enviarASupabase(completarDatos(data))`.
   ⚠️ Si antes pusiste `completarDatos(data, msg)`, quita el `, msg`: si en tu robot el correo no
   se llama `msg`, esa línea detiene el robot y **no entra ninguna reserva nueva**.
   `completarDatos` busca el correo solo por el número de reserva y nunca detiene el robot.
4. 💾 Guardar. No hay que tocar el activador.
5. **Comprobar:** arriba, en el selector de función, elige **`probarTelefono`** → **▶ Ejecutar** → abajo
   sale el *Registro de ejecución* con el teléfono que detecta en los últimos correos. Si dice
   `NINGUNO`, toma captura de las "Líneas con teléfono" y envíala.
6. Para recuperar el teléfono de reservas que ya entraron sin él: en Gmail marca esos correos de
   Ayenda como **no leídos**; en la próxima vuelta el robot los vuelve a leer y completa el teléfono
   (no se duplican reservas ni se reenvían correos).

```javascript
// ===== PARCHE TELÉFONO (pegar al final del robot) =====
// Números del hotel / de Beto: aparecen en los correos pero NUNCA son del cliente.
const TELEFONOS_HOTEL = ['3006054141', '3332482626', '3043359788'];

function normalizarTel(s) {
  // Ayenda pone el fijo vacío como "0" antes del celular: "0, 314..." / "0 - 314..."
  s = String(s).replace(/^\s*0\s*[-\/,;|]+\s*/, '');
  const tieneMas = /^\s*\(?\+/.test(s);
  let digitos = s.replace(/\D/g, '');
  if (digitos.length === 11 && digitos.startsWith('03')) digitos = digitos.slice(1);
  if (digitos.length < 7 || digitos.length > 15) return null;
  if (TELEFONOS_HOTEL.includes(digitos.slice(-10))) return null;
  return (tieneMas ? '+' : '') + digitos;
}

// Busca el teléfono del cliente en el texto plano y en el HTML del correo.
function telefonoDe(msg) {
  const html = (msg.getBody() || '')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|td|th|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&#43;|&plus;/g, '+');
  const textos = [msg.getPlainBody() || '', html];
  const conEtiqueta = /(?:tel[eé]fonos?|celular(?:es)?|m[oó]vil|whats\s?app|phone|tel\.?|n[uú]mero de contacto|contacto)\s*[:\-]?\s*(\(?\+?\d[\d\s().\-]{5,}\d)/gi;
  const sueltos = /(?:\(?\+\d{1,3}\)?[\s.\-]?)?\b3\d{2}[\s.\-]?\d{3}[\s.\-]?\d{4}\b|\(?\+\d{1,3}\)?[\s.\-]?\d[\d\s.\-]{6,13}\d/g;
  for (const re of [conEtiqueta, sueltos]) {
    for (const t of textos) {
      re.lastIndex = 0; let m;
      while ((m = re.exec(t))) { const n = normalizarTel(m[1] || m[0]); if (n) return n; }
    }
  }
  return null;
}

// Completa el teléfono si falta y quita los campos vacíos, para que un segundo
// correo de la misma reserva NO borre el teléfono que ya estaba guardado.
// Se usa así: enviarASupabase(completarDatos(data))  ← no necesita el correo:
// lo busca solo en Gmail por el número de reserva. NUNCA detiene el robot.
function completarDatos(data, msg) {
  if (!data) return data;
  let tel = null;
  try {
    tel = data.guest_phone ? normalizarTel(data.guest_phone) : null;
    if (!tel) {
      if (!msg) {
        const ref = String(data.external_ref || data.note || '').replace(/\D/g, '');
        if (ref.length >= 5) {
          const hilos = GmailApp.search('"' + ref + '"', 0, 1);
          if (hilos.length) msg = hilos[0].getMessages().pop();
        }
      }
      if (msg) tel = telefonoDe(msg);
    }
  } catch (e) {
    Logger.log('completarDatos (no detiene el robot): ' + e);
  }
  data.guest_phone = tel;
  Object.keys(data).forEach(k => { if (data[k] === null || data[k] === undefined || data[k] === '') delete data[k]; });
  return data;
}

// PRUEBA: Ejecutar ▶ probarTelefono y mirar el "Registro de ejecución".
// Muestra, para los últimos correos de la etiqueta, qué teléfono detecta el robot.
function probarTelefono() {
  const label = GmailApp.getUserLabelByName('Reservas');
  if (!label) { Logger.log('No existe la etiqueta "Reservas"'); return; }
  label.getThreads(0, 5).forEach(th => {
    const msg = th.getMessages().pop();
    const lineas = (msg.getPlainBody() || '').split('\n')
      .filter(l => /tel|cel|m[oó]vil|whats|phone|contacto/i.test(l)).slice(0, 5);
    Logger.log('📧 ' + msg.getSubject());
    Logger.log('   Líneas con teléfono: ' + JSON.stringify(lineas));
    Logger.log('   Teléfono detectado: ' + (telefonoDe(msg) || 'NINGUNO'));
  });
}
```

---

## Si quieren manejarlo desde OTRO correo (opcional)
Si Beto prefiere que el robot viva en otro Gmail (no en el que recibe las reservas):
1. En el correo que **recibe** las reservas: Gmail → ⚙️ **Configuración → Reenvío y POP/IMAP** → **Añadir dirección de reenvío** → poner el otro correo → confirmar.
2. Luego hacer toda esta guía en ese **otro** correo.
