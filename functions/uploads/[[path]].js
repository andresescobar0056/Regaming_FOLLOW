// Cloudflare Pages Function — reenvía /uploads/* al backend de Render
// (avatares, fondos y clips servidos por Express desde backend/uploads).
export async function onRequest(context) {
    const { request, env } = context;
    const backend = (env.BACKEND_URL || '').replace(/\/+$/, '');
    if (!backend) {
        return new Response('Falta la variable BACKEND_URL en Cloudflare Pages', { status: 500 });
    }
    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    headers.delete('host');
    return fetch(backend + url.pathname + url.search, {
        method: request.method,
        headers,
        redirect: 'manual',
    });
}
