#!/usr/bin/env bash
# Prepara la carpeta 'dist' con SOLO el frontend, para Cloudflare Pages.
# No incluye la carpeta backend/ (así el código del servidor no queda público).
set -e
rm -rf dist
mkdir -p dist

# HTML y estilos
cp ./*.html dist/ 2>/dev/null || true
cp ./*.css  dist/ 2>/dev/null || true

# JavaScript del frontend (todo menos server.js, que es el reenviador del backend)
for f in ./*.js; do
    base="$(basename "$f")"
    [ "$base" = "server.js" ] && continue
    [ "$base" = "worker.js" ] && continue
    cp "$f" dist/
done

# Imágenes y assets
cp ./*.png ./*.jpg ./*.jpeg ./*.svg ./*.ico dist/ 2>/dev/null || true

# SEO: robots, sitemap y manifest
cp ./robots.txt ./sitemap.xml ./site.webmanifest dist/ 2>/dev/null || true

echo "dist/ listo con el frontend."
