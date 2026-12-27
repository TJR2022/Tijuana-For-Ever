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

## Rentar el espacio del banner
Edita `public/banners.json`. En `contacto` pon tu enlace, por ejemplo `https://wa.me/52XXXXXXXXXX` o `mailto:tucorreo@ejemplo.com`.
Agrega un bloque por cliente dentro de `anuncios`, separados por comas:

    { "titulo": "Tacos El Güero", "imagen": "img/tacos.jpg", "enlace": "https://ejemplo.com", "hasta": "2027-01-31" }

La imagen va en `public/img` (recomendado 1000 x 120 px). El anuncio se oculta solo después de la fecha `hasta`.

## Moderación
- Groserías: se tapan en la sala y no se aceptan en el nick. Lista en `groserias.json`. No filtra privados, audios ni imágenes.
- Reportes: clic derecho en un usuario, o 🚩 en el privado. Los ves en 👑 VIP; se borran si el servidor se reinicia.

## Banners desde el panel VIP
Semana $35 MXN, mes (30 días) $135 MXN (precios en `anuncios.js`). El cobro se hace por fuera.
Para que no se borren al reiniciar, agrega en Render la variable `GITHUB_TOKEN` (token fine-grained, solo este repositorio, permiso Contents: Read and write).
Se guardan en la rama `anuncios`. `GITHUB_REPO` cambia el repositorio.

## Perfiles (etapa 1)
1. Crea un proyecto en supabase.com y ejecuta `supabase.sql` en su SQL Editor.
2. En Render agrega `SUPABASE_URL` (Project URL) y `SUPABASE_KEY` (clave **secret**, nunca la publiques).
Sin esas variables, en Render los perfiles quedan desactivados; en tu computadora se guardan en `datos/`.
