# Imagen de la aplicación Regaming (frontend + backend Express)
FROM node:20-bookworm-slim

WORKDIR /app

# Dependencias del backend primero (aprovecha la caché de Docker)
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci --omit=dev

# Resto del proyecto (ver .dockerignore para lo que se excluye)
COPY . .

ENV NODE_ENV=production
EXPOSE 3000

WORKDIR /app/backend
CMD ["node", "server.js"]
