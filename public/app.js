const socket = io();
const $ = (s) => document.querySelector(s);
const EMOJIS = '😀 😂 🤣 😊 😍 😘 😜 😎 🤩 🥳 😏 🙄 😴 😢 😭 😡 🤔 🤗 🤫 😇 👋 👍 👎 👏 🙌 🙏 💪 🤘 ❤️ 💔 💕 🔥 ✨ 🌹 🎶 🎉 🎂 🍻 🌮 🌯 🌶️ ☕ 🍕 ⚽ 🌵 🌊 🌙 ☀️'.split(' ');
const COLORES = ['#ffd93b', '#ff4fd8', '#22e6ff', '#4dff88', '#ff5c6c', '#ffa53b', '#b98cff', '#ffffff'];
const AVATARES = ['😎', '👩', '👨', '🤖', '⚽', '🎵', '🌮', '🌵', '🎮', '🦊', '🌹', '🛒'];
let avatar = AVATARES[0];

let yo = null, datos = null, color = COLORES[1], usuarios = [], salaActual = 0, salas = [];
const ventanas = new Map();     // id -> ventana de privado
const ignorados = new Set();    // nicks ignorados

// Crea elementos usando solo texto (nunca HTML del usuario)
function el(tag, props = {}, ...hijos) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...hijos);
  return e;
}
const hora = (t) => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });

function aviso(texto) {
  const a = $('#aviso');
  a.textContent = texto;
  a.hidden = false;
  clearTimeout(a.t);
  a.t = setTimeout(() => (a.hidden = true), 3500);
}

function llenarEmojis(caja, input) {
  caja.append(...EMOJIS.map((x) => el('button', {
    type: 'button', textContent: x,
    onclick: () => { input.value += x; input.focus(); },
  })));
}

/* ---------- Entrada ---------- */
$('#avatares').append(...AVATARES.map((a) => {
  const b = el('button', { type: 'button', textContent: a, className: a === avatar ? 'activo' : '' });
  b.onclick = () => {
    avatar = a;
    document.querySelectorAll('#avatares button').forEach((x) => x.classList.toggle('activo', x === b));
  };
  return b;
}));

$('#colores').append(...COLORES.map((c) => {
  const b = el('button', { type: 'button', title: 'Color ' + c, className: c === color ? 'activo' : '' });
  b.style.setProperty('--c', c);
  b.onclick = () => {
    color = c;
    document.querySelectorAll('#colores button').forEach((x) => x.classList.toggle('activo', x === b));
  };
  return b;
}));

function registrar() {
  socket.emit('registrar', datos, (r) => {
    if (r.error) {
      $('#error').textContent = r.error;
      $('#entrada').hidden = false;
      $('#chat').hidden = true;
      datos = null;
      return;
    }
    yo = r.yo;
    sesionIniciada(r.token);
    $('#btn-vip').hidden = $('#x60').hidden = !yo.admin;
    $('#entrada').hidden = true;
    $('#chat').hidden = false;
  });
}

$('#form-entrada').onsubmit = (e) => {
  e.preventDefault();
  $('#error').textContent = '';
  datos = { nick: $('#nick').value, edad: $('#edad').value, sexo: $('#sexo').value, color, avatar,
    clave: $('#acceso-vip').open ? $('#clave').value : '', degradado: $('#degradado').value, ...datosDeCuenta() };
  registrar();
};

/* ---------- Sala ---------- */
socket.on('salas', (s) => {
  salas = s;
  $('#en-linea').textContent = $('#conectados').textContent = s.reduce((a, x) => a + x.total, 0);
  pintarSalas();
});

function pintarSalas() {
  $('#salas').replaceChildren(...salas.map((s) => el('button', {
    className: s.n === salaActual ? 'activa' : '',
    textContent: `${s.nombre} (${s.total}/${s.cupo})`,
    onclick: () => socket.emit('cambiar-sala', s.n),
  })));
}

socket.on('en-sala', ({ n, nombre, historial }) => {
  salaActual = n;
  $('#titulo-sala').textContent = nombre;
  $('#mensajes').replaceChildren();
  historial.forEach(pintarMensaje);
  pintarSalas();
});

const urls = new WeakMap();

function contenido(m) {
  if (m.tipo === 'sticker') return el('div', { className: 'calcomania', textContent: m.texto });
  const url = URL.createObjectURL(new Blob([m.datos], { type: m.mime }));
  const clase = m.mime.split('/')[0];
  let nodo;
  if (clase === 'audio') nodo = el('audio', { controls: true, src: url });
  else if (clase === 'application') nodo = el('a', { href: url, download: 'documento.pdf', textContent: '📎 Descargar PDF' });
  else nodo = el(clase === 'video' ? 'video' : 'img', { src: url, controls: true, alt: 'Imagen compartida' });
  const caja = el('div', { className: 'media' }, nodo);
  urls.set(caja, url);
  // Fotos y videos ajenos llegan tapados: cada quien decide si los ve
  if ((clase === 'image' || clase === 'video') && m.de.id !== yo?.id) {
    caja.classList.add('tapado');
    const ver = el('button', { type: 'button', textContent: '👁️ Toca para ver' });
    ver.onclick = () => { caja.classList.remove('tapado'); ver.remove(); };
    caja.append(ver);
  }
  return caja;
}

function pintarMensaje(m) {
  if (m.de && ignorados.has(m.de.nick)) return;
  const caja = $('#mensajes');
  const abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 120;
  const linea = el('div', { className: `msg ${m.tipo}` });
  if (m.tipo === 'sistema') {
    linea.append(el('time', { textContent: hora(m.hora) }), ' ' + m.texto);
  } else {
    const nick = el('button', { type: 'button', className: 'nick' });
    pintarNick(nick, m.de, m.de.admin ? ' 👑' : '');
    nick.oncontextmenu = (e) => menuAdmin(e, m.de);
    nick.onclick = () => { if (m.de.id !== yo?.id) abrirPrivado(m.de); };
    const cuerpo = m.tipo === 'chat' ? el('div', { textContent: m.texto }) : contenido(m);
    linea.append(avatarDe(m.de),
      el('div', { className: 'globo' }, el('div', {}, nick, el('time', { textContent: hora(m.hora) })), cuerpo));
    if (yo && m.de.id !== yo.id && m.tipo === 'chat' && m.texto.toLowerCase().includes(yo.nick.toLowerCase())) {
      linea.classList.add('mencion');
      alertar(`${m.de.nick} te mencionó`, m.texto);
    }
  }
  caja.append(linea);
  while (caja.children.length > 150) {
    const media = caja.firstChild.querySelector('.media');
    if (media) URL.revokeObjectURL(urls.get(media));
    caja.firstChild.remove();
  }
  if (abajo) caja.scrollTop = caja.scrollHeight;
}
socket.on('mensaje', pintarMensaje);

socket.on('lista', (l) => { usuarios = l; yo = l.find((u) => u.id === yo?.id) || yo; $('#btn-vip').hidden = $('#x60').hidden = !yo?.admin; pintarLista(); pintarVip(); });

function pintarLista() {
  const q = $('#buscar').value.toLowerCase();
  $('#total').textContent = usuarios.length;
  const orden = [...usuarios].sort((a, b) => a.nick.localeCompare(b.nick, 'es'));
  $('#lista').replaceChildren(...orden.filter((u) => u.nick.toLowerCase().includes(q)).map((u) => {
    const nom = el('span', { className: 'nom', textContent: '' });
    pintarNick(nom, u, (u.cuenta ? ' ✔' : '') + (u.admin ? ' 👑' : '') + (u.id === yo?.id ? ' (tú)' : ''));
    const b = el('button', { type: 'button' }, avatarDe(u), el('i', { className: 'punto' }), nom, el('span', { className: 'edad', textContent: u.edad }));
    b.onclick = () => {
      if (u.id === yo?.id) return;
      $('#panel').classList.remove('abierto');
      abrirPrivado(u);
    };
    b.oncontextmenu = (e) => menuAdmin(e, u);
    return el('li', {}, b);
  }));
}
$('#buscar').oninput = pintarLista;
$('#ver-lista').onclick = () => $('#panel').classList.toggle('abierto');

llenarEmojis($('#emojis'), $('#texto'));

$('#form-mensaje').onsubmit = (e) => {
  e.preventDefault();
  const t = $('#texto').value.trim();
  if (!t || !socket.connected) return;
  socket.emit('mensaje', t);
  $('#texto').value = '';
  $('#emojis').hidden = true;
};
document.querySelectorAll('#rapidos button').forEach((b) => (b.onclick = () => socket.emit('mensaje', b.dataset.texto)));

/* ---------- Privados ---------- */
function abrirPrivado(u, enfocar = true) {
  let v = ventanas.get(u.id);
  if (!v) {
    const caja = el('div', { className: 'caja' });
    const input = el('input', { maxLength: 400, placeholder: 'Mensaje privado…' });
    const emojis = el('div', { className: 'emojis-priv', hidden: true });
    llenarEmojis(emojis, input);
    const form = el('form', { className: 'form-priv' },
      el('button', { type: 'button', textContent: '😀', onclick: () => (emojis.hidden = !emojis.hidden) }),
      input, el('button', { textContent: '➤', title: 'Enviar' }));
    const barra = el('div', { className: 'barra-titulo' }, el('span', { textContent: `🔒 ${u.nick}` }));
    const raiz = el('div', { className: 'privado ventana' }, barra, el('div', { className: 'cuerpo' }, caja, emojis, form));

    const boton = (textContent, title, accion) =>
      el('button', { type: 'button', textContent, title, onclick: (e) => { e.stopPropagation(); accion(); } });
    barra.append(
      boton('📳', 'Zumbido', () => socket.emit('zumbido', u.id)),
      ...(u.cuenta ? [boton('👤', 'Ver perfil', () => verPerfil(u.cuenta))] : []),
      boton('🚩', 'Reportar', () => reportar(u)),
      boton('🚫', 'Ignorar', () => {
        ignorados.add(u.nick);
        raiz.remove(); ventanas.delete(u.id);
        aviso(`Ignoraste a ${u.nick}. Recarga la página para deshacerlo.`);
      }),
      boton('✕', 'Cerrar', () => { raiz.remove(); ventanas.delete(u.id); }),
    );
    barra.onclick = () => { raiz.classList.toggle('mini'); raiz.classList.remove('nuevo'); };
    input.onfocus = () => raiz.classList.remove('nuevo');
    form.onsubmit = (e) => {
      e.preventDefault();
      const texto = input.value.trim();
      if (!texto) return;
      socket.emit('privado', { para: u.id, texto }, (r) => {
        if (r.error) return linea(v, '⚠️', r.error, '#b00000');
        linea(v, 'Tú', r.m.texto, yo.color);
      });
      input.value = '';
      emojis.hidden = true;
    };
    v = { raiz, caja, input };
    ventanas.set(u.id, v);
    $('#privados').append(raiz);
    // Máximo 3 abiertas en escritorio y 1 en celular; las demás se minimizan
    const max = matchMedia('(max-width:720px)').matches ? 1 : 3;
    const abiertas = [...ventanas.values()].filter((x) => x !== v && !x.raiz.classList.contains('mini'));
    abiertas.slice(0, Math.max(0, abiertas.length - max + 1)).forEach((x) => x.raiz.classList.add('mini'));
  }
  if (enfocar) { v.raiz.classList.remove('mini', 'nuevo'); v.input.focus(); }
  return v;
}

function linea(v, quien, texto, colorTexto) {
  const d = el('div', {}, el('b', { textContent: quien + ': ' }), texto);
  d.style.color = colorTexto;
  v.caja.append(d);
  v.caja.scrollTop = v.caja.scrollHeight;
}

socket.on('privado', (m) => {
  if (ignorados.has(m.de.nick)) return;
  const nueva = !ventanas.has(m.de.id);
  const v = abrirPrivado(m.de, false);
  // Un privado entrante no te roba el teclado: llega minimizado y parpadeando
  if (nueva) v.raiz.classList.add('mini');
  linea(v, m.de.nick, m.texto, m.de.color);
  alertar(`Privado de ${m.de.nick}`, m.texto);
  if (document.activeElement !== v.input) v.raiz.classList.add('nuevo');
});

socket.on('zumbido', (de) => {
  if (ignorados.has(de.nick)) return;
  aviso(`📳 ¡${de.nick} te mandó un zumbido!`);
  document.body.classList.add('zumbar');
  setTimeout(() => document.body.classList.remove('zumbar'), 1100);
  navigator.vibrate?.(300);
});

/* ---------- Conexión ---------- */
socket.on('aviso', aviso);
socket.on('expulsado', () => { datos = null; alert('Un moderador te sacó de la sala.'); location.reload(); });
socket.on('disconnect', () => aviso('Se cayó la conexión, reconectando…'));
socket.on('connect', () => {
  if (!datos || !yo) return;
  // Tras reconectar cambian los identificadores: cerramos privados viejos
  ventanas.forEach((v) => v.raiz.remove());
  ventanas.clear();
  registrar();
});

/* ---------- Barra de herramientas ---------- */
const STICKERS = ['🎉', '🔥', '😍', '😂', '👑', '🇲🇽', '🌮', '🍻', '💚🤍❤️', '🤘', '💋', '🐂⚾'];
$('#stickers').append(...STICKERS.map((s) => el('button', {
  type: 'button', textContent: s,
  onclick: () => { socket.emit('sticker', s); $('#stickers').hidden = true; },
})));
$('#btn-sticker').onclick = () => { $('#emojis').hidden = true; $('#stickers').hidden = !$('#stickers').hidden; };
$('#btn-emoji').onclick = () => { $('#stickers').hidden = true; $('#emojis').hidden = !$('#emojis').hidden; };

const MAXIMO = 2 * 1024 * 1024;
async function enviarMedia(blob) {
  if (blob.size > MAXIMO) return aviso('El archivo pasa de 2 MB.');
  const datosArchivo = await blob.arrayBuffer();
  socket.emit('media', { mime: blob.type.split(';')[0], datos: datosArchivo }, (r) => r.error && aviso(r.error));
}

// Las fotos se reducen antes de enviarse (y así se les quita la ubicación GPS)
async function reducir(f) {
  const img = await createImageBitmap(f);
  const k = Math.min(1, 1000 / Math.max(img.width, img.height));
  const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
}

document.querySelectorAll('[data-archivo]').forEach((b) => (b.onclick = () => {
  $('#archivo').accept = b.dataset.archivo;
  $('#archivo').click();
}));
$('#archivo').onchange = async () => {
  const f = $('#archivo').files[0];
  $('#archivo').value = '';
  if (!f) return;
  try {
    await enviarMedia(/^image\/(jpeg|png|webp)$/.test(f.type) ? await reducir(f) : f);
  } catch { aviso('No pude leer ese archivo.'); }
};

let grabadora = null, pidiendo = false;
$('#btn-audio').onclick = async () => {
  if (grabadora) return grabadora.stop();
  if (pidiendo) return;
  pidiendo = true;
  try {
    const flujo = await navigator.mediaDevices.getUserMedia({ audio: true });
    const trozos = [];
    grabadora = new MediaRecorder(flujo, { audioBitsPerSecond: 32000 });
    grabadora.ondataavailable = (e) => trozos.push(e.data);
    const tope = setTimeout(() => grabadora?.stop(), 30000);
    grabadora.onstop = () => {
      clearTimeout(tope);
      flujo.getTracks().forEach((t) => t.stop());
      enviarMedia(new Blob(trozos, { type: grabadora.mimeType }));
      grabadora = null;
      $('#btn-audio').classList.remove('grabando');
      $('#btn-audio em').textContent = 'Audio';
    };
    grabadora.start();
    $('#btn-audio').classList.add('grabando');
    $('#btn-audio em').textContent = 'Enviar';
  } catch { grabadora = null; aviso('No se pudo usar el micrófono (revisa el permiso).'); }
  pidiendo = false;
};

/* ---------- Ajustes, detalles y reloj ---------- */
const guardar = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };
const leer = (k, def) => { try { const v = localStorage.getItem(k); return v === null ? def : v === '1'; } catch { return def; } };

$('#op-sonido').checked = leer('sonido', true);
$('#op-sonido').onchange = (e) => guardar('sonido', e.target.checked);
$('#op-oscuro').checked = leer('oscuro', true);
document.body.classList.toggle('claro', !$('#op-oscuro').checked);
$('#op-oscuro').onchange = (e) => { document.body.classList.toggle('claro', !e.target.checked); guardar('oscuro', e.target.checked); };
$('#op-notif').checked = leer('notif', false) && window.Notification?.permission === 'granted';
$('#op-notif').onchange = async (e) => {
  if (e.target.checked && (await window.Notification?.requestPermission()) !== 'granted') {
    e.target.checked = false;
    aviso('Tu navegador no permitió las notificaciones.');
  }
  guardar('notif', e.target.checked);
};

let audioCtx;
function alertar(titulo, texto) {
  if ($('#op-sonido').checked) {
    try {
      audioCtx ||= new AudioContext();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; g.gain.value = 0.08;
      o.connect(g).connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.12);
    } catch {}
  }
  if ($('#op-notif').checked && document.hidden) {
    try { new Notification(titulo, { body: texto }); } catch {}
  }
}

$('#btn-detalles').onclick = () => ($('#detalles').hidden = !$('#detalles').hidden);
const reloj = () => ($('#reloj').textContent = new Date().toLocaleString('es-MX', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short', year: 'numeric' }));
reloj(); setInterval(reloj, 10000);
const estado = (ok) => {
  $('#estado').textContent = ok ? 'Conectado a Tijuana For Ever' : 'Reconectando…';
  $('#punto').classList.toggle('mal', !ok);
};
socket.on('connect', () => estado(true));
socket.on('disconnect', () => estado(false));

/* ---------- VIP: nick tipo MSN Plus ---------- */
const PALETAS = {
  arcoiris: ['#ff4d4d', '#ffa53b', '#ffe93b', '#4dff88', '#22e6ff', '#7aa2ff', '#e070ff'],
  fuego: ['#ffe93b', '#ffa53b', '#ff6a2b', '#ff3b3b'],
  mar: ['#8ffcff', '#22c8ff', '#4d8dff', '#22e6c8'],
  neon: ['#ff4fd8', '#b98cff', '#22e6ff'],
  mexico: ['#3ddc6a', '#ffffff', '#ff4d5e'],
  oro: ['#fff3a0', '#ffd93b', '#ffae00', '#ffd93b'],
};
const letras = (t) => Array.from(new Intl.Segmenter().segment(t), (x) => x.segment);

function pintarNick(nodo, u, extra = '') {
  const paleta = PALETAS[u.degradado];
  if (!paleta) { nodo.textContent = u.nick + extra; nodo.style.color = u.color; return nodo; }
  nodo.replaceChildren(...letras(u.nick).map((c, i) => {
    const s = el('span', { textContent: c });
    s.style.color = paleta[i % paleta.length];
    return s;
  }), extra);
  nodo.classList.add('msnplus');
  return nodo;
}

// Convierte A-Z y a-z a alfabetos Unicode
const alfabeto = (A, a) => (t) => t.replace(/[A-Za-z]/g, (c) => String.fromCodePoint(c <= 'Z' ? A + c.charCodeAt(0) - 65 : a + c.charCodeAt(0) - 97));
const ESTILOS = [
  alfabeto(0x1d4d0, 0x1d4ea), alfabeto(0x1d56c, 0x1d586), alfabeto(0x1d5d4, 0x1d5ee),
  alfabeto(0x24b6, 0x24d0), alfabeto(0xff21, 0xff41),
  (t) => `★彡${t}彡★`, (t) => `꧁${t}꧂`, (t) => t,
];
let nickBase = '';
const vistaNick = () => {
  const m = $('#muestra');
  m.className = '';
  pintarNick(m, { nick: $('#nick').value, degradado: $('#degradado').value, color });
};
function pintarEstilos() {
  $('#estilos').replaceChildren(...ESTILOS.map((f) => el('button', {
    type: 'button', textContent: f(nickBase || 'Jaime'),
    onclick: () => { $('#nick').value = f(nickBase || 'Jaime'); vistaNick(); },
  })));
}
$('#nick').oninput = () => { nickBase = $('#nick').value.normalize('NFKC').replace(/[★彡꧁꧂]/g, ''); pintarEstilos(); vistaNick(); };
$('#degradado').onchange = vistaNick;
pintarEstilos();

/* ---------- VIP: moderación y panel ---------- */
function expulsarA(u) {
  if (confirm(`¿Expulsar a ${u.nick} por 30 minutos?`)) socket.emit('admin:expulsar', u.id);
}
function menuAdmin(e, u) {
  if (u.id === yo?.id) return;
  e.preventDefault();
  const menu = $('#menu');
  const opcion = (textContent, accion) => el('button', { type: 'button', textContent, onclick: () => { menu.hidden = true; accion(); } });
  menu.replaceChildren(el('b', { textContent: u.nick }),
    opcion('🔒 Mensaje privado', () => abrirPrivado(u)),
    opcion('🚩 Reportar', () => reportar(u)));
  if (u.cuenta) menu.prepend(menu.firstChild, opcion('👤 Ver perfil', () => verPerfil(u.cuenta)));
  if (yo?.admin) menu.append(opcion('⛔ Expulsar de la sala', () => expulsarA(u)));
  menu.hidden = false;
  menu.style.left = Math.max(4, Math.min(e.clientX, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(4, Math.min(e.clientY, innerHeight - menu.offsetHeight - 8)) + 'px';
}
document.addEventListener('click', (e) => { if (!$('#menu').contains(e.target)) $('#menu').hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#menu').hidden = $('#vip').hidden = true; });

function pintarVip() {
  $('#vip-usuarios').replaceChildren(...usuarios.filter((u) => u.id !== yo?.id && !u.admin).map((u) =>
    el('li', {}, pintarNick(el('span'), u), el('button', { type: 'button', textContent: '⛔ Expulsar', onclick: () => expulsarA(u) }))));
}
$('#btn-vip').onclick = () => { $('#vip').hidden = !$('#vip').hidden; pintarVip(); };
$('#cerrar-vip').onclick = () => ($('#vip').hidden = true);
// ×60: el texto se queda en la caja para poder repetirlo con otro clic
$('#x60').onclick = () => {
  const t = $('#texto').value.trim();
  if (!t) return aviso('Escribe el mensaje y luego pulsa ×60.');
  if (socket.connected) socket.emit('admin:rafaga', t);
};
$('#enviar-rafaga').onclick = () => {
  const t = $('#rafaga').value.replace(/\s*\n\s*/g, ' ').trim();
  if (!t) return aviso('Escribe el mensaje primero.');
  if (socket.connected) socket.emit('admin:rafaga', t);
};
$('#enviar-anuncio').onclick = () => { socket.emit('admin:anuncio', $('#anuncio').value); $('#anuncio').value = ''; };
$('#limpiar-sala').onclick = () => confirm('¿Borrar los mensajes de esta sala para todos?') && socket.emit('admin:limpiar');
$('#perdonar').onclick = () => socket.emit('admin:perdonar');
socket.on('limpiar', () => $('#mensajes').replaceChildren());

/* ---------- Reportes ---------- */
function reportar(u) {
  const motivo = prompt(`¿Por qué reportas a ${u.nick}?`);
  if (motivo === null) return;
  socket.emit('reportar', { id: u.id, motivo }, (r) => aviso(r.error || 'Reporte enviado al administrador. Gracias.'));
}
const contar = () => {
  const n = $('#reportes').children.length;
  $('#num-reportes').textContent = n;
  $('#btn-vip').textContent = n ? `👑 VIP 🚩${n}` : '👑 VIP';
};
socket.on('reporte', (r) => {
  if (document.getElementById(r.rid)) return;
  const li = el('li', { id: r.rid, className: 'reporte' },
    el('div', {}, el('b', { textContent: r.nick }), ` reportado por ${r.por} a las ${hora(r.hora)}`),
    el('div', { textContent: 'Motivo: ' + (r.motivo || 'sin detalle') }),
    ...r.mensajes.map((t) => el('small', { textContent: '“' + t + '”' })));
  li.append(el('div', {},
    el('button', { type: 'button', textContent: '⛔ Expulsar', onclick: () => expulsarA({ id: r.id, nick: r.nick }) }),
    el('button', { type: 'button', textContent: '✔ Descartar', onclick: () => { socket.emit('admin:descartar', r.rid); li.remove(); contar(); } })));
  $('#reportes').prepend(li);
  contar();
  if (yo?.admin) { aviso(`🚩 Nuevo reporte contra ${r.nick}`); alertar('Nuevo reporte', r.nick); }
});

/* ---------- Banners rentados (administrador) ---------- */
let fotoBanner = null;
$('#banner-foto').onchange = async () => {
  const f = $('#banner-foto').files[0];
  fotoBanner = null;
  $('#banner-vista').hidden = true;
  if (!f) return;
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 1000 / img.width, 300 / img.height);
    const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const x = c.getContext('2d');
    x.fillStyle = '#07103a';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    fotoBanner = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
    URL.revokeObjectURL($('#banner-vista').src);
    $('#banner-vista').src = URL.createObjectURL(fotoBanner);
    $('#banner-vista').hidden = false;
  } catch { aviso('No pude leer esa imagen.'); }
};

function pintarBanners(r) {
  if (r.error) return aviso(r.error);
  $('#estadisticas').textContent = `Entradas a la sala: hoy ${r.visitas.hoy} · 7 días ${r.visitas.semana} · 30 días ${r.visitas.mes}`;
  $('#banner-nota').textContent = r.permanente ? 'Se guardan en tu GitHub.' : '⚠️ Falta GITHUB_TOKEN: los banners se borran si el servidor se reinicia.';
  $('#banner-lista').replaceChildren(...r.anuncios.map((a) => el('li', {},
    el('span', { textContent: `${a.titulo} · $${a.precio} · ${a.vencido ? 'VENCIDO' : 'hasta ' + a.hasta} · ${a.vistas} vistas · ${a.clics} clics` }),
    el('button', { type: 'button', textContent: '🗑️ Quitar', onclick: () => confirm(`¿Quitar el banner de ${a.titulo}?`) && socket.emit('admin:banner-quitar', a.id, pintarBanners) }))));
}
$('#btn-vip').addEventListener('click', () => yo?.admin && socket.emit('admin:banners', null, pintarBanners));

$('#banner-subir').onclick = async () => {
  if (!fotoBanner) return aviso('Primero elige la foto.');
  const boton = $('#banner-subir');
  boton.disabled = true;
  socket.timeout(60000).emit('admin:banner-subir', {
    datos: await fotoBanner.arrayBuffer(), titulo: $('#banner-titulo').value, enlace: $('#banner-enlace').value.trim(), plan: $('#banner-plan').value,
  }, (err, r) => {
    boton.disabled = false;
    if (err) return aviso('Tardó demasiado. Cierra y abre el panel para ver si se publicó.');
    pintarBanners(r);
    if (r.error) return;
    aviso('Banner publicado ✅');
    fotoBanner = null;
    $('#banner-foto').value = $('#banner-titulo').value = $('#banner-enlace').value = '';
    $('#banner-vista').hidden = true;
  });
};
