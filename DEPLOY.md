# Desplegar Re:gaming (gratis)

Arquitectura: **Cloudflare Pages** (frontend) → reenvía `/api` y `/uploads` →
**Render** (backend Express) → **MySQL en la nube** (TiDB Serverless).

> El frontend no se modifica: una Function de Cloudflare reenvía las llamadas al backend.

---

## 1. Base de datos — TiDB Serverless (compatible MySQL, gratis)

1. Entra a <https://tidbcloud.com> y crea un **Serverless Cluster** (gratis, sin tarjeta).
2. En *Connect*, copia: **host, puerto (4000), usuario, contraseña**. Marca que use **TLS**.
3. Crea la base y carga el esquema. Desde tu PC:
   ```
   mysql -h <HOST> -P 4000 -u <USER> -p --ssl-mode=VERIFIED_CA -e "CREATE DATABASE regaming_db;"
   mysql -h <HOST> -P 4000 -u <USER> -p --ssl-mode=VERIFIED_CA regaming_db < "Base de datos/Regaming.sql"
   ```
   (o pega el contenido de `Base de datos/Regaming.sql` en el editor SQL web de TiDB).

Alternativas gratis si prefieres: **Aiven for MySQL** o **Clever Cloud**.

## 2. Backend — Render

1. <https://render.com> → **New → Web Service** → conecta el repo de GitHub.
2. Configura:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `node server.js`
3. **Environment** (variables), con los datos de TiDB:
   ```
   DB_HOST=<host de TiDB>
   DB_PORT=4000
   DB_USER=<usuario>
   DB_PASSWORD=<contraseña>
   DB_DATABASE=regaming_db
   DB_SSL=true
   JWT_SECRET=<una cadena larga aleatoria>
   JWT_EXPIRES_IN=7d
   RAWG_API_KEY=<tu key>
   STEAM_API_KEY=<tu key>
   MAIL_HOST=...  MAIL_PORT=...  MAIL_SECURE=...  MAIL_USER=...  MAIL_PASS=...  MAIL_FROM=...
   # Estas dos se rellenan en el paso 4 con la URL de Cloudflare:
   BASE_URL=https://<tu-sitio>.pages.dev
   FRONTEND_URL=https://<tu-sitio>.pages.dev
   ```
4. Deploy. Anota la URL que te da Render, p. ej. `https://regaming.onrender.com`.

## 3. Frontend — Cloudflare Pages

1. <https://dash.cloudflare.com> → **Workers & Pages → Create → Pages** → conecta el repo.
2. Configura:
   - **Build command:** `bash build-pages.sh`
   - **Build output directory:** `dist`
3. **Variables de entorno:**
   ```
   BACKEND_URL = https://regaming.onrender.com    (la URL de Render del paso 2)
   ```
4. Deploy. Te da una URL `https://<tu-sitio>.pages.dev`.

## 4. Enlazar los dos

1. Vuelve a **Render → Environment** y pon `BASE_URL` y `FRONTEND_URL` con tu URL real
   `https://<tu-sitio>.pages.dev`. Guarda (Render redespliega solo).
2. Listo: abre `https://<tu-sitio>.pages.dev`.

---

## Cosas que debes saber (plan gratis)

- **Arranque en frío:** el backend de Render gratis se duerme tras ~15 min de inactividad;
  la primera petición tarda ~30–60 s en despertar.
- **Archivos subidos (clips/avatares):** el disco de Render es temporal → se borran al
  reiniciar/redeploy. Para que sean permanentes hay que usar **Cloudflare R2** o similar
  (fase 2). La app funciona, pero los archivos nuevos no sobreviven a un reinicio.
- **Verificación de correo:** los enlaces usan `FRONTEND_URL`, por eso debe apuntar a la
  URL de Cloudflare (paso 4), no a una IP local.
- **Secretos:** nunca subas el `.env` (ya está ignorado). Las claves van solo en los
  paneles de Render/Cloudflare.
