// Worker de Cloudflare para Re:gaming.
// Sirve el frontend estático (carpeta dist/) y reenvía /api/* y /uploads/*
// al backend de Render. Así el frontend sigue llamando a /api sin CORS.
//
// - Las peticiones a archivos del sitio (index.html, style.css, …) las sirve
//   Cloudflare directamente desde los assets, sin pasar por este Worker.
// - Las peticiones a /api/* y /uploads/* no coinciden con ningún archivo, así
//   que llegan aquí y las reenviamos al backend (env.BACKEND_URL).
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const isApi = url.pathname.startsWith('/api/') || url.pathname === '/api';
        const isUploads = url.pathname.startsWith('/uploads/');

        if (isApi || isUploads) {
            const backend = (env.BACKEND_URL || '').replace(/\/+$/, '');
            if (!backend) {
                return new Response('Falta la variable BACKEND_URL en el proyecto de Cloudflare', { status: 500 });
            }
            const headers = new Headers(request.headers);
            headers.delete('host');

            const init = {
                method: request.method,
                headers,
                redirect: 'manual',
            };
            if (request.method !== 'GET' && request.method !== 'HEAD') {
                init.body = request.body;
                init.duplex = 'half'; // necesario para reenviar subidas en streaming
            }
            return fetch(backend + url.pathname + url.search, init);
        }

        // Cualquier otra ruta: servir el archivo estático correspondiente.
        return env.ASSETS.fetch(request);
    },
};
