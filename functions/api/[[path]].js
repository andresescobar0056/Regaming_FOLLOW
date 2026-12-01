// Cloudflare Pages Function — reenvía /api/* al backend de Render.
// Así el frontend sigue llamando a /api/... (mismo origen, sin CORS).
// Configura la variable BACKEND_URL en Cloudflare Pages (p. ej. https://regaming.onrender.com)
export async function onRequest(context) {
    const { request, env } = context;
    const backend = (env.BACKEND_URL || '').replace(/\/+$/, '');
    if (!backend) {
        return new Response('Falta la variable BACKEND_URL en Cloudflare Pages', { status: 500 });
    }

    const url = new URL(request.url);
    const target = backend + url.pathname + url.search;

    const headers = new Headers(request.headers);
    headers.delete('host');

    const init = {
        method: request.method,
        headers,
        redirect: 'manual',
    };
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        init.body = request.body;
        init.duplex = 'half'; // necesario para reenviar cuerpos en streaming (subidas)
    }

    return fetch(target, init);
}
