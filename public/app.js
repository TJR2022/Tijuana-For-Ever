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
    $('#entrada').hidden = true;
    $('#chat').hidden = false;
  });
}

$('#form-entrada').onsubmit = (e) => {
  e.preventDefault();
  $('#error').textContent = '';
  datos = { nick: $('#nick').value, edad: $('#edad').value, sexo: $('#sexo').value, color, avatar };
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
    const nick = el('button', { type: 'button', className: 'nick', textContent: m.de.nick + (m.de.admin ? ' 👑' : '') });
    nick.style.color = m.de.color;
    nick.onclick = () => { if (m.de.id !== yo?.id) abrirPrivado(m.de); };
    const cuerpo = m.tipo === 'chat' ? el('div', { textContent: m.texto }) : contenido(m);
    linea.append(el('span', { className: 'avatar', textContent: m.de.avatar }),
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

socket.on('lista', (l) => { usuarios = l; pintarLista(); });

function pintarLista() {
  const q = $('#buscar').value.toLowerCase();
  $('#total').textContent = usuarios.length;
  const orden = [...usuarios].sort((a, b) => a.nick.localeCompare(b.nick, 'es'));
  $('#lista').replaceChildren(...orden.filter((u) => u.nick.toLowerCase().includes(q)).map((u) => {
    const nom = el('span', { className: 'nom', textContent: u.nick + (u.admin ? ' 👑' : '') + (u.id === yo?.id ? ' (tú)' : '') });
    nom.style.color = u.color;
    const b = el('button', { type: 'button' }, el('span', { className: 'avatar', textContent: u.avatar }), el('i', { className: 'punto' }), nom, el('span', { className: 'edad', textContent: u.edad }));
    b.onclick = () => {
      if (u.id === yo?.id) return;
      $('#panel').classList.remove('abierto');
      abrirPrivado(u);
    };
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
