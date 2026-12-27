// Perfiles: cuenta, foto y "sobre mí"
const guardado = {
  leer() { try { return JSON.parse(localStorage.getItem('sesion')); } catch { return null; } },
  poner(v) { try { v ? localStorage.setItem('sesion', JSON.stringify(v)) : localStorage.removeItem('sesion'); } catch {} },
};

function datosDeCuenta() {
  const s = guardado.leer();
  if (s && !$('#sesion').hidden && s.nick === $('#nick').value) return { token: s.token };
  if (!$('#acceso-cuenta').open) return {};
  return { cuenta: { modo: document.querySelector('[name=modo]:checked').value, password: $('#password').value } };
}

function sesionIniciada(token) {
  $('#btn-perfil').hidden = !yo.cuenta;
  $('#password').value = '';
  if (!token) return;
  guardado.poner({ token, nick: yo.nick, edad: datos.edad });
  delete datos.cuenta;
  datos.token = token;      // para reconectar sin pedir la contraseña
  datos.nick = yo.nick;
}

// Si hay sesión guardada, se rellena el nick
(() => {
  const s = guardado.leer();
  if (!s) return;
  $('#nick').value = s.nick;
  $('#edad').value = s.edad;
  $('#sesion').hidden = false;
  $('#sesion').replaceChildren(`✔ Sesión de ${s.nick} recordada. `, el('button', {
    type: 'button', textContent: 'Cerrar sesión',
    onclick: () => { guardado.poner(null); $('#sesion').hidden = true; $('#nick').value = ''; },
  }));
})();

function avatarDe(u) {
  const a = el('span', { className: 'avatar', textContent: u.foto ? '' : u.avatar });
  if (u.foto) a.append(el('img', { src: u.foto, alt: '' }));
  return a;
}

const cerrarPerfil = () => ($('#perfil').hidden = true);

function pintarPerfil(r) {
  if (r.error) return aviso(r.error);
  const p = r.perfil;
  const caja = $('#perfil');
  const cuerpo = el('div', { className: 'vip-cuerpo' });
  const foto = el('div', { className: 'foto-grande', textContent: p.foto ? '' : '👤' });
  if (p.foto) foto.append(el('img', { src: p.foto, alt: 'Foto de ' + p.nick }));
  cuerpo.append(foto, el('h2', { textContent: p.nick + ' ✔' }),
    el('small', { textContent: 'Miembro desde ' + new Date(p.creado).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }) }));
  const boton = (textContent, onclick) => el('button', { type: 'button', textContent, onclick });

  if (r.mio) {
    let nueva = null;
    const archivo = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    const ciudad = el('input', { maxLength: 40, value: p.ciudad });
    const bio = el('textarea', { maxLength: 200, rows: 3, value: p.bio });
    archivo.onchange = async () => {
      try {
        const img = await createImageBitmap(archivo.files[0]);
        const lado = Math.min(img.width, img.height);
        const c = el('canvas', { width: 240, height: 240 });
        c.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 240, 240);
        nueva = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82));
        foto.replaceChildren(el('img', { src: URL.createObjectURL(nueva), alt: 'Vista previa' }));
      } catch { aviso('No pude leer esa imagen.'); }
    };
    cuerpo.append(
      el('label', {}, 'Cambiar foto', archivo),
      el('label', {}, 'Ciudad', ciudad),
      el('label', {}, 'Sobre mí', bio),
      boton('💾 Guardar', async () => socket.emit('perfil:guardar',
        { bio: bio.value, ciudad: ciudad.value, foto: nueva && (await nueva.arrayBuffer()) },
        (x) => { pintarPerfil(x); if (!x.error) aviso('Perfil guardado ✅'); })),
      boton('🗑️ Borrar mi cuenta', () => confirm('¿Borrar tu cuenta para siempre?') && socket.emit('perfil:borrar', {}, (x) => {
        if (x.error) return aviso(x.error);
        guardado.poner(null); alert('Cuenta borrada.'); location.reload();
      })));
  } else {
    cuerpo.append(el('p', { textContent: p.ciudad ? '📍 ' + p.ciudad : '' }), el('p', { textContent: p.bio || 'Sin descripción todavía.' }));
    if (yo?.admin) {
      const moderar = (accion, texto) => boton(texto, () => confirm(`${texto}: ${p.nick}?`) && socket.emit('perfil:moderar', { clave: p.clave, accion }, (x) => aviso(x.error || 'Hecho ✅')));
      cuerpo.append(moderar('limpiar', 'Quitar foto y texto'), moderar('suspender', 'Suspender cuenta'), moderar('reactivar', 'Reactivar cuenta'));
    }
  }
  caja.replaceChildren(el('div', { className: 'barra-titulo' }, 'Perfil', el('button', { type: 'button', textContent: '✕', onclick: cerrarPerfil })), cuerpo);
  caja.hidden = false;
}

const verPerfil = (clave) => socket.emit('perfil:ver', { clave }, pintarPerfil);
$('#btn-perfil').onclick = () => ($('#perfil').hidden ? verPerfil(yo.cuenta) : cerrarPerfil());
socket.on('otra-sesion', () => { datos = null; alert('Tu cuenta entró desde otro lugar.'); location.reload(); });
