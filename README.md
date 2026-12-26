# Sala Tijuana Forever

## Arrancar en tu computadora
1. Instala Node.js 18 o más nuevo (nodejs.org).
2. En esta carpeta: `npm install` y luego `npm start`.
3. Abre http://localhost:3000 (usa dos ventanas con nicks distintos para probar).

## Publicarla en internet
Necesitas un hosting que ejecute Node y permita WebSockets (un VPS, Render, Railway, etc.).
No sirve un hosting de solo HTML/PHP. Comando de instalación: `npm install`; de arranque: `npm start`.
Usa HTTPS y una sola instancia (las salas viven en memoria).

## Ajustes (variables de entorno)
- `CUPO`: usuarios por sala (30).
- `ADMIN_KEY`: clave de moderador. En el chat: `/admin TUCLAVE` y luego `/expulsar nick`.
- `TRUST_PROXY=1`: actívala si hay un proxy delante, para que expulsar no afecte a todos.
- `PORT`: puerto (3000).

## Skin y archivos
- Arte del skin: `public/img/fondo.jpg` y `logo.jpg` (cámbialos por versiones de mayor resolución con el mismo nombre).
- Imagen, GIF, audio (30 s), video y PDF: hasta 2 MB, solo en la sala, no se guardan. No hay filtro de contenido: modera la sala.

## Administrador VIP
En la pantalla de entrada abre "Acceso VIP administrador" y escribe tu ADMIN_KEY. Clic derecho en un usuario para expulsarlo; botón ×60 para repetir tu mensaje 60 veces; botón 👑 VIP para anuncios, limpiar sala y quitar bloqueos.

## Para personalizar
- Preguntas de trivia y nombre de la sala: `server.js`.
- Colores y diseño: `public/estilo.css`. Emojis y botones rápidos: `public/app.js`, `public/index.html`.

## Prueba automática
Con el servidor encendido, en otra terminal: `npm test`.
