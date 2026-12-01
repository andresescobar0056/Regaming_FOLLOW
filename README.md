# Re:gaming — Guía para continuar el proyecto (en casa)

> Red social gamer (Node/Express + frontend estático + MySQL).
> Este README resume **cómo está montado todo, cómo correrlo en tu PC y cómo subir cambios**.

---

## 1. Enlaces en producción (ya está EN VIVO)

- 🌐 **Web (frontend):** https://regaming-follow.andresescobarcorrea2.workers.dev
- ⚙️ **Backend (API):** https://regaming-follow.onrender.com
- 🗄️ **Base de datos:** TiDB Serverless (compatible MySQL) — base `regaming_db`
- 📦 **Repositorio:** https://github.com/andresescobar0056/Regaming_FOLLOW (rama `main`)

### Cómo encaja todo
```
Navegador
   │
   ▼
Cloudflare Workers  (sirve el frontend y hace de "puente")
   │   /api/*  y  /uploads/*  los reenvía a ↓
   ▼
Render  (backend Express, Docker)
   │
   ▼
TiDB  (MySQL en la nube, base regaming_db)
```
El "puente" está en `worker.js` + `wrangler.jsonc`. El frontend llama a `/api/...`
como siempre; el Worker lo manda a Render. Por eso no hay problemas de CORS.

---

## 2. Correr el proyecto en tu PC (desarrollo local)

### Requisitos
- **Node.js 20** (https://nodejs.org)
- **Git**

### Pasos
```bash
# 1. Clonar el repo
git clone https://github.com/andresescobar0056/Regaming_FOLLOW.git
cd Regaming_FOLLOW

# 2. Instalar dependencias del backend
cd backend
npm install

# 3. Crear el archivo de variables (backend/.env) -> ver sección 3

# 4. Arrancar
node server.js
```
Abre 👉 **http://localhost:3000**

> El backend sirve TAMBIÉN el frontend (archivos .html/.css/.js de la raíz),
> así que con `node server.js` tienes web + API en el mismo puerto 3000.
> Para recargar al guardar cambios, puedes usar: `npm run dev` (usa nodemon).

---

## 3. Variables de entorno (`backend/.env`)

Crea el archivo `backend/.env` (NO se sube a GitHub, está en `.gitignore`).
Puedes **copiar los valores desde el panel de Render** (Environment) o desde tu
`.env` anterior.

```env
PORT=3000

# --- Base de datos (usa la MISMA de la nube, TiDB) ---
DB_HOST=gateway01.ap-northeast-1.prod.aws.tidbcloud.com
DB_PORT=4000
DB_USER=3s8tuRhqBpjjEdt.root
DB_PASSWORD=<la contraseña de TiDB>
DB_DATABASE=regaming_db
DB_SSL=true

# --- Seguridad ---
JWT_SECRET=<cadena larga aleatoria>
JWT_EXPIRES_IN=7d

# --- En LOCAL, estas apuntan a tu PC ---
BASE_URL=http://localhost:3000
FRONTEND_URL=http://localhost:3000

# --- APIs externas ---
RAWG_API_KEY=<tu key>
STEAM_API_KEY=<tu key>   # opcional (solo para vincular Steam)

# --- Correo (verificación por email) ---
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=<tu correo gmail>
MAIL_PASS=<clave de aplicación de Gmail>
MAIL_FROM=re:gaming
```

> ⚠️ **Importante:** en LOCAL, `BASE_URL` y `FRONTEND_URL` deben ser
> `http://localhost:3000` (si no, los enlaces de verificación no abren).
> En la nube (Render) van con la URL de Cloudflare. No las confundas.

---

## 4. Base de datos

- El esquema COMPLETO y compatible con TiDB está en:
  **`Base de datos/schema-cloud.sql`** (21 tablas + datos iniciales).
- Ya está cargado en la nube. Si alguna vez necesitas recargarlo:
  - Entra a TiDB Cloud → SQL Editor → selecciona `regaming_db`.
  - Pega el contenido de `schema-cloud.sql` y ejecuta todo (Shift+Ctrl+Enter).
- ⚠️ Los archivos `Base de datos/Regaming.sql` y `backend/database.sql` están
  **DESACTUALIZADOS** (les faltan tablas como `email_verifications` y la
  columna `is_verified`). **Usa siempre `schema-cloud.sql`.**

---

## 5. Subir cambios (se despliega SOLO)

Tanto Render como Cloudflare tienen **auto-deploy**: al hacer `push` a `main`,
se actualizan solos.

```bash
git add .
git commit -m "descripción del cambio"
git push origin main
```
- Cloudflare: reconstruye el frontend con `bash build-pages.sh` → carpeta `dist/`.
- Render: reconstruye el backend (Docker) y lo reinicia.

### Recomendación para no romper producción
Trabaja en una rama aparte y solo pasa a `main` cuando esté probado:
```bash
git checkout -b dev        # crear rama de pruebas
# ...haces cambios y pruebas en local...
git checkout main
git merge dev
git push origin main
```
Si algo sale mal en producción, hay **Rollback** con un clic en Render y en Cloudflare.

---

## 6. Limitaciones del plan gratis (normales)

- **Arranque en frío:** el backend de Render se duerme tras ~15 min sin uso;
  la primera visita tarda ~30-60 s en despertar. Luego va rápido.
- **Archivos subidos (clips/avatares):** el disco de Render es temporal → se
  borran al reiniciar/redeploy. **Pendiente (fase 2):** conectar Cloudflare R2
  para que sean permanentes.

---

## 7. Pendientes

- [ ] 🔑 **Regenerar la contraseña de TiDB** (quedó expuesta) y actualizar
      `DB_PASSWORD` en Render y en tu `.env` local.
- [ ] 📧 **Regenerar la clave de aplicación de Gmail** (`MAIL_PASS`) y actualizar
      en Render y en `.env`.
- [ ] ☁️ (Opcional) Cloudflare R2 para que los clips/avatares no se borren.
- [ ] 🧹 (Opcional) Borrar los .sql viejos (`Regaming.sql`, `database.sql`) para
      evitar confusiones; dejar solo `schema-cloud.sql`.

---

## 8. Estructura rápida del proyecto

```
Regaming_FOLLOW/
├── index.html, *.html, *.css, *.js   # Frontend (raíz)
├── worker.js                         # Puente Cloudflare (frontend + proxy)
├── wrangler.jsonc                    # Config del Worker de Cloudflare
├── build-pages.sh                    # Arma dist/ (solo frontend) para Cloudflare
├── Dockerfile                        # Imagen del backend para Render
├── backend/
│   ├── server.js                     # Servidor Express (API + sirve frontend)
│   ├── controllers/ routes/ config/  # Lógica de la API
│   └── .env                          # Variables (NO se sube)
└── Base de datos/
    └── schema-cloud.sql              # ✅ Esquema bueno y completo
```

---

## 9. (Alternativa) Usar MySQL LOCAL en vez de TiDB

Si en casa prefieres una base de datos en tu propio PC (no depender de internet),
puedes instalar MySQL local. Tienes dos caminos:

### Opción A — XAMPP (más fácil, incluye MySQL con interfaz)
1. Descarga XAMPP: https://www.apachefriends.org
2. Instálalo y abre el **XAMPP Control Panel**.
3. Dale **Start** a **MySQL**.
4. Abre **phpMyAdmin** (botón "Admin" de MySQL, o http://localhost/phpmyadmin).
5. Crea la base: pestaña **Databases** → nombre `regaming_db` → **Create**.
6. Selecciona `regaming_db` → pestaña **Import** → elige el archivo
   `Base de datos/schema-cloud.sql` → **Go**. (Se crean las 21 tablas.)
7. En tu `backend/.env` pon:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=          # en XAMPP, root normalmente no tiene contraseña
   DB_DATABASE=regaming_db
   DB_SSL=false          # local NO usa TLS
   ```

### Opción B — MySQL Community Server (oficial)
1. Descarga: https://dev.mysql.com/downloads/installer/
2. Instálalo (recuerda la contraseña que le pongas a `root`).
3. Abre **MySQL Workbench** (viene incluido) y conéctate.
4. Crea la base y carga el esquema. En una consulta nueva:
   ```sql
   CREATE DATABASE regaming_db;
   ```
   Luego **File → Open SQL Script** → elige `Base de datos/schema-cloud.sql`
   → asegúrate de tener `regaming_db` seleccionada → ejecuta (⚡ el rayo).
5. En tu `backend/.env`:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=<la que pusiste al instalar>
   DB_DATABASE=regaming_db
   DB_SSL=false
   ```

### Por línea de comandos (si prefieres)
```bash
mysql -u root -p -e "CREATE DATABASE regaming_db;"
mysql -u root -p regaming_db < "Base de datos/schema-cloud.sql"
```

> 💡 **Resumen:** TiDB (nube) = igual que producción, no instalas nada, necesitas
> internet. MySQL local = más rápido y sin internet, pero son dos bases
> separadas (lo que registres en local NO aparece en la web y viceversa).

---

## 10. Solución de problemas (errores comunes)

### "Error interno del servidor" al registrarse o entrar (error 500)
Casi siempre es la **conexión a la base de datos**. Revisa en orden:
1. ¿La base `regaming_db` existe y tiene las 21 tablas? (carga `schema-cloud.sql`).
2. ¿El `DB_PASSWORD` es correcto? (el error más típico: un valor de ejemplo sin
   reemplazar, o la contraseña mal copiada).
3. ¿`DB_SSL=true` en la nube (TiDB) y `DB_SSL=false` en local?
4. ¿`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_DATABASE` exactos (sin espacios)?
5. Mira los **logs**: en local salen en la consola; en Render en la pestaña *Logs*.
   Busca `❌ Error conectando a MySQL` → ahí está la causa exacta.

### El correo de verificación llega pero el enlace NO abre / da timeout
- El enlace se arma con `FRONTEND_URL`. Debe apuntar a donde está la web:
  - En **local:** `http://localhost:3000`
  - En **la nube:** la URL de Cloudflare.
- Si ves una IP tipo `192.168.x.x`, es un `.env` viejo: corrígelo.
- Si cambiaste `FRONTEND_URL` en Render, espera a que redepliegue (~1-2 min).

### No llega el correo de verificación
- Revisa la carpeta de **spam**.
- Verifica `MAIL_USER` y `MAIL_PASS`. La `MAIL_PASS` debe ser una
  **"clave de aplicación" de Gmail** (no tu contraseña normal). Se crea en:
  Cuenta de Google → Seguridad → Verificación en 2 pasos → Contraseñas de aplicación.
- `MAIL_PORT=587` y `MAIL_SECURE=false` (o `465` con `true`).

### La primera carga de la web tarda mucho (~30-60 s)
- Normal en Render gratis: el backend estaba dormido. A la segunda va rápido.

### "Email ya registrado" / "Usuario ya existe" al probar
- Usa otro correo/usuario, o borra el usuario de prueba en la base:
  ```sql
  DELETE FROM users WHERE email = 'correo_de_prueba@...';
  ```

### Cloudflare: el build falla
- Revisa que el **Build command** sea `bash build-pages.sh` y el Worker tenga
  `wrangler.jsonc`. Mira el log del deploy en Cloudflare.

### Render: el deploy falla
- Mira los **Logs** del build. Si es error de dependencias, revisa
  `backend/package.json`. Un build fallido NO tumba la versión anterior (sigue viva).

### Al hacer `git push` no se actualiza la web
- Confirma que empujaste a la rama **`main`** (`git branch` para ver dónde estás).
- Revisa en Render/Cloudflare que el auto-deploy esté activado y mira si hay un
  deploy en curso o fallido.

### "port already in use" / el 3000 está ocupado (local)
- Ya tienes otro `node` corriendo. Ciérralo, o cambia el puerto:
  `PORT=3001 node server.js` y entra a http://localhost:3001

### Cambios en el frontend no se ven (local)
- El navegador cachea. Recarga con **Ctrl+F5** (recarga forzada).

---

## 11. Comandos útiles (chuleta)

```bash
# Arrancar en local
cd backend && node server.js

# Arrancar con recarga automática al guardar
cd backend && npm run dev

# Ver en qué rama estás
git branch

# Guardar y publicar cambios
git add .
git commit -m "mi cambio"
git push origin main

# Crear rama de pruebas
git checkout -b dev

# Volver a main
git checkout main

# Traer los últimos cambios del repo (si trabajas en varios PCs)
git pull origin main
```

---

¡Suerte! Cualquier cosa, el flujo es: **editar → `node server.js` en local para
probar → `git push` para publicar.**
