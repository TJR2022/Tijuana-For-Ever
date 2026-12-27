// Sala Tijuana Forever — servidor de chat en tiempo real
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const fs = require('fs');
const perfiles = require('./perfiles');
const anuncios = require('./anuncios');
const { censurar, nickGrosero } = require('./filtro');

const PORT = process.env.PORT || 3000;
const CUPO = Number(process.env.CUPO || 30);        // usuarios por sala
const ADMIN_KEY = process.env.ADMIN_KEY || '';      // para /expulsar (vacío = desactivado)
const NOMBRE = 'Tijuana Forever';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2.2 * 1024 * 1024 });
// La vista previa de WhatsApp/Facebook necesita la dirección completa del sitio
const pagina = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
app.get(['/', '/index.html'], (req, res) => {
  const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
  const url = (process.env.URL_PUBLICA || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${host}`).replace(/\/$/, '');
  res.type('html').send(pagina.replaceAll('__URL__', url));
});
app.get('/api/anuncios', (req, res) => res.set('cache-control', 'no-store').json({ planes: anuncios.PLANES, anuncios: anuncios.vigentes() }));
app.get('/anuncios/:id.jpg', (req, res) => {
  const img = anuncios.imagen(req.params.id);
  if (!img) return res.sendStatus(404);
  res.set('x-content-type-options', 'nosniff').type('jpg').send(img);
});
app.get('/foto/:clave', async (req, res) => {
  try {
    const p = await perfiles.buscar(req.params.clave);
    if (!p?.foto || p.suspendido) return res.sendStatus(404);
    res.set({ 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=300' }).type('jpg').send(Buffer.from(p.foto, 'base64'));
  } catch { res.sendStatus(503); }
});
app.use(express.static(path.join(__dirname, 'public')));

const salas = new Map();     // numero -> { usuarios:Set, historial:[], trivia }
const usuarios = new Map();  // socket.id -> usuario
const reportes = [];          // últimos reportes (solo los ve el administrador)
const vetados = new Map();
const intentos = new Map();   // contraseñas fallidas
const registros = new Map();  // cuentas nuevas por conexión
function cupoDe(mapa, llave, maximo, ventana) {
  const ahora = Date.now();
  const marcas = (mapa.get(llave) || []).filter((t) => ahora - t < ventana);
  const ok = marcas.length < maximo;
  if (ok) marcas.push(ahora);
  mapa.set(llave, marcas);
  return ok;
}   // ip -> hasta cuándo

const COLORES = ['#ffd93b', '#ff4fd8', '#22e6ff', '#4dff88', '#ff5c6c', '#ffa53b', '#b98cff', '#ffffff'];
const AVATARES = ['😎', '👩', '👨', '🤖', '⚽', '🎵', '🌮', '🌵', '🎮', '🦊', '🌹', '🛒'];

// Solo se aceptan archivos cuyo contenido coincide con el tipo declarado
const firma = (b, texto, desde = 0) => b.subarray(desde, desde + texto.length).toString('latin1') === texto;
const webm = (b) => firma(b, '\x1a\x45\xdf\xa3');
const mp4 = (b) => firma(b, 'ftyp', 4);
const TIPOS = {
  'image/jpeg': (b) => firma(b, '\xff\xd8\xff'),
  'image/png': (b) => firma(b, '\x89PNG'),
  'image/webp': (b) => firma(b, 'RIFF') && firma(b, 'WEBP', 8),
  'image/gif': (b) => firma(b, 'GIF8'),
  'audio/webm': webm, 'video/webm': webm, 'audio/mp4': mp4, 'video/mp4': mp4,
  'audio/ogg': (b) => firma(b, 'OggS'),
  'application/pdf': (b) => firma(b, '%PDF'),
};

const TRIVIA = [
  ['¿En qué estado está Tijuana?', ['baja california', 'bc']],
  ['¿Qué famosa ensalada se inventó en Tijuana?', ['cesar', 'ensalada cesar']],
  ['¿Cómo se llama la avenida más famosa del centro de Tijuana?', ['revolucion', 'avenida revolucion', 'la revu', 'revu']],
  ['¿Con qué ciudad de Estados Unidos colinda Tijuana?', ['san diego']],
  ['¿Qué animal rayado "de mentiras" es típico de las fotos en la Revu?', ['burro', 'burro cebra', 'burrocebra', 'cebra']],
  ['¿Qué significan las siglas CECUT? Escribe la segunda palabra: Centro ...', ['cultural']],
];

const limpiar = (t, max) => String(t ?? '').replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E]/g, '').trim().slice(0, max);
const normal = (t) => t.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[¿?¡!.]/g, '').trim();
const canal = (n) => `sala-${n}`;
const nombreSala = (n) => (n === 1 ? NOMBRE : `${NOMBRE} ${n}`);

// Primera sala con lugar; si todas están llenas, abre la siguiente.
function salaConLugar() {
  for (let n = 1; ; n++) {
    const s = salas.get(n);
    if (!s) { salas.set(n, { usuarios: new Set(), historial: [], trivia: null }); return n; }
    if (s.usuarios.size < CUPO) return n;
  }
}

const publico = (u) => ({ id: u.id, nick: u.nick, edad: u.edad, sexo: u.sexo, color: u.color, avatar: u.avatar, admin: u.admin, degradado: u.degradado, cuenta: u.cuenta, foto: u.foto });
const DEGRADADOS = ['arcoiris', 'fuego', 'mar', 'neon', 'mexico', 'oro'];
const fallos = new Map();    // ip -> intentos de clave fallidos

// Máximo 5 claves equivocadas por conexión cada 10 minutos
function claveCorrecta(ip, clave) {
  const ahora = Date.now();
  const f = (fallos.get(ip) || []).filter((t) => ahora - t < 600000);
  const ok = f.length < 5 && !!ADMIN_KEY && clave === ADMIN_KEY;
  if (!ok) f.push(ahora);
  fallos.set(ip, f);
  return ok;
}

function expulsar(admin, meta) {
  if (!meta || meta.admin) return;
  vetados.set(meta.ip, Date.now() + 30 * 60 * 1000);
  const s = io.sockets.sockets.get(meta.id);
  if (meta.sala) sistema(meta.sala, `⛔ ${meta.nick} fue expulsado por el administrador.`);
  s?.emit('expulsado');
  s?.disconnect(true);
}
const lista = (n) => [...(salas.get(n)?.usuarios ?? [])].map((id) => publico(usuarios.get(id)));

function avisarSalas() {
  const resumen = [...salas.entries()].sort((a, b) => a[0] - b[0])
    .map(([n, s]) => ({ n, nombre: nombreSala(n), total: s.usuarios.size, cupo: CUPO }));
  io.emit('salas', resumen);
}

function mensajeSala(n, msg) {
  const s = salas.get(n);
  if (!s) return;
  const m = { ...msg, hora: Date.now() };
  if (!m.datos) s.historial.push(m);
  if (s.historial.length > 40) s.historial.shift();
  io.to(canal(n)).emit('mensaje', m);
}
const sistema = (n, texto) => mensajeSala(n, { tipo: 'sistema', texto });

function entrar(socket, n) {
  const u = usuarios.get(socket.id);
  const s = salas.get(n);
  u.sala = n;
  s.usuarios.add(socket.id);
  socket.join(canal(n));
  socket.emit('en-sala', { n, nombre: nombreSala(n), historial: s.historial });
  sistema(n, `👋 ${u.nick} entró a la sala. ¡Salúdenle!`);
  io.to(canal(n)).emit('lista', lista(n));
  avisarSalas();
}

function salir(socket) {
  const u = usuarios.get(socket.id);
  if (!u?.sala) return;
  const n = u.sala;
  const s = salas.get(n);
  u.sala = null;
  s.usuarios.delete(socket.id);
  socket.leave(canal(n));
  if (s.usuarios.size === 0) {
    clearTimeout(s.trivia?.reloj);
    if (n !== 1) salas.delete(n); else { s.historial = []; s.trivia = null; }
  } else {
    sistema(n, `🚪 ${u.nick} salió de la sala.`);
    io.to(canal(n)).emit('lista', lista(n));
  }
  avisarSalas();
}

// Anti-flood: máximo 6 mensajes cada 5 segundos
function permitido(u) {
  const ahora = Date.now();
  u.marcas = u.marcas.filter((t) => ahora - t < 5000);
  if (u.marcas.length >= (u.admin ? 60 : 6)) return false;
  u.marcas.push(ahora);
  return true;
}

function iniciarTrivia(n) {
  const s = salas.get(n);
  if (s.trivia) return sistema(n, `🤔 Ya hay pregunta: ${s.trivia.pregunta}`);
  const [pregunta, respuestas] = TRIVIA[Math.floor(Math.random() * TRIVIA.length)];
  s.trivia = {
    pregunta, respuestas,
    reloj: setTimeout(() => { s.trivia = null; sistema(n, `⏰ Se acabó el tiempo. Era: ${respuestas[0]}`); }, 45000),
  };
  sistema(n, `🎲 TRIVIA (45 seg): ${pregunta}`);
}

io.on('connection', (socket) => {
  // Detrás de un proxy de confianza, define TRUST_PROXY=1
  const h = socket.handshake.headers;
  const reenviada = process.env.TRUST_PROXY && (h['cf-connecting-ip'] || h['x-forwarded-for']);
  const ip = reenviada ? reenviada.split(',').pop().trim() : socket.handshake.address;

  let registrando = false;
  socket.on('registrar', async (datos, responder) => {
    if (typeof responder !== 'function' || usuarios.has(socket.id) || registrando) return;
    registrando = true;
    try { await registrar(datos, responder); }
    catch (e) { responder({ error: e.message }); }
    finally { registrando = false; }
  });

  async function registrar(datos, responder) {
    let admin = false;
    if (datos?.clave) {
      admin = claveCorrecta(ip, datos.clave);
      if (!admin) return responder({ error: 'Clave de administrador incorrecta.' });
    }
    if (!admin && (vetados.get(ip) || 0) > Date.now()) return responder({ error: 'Fuiste expulsado. Intenta más tarde.' });
    let perfil = null;
    let nick = limpiar(datos?.nick, 100).replace(/\s+/g, '_');
    if (!admin) nick = nick.replace(/[👑⭐]/gu, '');   // nadie más puede fingir la corona
    nick = [...nick].slice(0, 24).join('');
    if (!admin && nickGrosero(nick)) return responder({ error: 'Ese nick no está permitido, elige otro.' });
    if (nick.startsWith('/')) return responder({ error: 'El nick no puede empezar con /.' });
    const edad = Number(datos?.edad);
    // Cuenta registrada: crear, entrar con contraseña o con la sesión recordada
    const cuenta = datos?.token ? { token: datos.token } : datos?.cuenta;
    const mayor = Number.isInteger(edad) && edad >= 18 && edad <= 99;
    if (cuenta) {
      if (!perfiles.disponible) return responder({ error: 'Los perfiles aún no están activados.' });
      if (!mayor) return responder({ error: 'La sala es solo para mayores de 18.' });
      if (cuenta.token) perfil = await perfiles.deSesion(cuenta.token);
      else if (cuenta.modo === 'crear') {
        if (nick.length < 3) return responder({ error: 'El nick necesita al menos 3 caracteres.' });
        if (nickGrosero(nick) || nick.startsWith('/') || ['sistema', 'admin', 'moderador'].includes(normal(nick))) return responder({ error: 'Ese nick no está permitido.' });
        if ([...usuarios.values()].some((u) => normal(u.nick) === normal(nick))) return responder({ error: 'Alguien está usando ese nick ahora.' });
        if (!admin && !cupoDe(registros, ip, 3, 3600000)) return responder({ error: 'Demasiadas cuentas nuevas desde tu conexión. Intenta en una hora.' });
        perfil = await perfiles.crear(nick, String(cuenta.password || ''));
      } else {
        const llave = `${ip}|${perfiles.clave(nick)}`;
        if (!cupoDe(intentos, llave, 5, 600000)) return responder({ error: 'Demasiados intentos. Espera 10 minutos.' });
        perfil = await perfiles.entrar(nick, String(cuenta.password || ''));
        intentos.delete(llave);
      }
      if (perfil.suspendido) return responder({ error: 'Esta cuenta fue suspendida por el administrador.' });
      nick = perfil.nick;
      // Si quedó abierta otra ventana con la misma cuenta, se cierra
      for (const otro of usuarios.values()) if (otro.cuenta === perfil.clave) {
        const s = io.sockets.sockets.get(otro.id);
        s?.emit('otra-sesion');
        s?.disconnect(true);
      }
    } else if (!admin && (await perfiles.buscar(perfiles.clave(nick)).catch(() => null))) {
      return responder({ error: 'Ese nick es de un usuario registrado. Entra con tu contraseña.' });
    }
    if (!socket.connected) return;
    if (nick.length < 3) return responder({ error: 'El nick necesita al menos 3 caracteres.' });
    if (!Number.isInteger(edad) || edad < 18 || edad > 99) return responder({ error: 'La sala es solo para mayores de 18.' });
    if (['sistema', 'admin', 'moderador'].includes(normal(nick)) ||
        [...usuarios.values()].some((u) => normal(u.nick) === normal(nick))) {
      return responder({ error: 'Ese nick ya está ocupado, prueba otro.' });
    }
    const u = {
      cuenta: perfil?.clave || null, foto: perfil ? perfiles.urlFoto(perfil) : null,
      id: socket.id, nick, edad,
      sexo: ['H', 'M', 'X'].includes(datos.sexo) ? datos.sexo : 'X',
      color: COLORES.includes(datos.color) ? datos.color : COLORES[1],
      avatar: AVATARES.includes(datos.avatar) ? datos.avatar : AVATARES[0],
      admin, sala: null, marcas: [], ip,
      degradado: admin && DEGRADADOS.includes(datos.degradado) ? datos.degradado : null,
    };
    usuarios.set(socket.id, u);
    responder({ ok: true, yo: publico(u), token: perfil ? perfiles.sesion(perfil) : null });
    if (!admin) anuncios.visita().catch(() => {});
    if (admin) reportes.forEach((r) => socket.emit('reporte', r));
    entrar(socket, salaConLugar());
  }

  socket.on('cambiar-sala', (n) => {
    const u = usuarios.get(socket.id);
    const s = salas.get(n);
    if (!u || !s || u.sala === n) return;
    if (s.usuarios.size >= CUPO && !u.admin) return socket.emit('aviso', 'Esa sala está llena.');
    if (!permitido(u)) return socket.emit('aviso', 'Más despacio 🙂');
    salir(socket);
    if (!salas.has(n)) salas.set(n, s);
    entrar(socket, n);
  });

  socket.on('mensaje', (texto) => {
    const u = usuarios.get(socket.id);
    texto = limpiar(texto, 400);
    if (!u?.sala || !texto) return;
    if (!permitido(u)) return socket.emit('aviso', 'Vas muy rápido, espera unos segundos.');

    if (texto.startsWith('/')) {
      const [cmd, ...resto] = texto.split(' ');
      const arg = resto.join(' ');
      if (cmd === '/trivia') return iniciarTrivia(u.sala);
      if (cmd === '/admin') {
        u.admin = claveCorrecta(ip, arg);
        if (u.admin) reportes.forEach((r) => socket.emit('reporte', r));
        io.to(canal(u.sala)).emit('lista', lista(u.sala));
        return socket.emit('aviso', u.admin ? 'Ahora eres moderador.' : 'Clave incorrecta.');
      }
      if (cmd === '/expulsar' && u.admin) {
        const meta = [...usuarios.values()].find((x) => normal(x.nick) === normal(arg));
        if (!meta) return socket.emit('aviso', 'No encontré ese nick.');
        return expulsar(u, meta);
      }
      return socket.emit('aviso', 'Comandos: /trivia');
    }

    mensajeSala(u.sala, { tipo: 'chat', de: publico(u), texto: u.admin ? texto : censurar(texto) });

    const s = salas.get(u.sala);
    if (s.trivia && s.trivia.respuestas.includes(normal(texto))) {
      clearTimeout(s.trivia.reloj);
      s.trivia = null;
      sistema(u.sala, `🏆 ¡${u.nick} acertó la trivia!`);
    }
  });

  socket.on('sticker', (s) => {
    const u = usuarios.get(socket.id);
    s = limpiar(s, 12);
    if (!u?.sala || !/^[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F]+$/u.test(s)) return;
    if (!permitido(u)) return socket.emit('aviso', 'Vas muy rápido, espera unos segundos.');
    mensajeSala(u.sala, { tipo: 'sticker', de: publico(u), texto: s });
  });

  socket.on('media', (archivo, responder) => {
    const u = usuarios.get(socket.id);
    if (typeof responder !== 'function' || !u?.sala) return;
    const { mime, datos } = archivo ?? {};
    if (!Buffer.isBuffer(datos) || datos.length > 2 * 1024 * 1024 || !Object.hasOwn(TIPOS, mime) || !TIPOS[mime](datos)) {
      return responder({ error: 'Archivo no permitido o mayor de 2 MB.' });
    }
    if (!u.admin && Date.now() - (u.ultimoArchivo || 0) < 10000) return responder({ error: 'Espera 10 segundos entre archivos.' });
    u.ultimoArchivo = Date.now();
    mensajeSala(u.sala, { tipo: 'media', de: publico(u), mime, datos });
    responder({ ok: true });
  });

  // Privados: solo los reciben el remitente y el destinatario, y no se guardan.
  socket.on('privado', (datos, responder) => {
    const u = usuarios.get(socket.id);
    const meta = usuarios.get(datos?.para);
    const texto = limpiar(datos?.texto, 400);
    if (typeof responder !== 'function' || !u || !texto) return;
    if (!meta || meta.id === u.id) return responder({ error: 'Esa persona ya no está conectada.' });
    if (!permitido(u)) return responder({ error: 'Vas muy rápido, espera unos segundos.' });
    const m = { de: publico(u), texto, hora: Date.now() };
    io.to(meta.id).emit('privado', m);
    responder({ ok: true, m });
  });

  socket.on('zumbido', (para) => {
    const u = usuarios.get(socket.id);
    if (!u || !usuarios.has(para) || para === u.id) return;
    if (!u.admin && Date.now() - (u.ultimoZumbido || 0) < 10000) return socket.emit('aviso', 'Espera 10 segundos para otro zumbido.');
    u.ultimoZumbido = Date.now();
    io.to(para).emit('zumbido', publico(u));
  });

  socket.on('reportar', (datos, responder) => {
    const u = usuarios.get(socket.id);
    const meta = usuarios.get(datos?.id);
    if (typeof responder !== 'function' || !u) return;
    if (!meta || meta.id === u.id) return responder({ error: 'Esa persona ya no está conectada.' });
    if (Date.now() - (u.ultimoReporte || 0) < 30000) return responder({ error: 'Espera 30 segundos para otro reporte.' });
    u.ultimoReporte = Date.now();
    const dichos = [...salas.values()].flatMap((s) => s.historial).filter((m) => m.de?.id === meta.id && m.texto);
    const r = {
      rid: `${Date.now()}-${socket.id}`, hora: Date.now(), id: meta.id, nick: meta.nick, por: u.nick,
      motivo: limpiar(datos.motivo, 200), mensajes: dichos.slice(-5).map((m) => m.texto),
    };
    reportes.push(r);
    if (reportes.length > 50) reportes.shift();
    usuarios.forEach((x) => x.admin && io.to(x.id).emit('reporte', r));
    responder({ ok: true });
  });

  // Funciones exclusivas del administrador (el permiso se revisa en el servidor)
  const soloAdmin = (evento, accion) => socket.on(evento, (dato) => {
    const u = usuarios.get(socket.id);
    if (u?.admin && u.sala) accion(u, dato);
  });
  soloAdmin('admin:expulsar', (u, id) => expulsar(u, usuarios.get(id)));
  // Un solo mensaje repetido 60 veces en la sala (1 segundo mínimo entre clics)
  soloAdmin('admin:rafaga', (u, texto) => {
    texto = limpiar(texto, 400);
    if (!texto) return;
    if (Date.now() - (u.ultimaRafaga || 0) < 1000) return socket.emit('aviso', 'Espera un segundo.');
    u.ultimaRafaga = Date.now();
    for (let i = 0; i < 60; i++) mensajeSala(u.sala, { tipo: 'chat', de: publico(u), texto });
  });
  soloAdmin('admin:anuncio', (u, texto) => {
    texto = limpiar(texto, 300);
    if (texto) salas.forEach((_, n) => sistema(n, `📢 ANUNCIO: ${texto}`));
  });
  soloAdmin('admin:limpiar', (u) => {
    salas.get(u.sala).historial = [];
    io.to(canal(u.sala)).emit('limpiar');
  });
  // Perfiles
  const conPerfil = (evento, accion) => socket.on(evento, async (dato, responder) => {
    const u = usuarios.get(socket.id);
    if (!u || typeof responder !== 'function') return;
    try { responder(await accion(u, dato ?? {})); }
    catch (e) { responder({ error: e.message }); }
  });
  // Actualiza la foto del usuario en la lista de su sala
  const refrescar = (cuenta, foto) => usuarios.forEach((x) => {
    if (x.cuenta !== cuenta) return;
    x.foto = foto;
    if (x.sala) io.to(canal(x.sala)).emit('lista', lista(x.sala));
  });
  conPerfil('perfil:ver', async (u, d) => {
    const p = await perfiles.buscar(String(d.clave || u.cuenta));
    if (!p || (p.suspendido && !u.admin)) return { error: 'Ese perfil no está disponible.' };
    return { perfil: perfiles.ficha(p), mio: p.clave === u.cuenta };
  });
  conPerfil('perfil:guardar', async (u, d) => {
    if (!u.cuenta) return { error: 'Necesitas una cuenta.' };
    if (Date.now() - (u.ultimoPerfil || 0) < 5000) return { error: 'Espera unos segundos.' };
    u.ultimoPerfil = Date.now();
    const cambios = { bio: censurar(limpiar(d.bio, 200)), ciudad: censurar(limpiar(d.ciudad, 40)) };
    if (d.foto) {
      if (!Buffer.isBuffer(d.foto) || d.foto.length > 80 * 1024 || !TIPOS['image/jpeg'](d.foto)) return { error: 'Foto no válida.' };
      cambios.foto = d.foto.toString('base64');
      cambios.version = Date.now() % 1000000000;
    }
    await perfiles.cambiar(u.cuenta, cambios);
    const p = await perfiles.buscar(u.cuenta);
    refrescar(u.cuenta, perfiles.urlFoto(p));
    return { perfil: perfiles.ficha(p), mio: true };
  });
  conPerfil('perfil:borrar', async (u) => {
    if (!u.cuenta) return { error: 'Necesitas una cuenta.' };
    await perfiles.borrar(u.cuenta);
    setTimeout(() => socket.disconnect(true), 500);
    return { ok: true };
  });
  conPerfil('perfil:moderar', async (u, d) => {
    if (!u.admin) return { error: 'Solo el administrador.' };
    const k = String(d.clave || '');
    if (d.accion === 'limpiar') await perfiles.cambiar(k, { foto: null, bio: '', ciudad: '' });
    else if (d.accion === 'suspender' || d.accion === 'reactivar') await perfiles.cambiar(k, { suspendido: d.accion === 'suspender' });
    else return { error: 'Acción desconocida.' };
    refrescar(k, null);
    if (d.accion === 'suspender') usuarios.forEach((x) => x.cuenta === k && expulsar(u, x));
    return { ok: true };
  });

  // Banners rentados
  const panel = () => ({ visitas: anuncios.resumen(), anuncios: anuncios.todos(), permanente: anuncios.permanente() });
  const conRespuesta = (evento, accion) => socket.on(evento, async (dato, responder) => {
    const u = usuarios.get(socket.id);
    if (!u?.admin || typeof responder !== 'function') return;
    try {
      await accion(dato);
      if (evento !== 'admin:banners') io.emit('anuncios');
      responder(panel());
    } catch (e) {
      console.error('Anuncios:', e.message);
      responder({ error: `No se pudo guardar: ${e.message}` });
    }
  });
  conRespuesta('admin:banners', () => anuncios.iniciar());
  conRespuesta('admin:banner-quitar', (id) => anuncios.quitar(id));
  conRespuesta('admin:banner-subir', async (d) => {
    const { datos, plan } = d ?? {};
    if (!Buffer.isBuffer(datos) || datos.length > 600 * 1024 || !TIPOS['image/jpeg'](datos)) throw new Error('imagen no válida o muy grande');
    if (!Object.hasOwn(anuncios.PLANES, plan)) throw new Error('elige semana o mes');
    const enlace = limpiar(d.enlace, 300);
    if (enlace && !/^(https?:\/\/|mailto:|tel:)/i.test(enlace)) throw new Error('el enlace debe empezar con https://');
    await anuncios.agregar({ datos, plan, enlace, titulo: limpiar(d.titulo, 60) || 'Anuncio' });
  });

  // Cada conexión cuenta una sola vez la vista y el clic de cada banner
  const contados = new Set();
  socket.on('banner', (d) => {
    const u = usuarios.get(socket.id);
    const tipo = d?.tipo === 'clic' ? 'clics' : 'vistas';
    const clave = `${tipo}:${d?.id}`;
    if (!u || u.admin || typeof d?.id !== 'string' || contados.size > 100 || contados.has(clave)) return;
    contados.add(clave);
    anuncios.contar(d.id, tipo).catch(() => {});
  });

  soloAdmin('admin:descartar', (u, rid) => {
    const i = reportes.findIndex((r) => r.rid === rid);
    if (i >= 0) reportes.splice(i, 1);
  });
  soloAdmin('admin:perdonar', () => { vetados.clear(); socket.emit('aviso', 'Se quitaron todos los bloqueos.'); });

  socket.on('disconnect', () => {
    salir(socket);
    usuarios.delete(socket.id);
  });

  avisarSalas();
});

anuncios.iniciar().catch((e) => console.error('No pude cargar los anuncios:', e.message));
const respaldar = () => anuncios.guardarCifras().catch((e) => console.error('Estadísticas:', e.message));
setInterval(respaldar, 10 * 60 * 1000).unref();
// Render avisa antes de apagar: guardamos lo pendiente
process.once('SIGTERM', () => {
  setTimeout(() => process.exit(0), 8000).unref();
  respaldar().finally(() => process.exit(0));
});
server.listen(PORT, () => console.log(`Sala ${NOMBRE} lista en http://localhost:${PORT}`));
