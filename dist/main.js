// main.js - Versión Lámpara de Lava con Físicas e Interacción Real (Refinado)

// ── Seguridad: escapar texto antes de insertarlo en HTML (evita XSS) ─────────
window.escapeHtml = function (value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
};
// Para pasar un texto como argumento dentro de onclick="fn(...)"
window.jsArg = function (value) {
    return window.escapeHtml(JSON.stringify(value === null || value === undefined ? '' : String(value)));
};

// ── Insignia de Streamer: 𝒱 amarilla babosa junto al nombre ─────────────────
// Uso: `${escapeHtml(nombre)}${streamerBadge(nombre)}` en cualquier plantilla.
// Deja un hueco (.sv-slot) que se rellena cuando llega la lista de streamers,
// así funciona aunque la página se dibuje antes de que responda el servidor.
(function () {
    const KEY = 'svStreamers';
    // 𝒱 caligráfica dibujada a mano (no depende de las fuentes del sistema),
    // con hilos de baba que se estiran y gotas que caen.
    const BADGE = '<svg class="sv-badge" viewBox="0 0 44 56" role="img" aria-label="Streamer"><title>Streamer</title>'
        + '<g class="sv-slime-body" filter="url(#sv-slime)">'
        +   '<path d="M2 12 C2 6 7 3 10 7 L21 39 L37 6 C38.5 3.5 41.5 3.5 43 5.5" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
        +   '<ellipse cx="21" cy="39.5" rx="3.4" ry="2.2"/>'
        +   '<rect class="sv-drip d1" x="19.4" y="39" width="3.2" height="3.5" rx="1.6"/>'
        +   '<rect class="sv-drip d2" x="13" y="19" width="3.4" height="4.5" rx="1.7"/>'
        +   '<rect class="sv-drip d3" x="29.6" y="20" width="3" height="4.5" rx="1.5"/>'
        +   '<circle class="sv-drop d1" cx="21" cy="44" r="2.3"/>'
        +   '<circle class="sv-drop d2" cx="14.7" cy="29" r="2.1"/>'
        +   '<circle class="sv-drop d3" cx="31.1" cy="30" r="1.9"/>'
        + '</g>'
        + '<path class="sv-gloss" d="M35.5 10 L28.5 24.5" stroke-width="1.3"/>'
        + '</svg>';

    let streamers = new Set();
    try { streamers = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* sin almacenamiento */ }

    window.isStreamer = (username) => streamers.has(String(username || '').toLowerCase());

    window.streamerBadge = function (username) {
        const name = String(username || '').toLowerCase();
        return `<span class="sv-slot" data-sv="${window.escapeHtml(name)}">${streamers.has(name) ? BADGE : ''}</span>`;
    };

    function refreshSlots() {
        document.querySelectorAll('.sv-slot').forEach(slot => {
            const want = streamers.has(slot.dataset.sv);
            if (want && !slot.firstElementChild) slot.innerHTML = BADGE;
            else if (!want && slot.firstElementChild) slot.innerHTML = '';
        });
    }

    // Filtro SVG que "funde" la letra con las gotas (efecto baba)
    function injectSlimeFilter() {
        if (document.getElementById('sv-slime-svg')) return;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.id = 'sv-slime-svg';
        svg.setAttribute('aria-hidden', 'true');
        svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
        svg.innerHTML = `<defs><filter id="sv-slime" x="-50%" y="-50%" width="200%" height="250%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="1.4" result="blur"/>
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" result="goo"/>
            <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
        </filter></defs>`;
        document.body.appendChild(svg);
    }

    function start() {
        injectSlimeFilter();
        fetch('/api/users/streamers')
            .then(r => r.json())
            .then(data => {
                if (!data || !Array.isArray(data.usernames)) return;
                streamers = new Set(data.usernames.map(u => String(u).toLowerCase()));
                try { localStorage.setItem(KEY, JSON.stringify([...streamers])); } catch { /* sin almacenamiento */ }
                refreshSlots();
            })
            .catch(() => { /* sin conexión: se usa la lista guardada */ });
    }

    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
})();

// ── Video: los tráilers de Steam vienen en HLS (.m3u8). Safari los reproduce
// solo; en Chrome/Firefox/Edge se carga hls.js bajo demanda. ──────────────────
window.setVideoSource = function (video, url) {
    if (!video) return;
    if (video._hls) { video._hls.destroy(); video._hls = null; }

    if (!url) { video.removeAttribute('src'); video.load(); return; }

    const isHls = /\.m3u8(\?|$)/i.test(url);
    if (!isHls || video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = url;
        video.load();
        return;
    }

    const attach = () => {
        if (!window.Hls || !window.Hls.isSupported()) return;
        const hls = new window.Hls();
        hls.loadSource(url);
        hls.attachMedia(video);
        video._hls = hls;
    };

    if (window.Hls) return attach();

    if (!window._hlsLoading) {
        window._hlsLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/hls.js/1.5.20/hls.min.js';
            s.onload = resolve;
            s.onerror = reject;
            document.head.appendChild(s);
        });
    }
    window._hlsLoading.then(attach).catch(() => console.warn('No se pudo cargar hls.js'));
};

// ── Moneda de los precios (precios reales de la tienda de Steam de cada país) ─
window.CURRENCIES = {
    USD: 'US$ Dólares',
    COP: 'COL$ Pesos colombianos',
    MXN: 'Mex$ Pesos mexicanos',
    EUR: '€ Euros',
};
window.getCurrency = function () {
    try {
        const c = localStorage.getItem('currency');
        return window.CURRENCIES[c] ? c : 'USD';
    } catch { return 'USD'; }
};
window.setCurrency = function (c) {
    try { localStorage.setItem('currency', window.CURRENCIES[c] ? c : 'USD'); } catch { /* sin almacenamiento */ }
};
// Conecta un <select> de moneda: rellena opciones, marca la actual y avisa al cambiar
window.initCurrencySelect = function (select, onChange) {
    if (!select) return;
    select.innerHTML = Object.entries(window.CURRENCIES)
        .map(([code, label]) => `<option value="${code}">${window.escapeHtml(label)}</option>`).join('');
    select.value = window.getCurrency();
    select.addEventListener('change', (e) => {
        window.setCurrency(e.target.value);
        if (onChange) onChange(e.target.value);
    });
};

// Bloque de precio para las tarjetas: oferta (tachado + precio), precio normal o "Gratis"
window.priceHtml = function (game) {
    const esc = window.escapeHtml;
    const d = game && game._discount;
    if (d) {
        return `<div class="flex flex-wrap items-center gap-x-2 mt-1">
                    <span class="text-gray-500 line-through text-xs">${esc(d.normalPrice)}</span>
                    <span class="text-green-400 font-bold text-sm">${esc(d.salePrice)}</span>
                </div>`;
    }
    if (game && game.price && game.price.final_formatted) {
        return `<div class="mt-1"><span class="text-white font-bold text-sm">${esc(game.price.final_formatted)}</span></div>`;
    }
    if (game && game.is_free) {
        return `<div class="mt-1"><span class="text-[#66c0f4] font-bold text-sm">Gratis</span></div>`;
    }
    return '';
};

// ── Línea de reseñas positivas para las tarjetas ("👍 2,2 M positivas") ──────
window.positiveReviewsHtml = function (game) {
    const n = Number(game && game.positive_reviews);
    if (!n) return '';
    const fmt = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
    const pct = game.review_percent != null ? ` · ${Number(game.review_percent)}%` : '';
    return `<p class="text-xs text-gray-400 mb-2" title="${n.toLocaleString('es')} reseñas positivas en Steam">👍 ${fmt} positivas${pct}</p>`;
};

// ── Avatar por defecto (generado aquí mismo, sin depender de páginas externas) ─
// Cuadro morado de Regaming con la inicial del usuario.
window.defaultAvatar = function (name) {
    const initial = String(name || '').trim().charAt(0).toUpperCase() || 'U';
    const safe = window.escapeHtml(initial);
    // Colores tomados del tema actual (variables --primary-rgb / --primary-dark-rgb).
    const rgb = n => {
        const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim();
        const m = v.match(/(\d+)\D+(\d+)\D+(\d+)/);
        return m ? `rgb(${m[1]},${m[2]},${m[3]})` : null;
    };
    const c1 = rgb('--primary-rgb') || '#C8A2FF';
    const c2 = rgb('--primary-dark-rgb') || '#8B5CF6';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
        `<stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>` +
        `<rect width="150" height="150" fill="url(#g)"/>` +
        `<text x="75" y="75" dy=".35em" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="72" font-weight="700" fill="#000">${safe}</text>` +
        `</svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
};

// ── Enlace a la tienda de Steam ──────────────────────────────────────────────
// Los IDs de juego son appids de Steam ("1245620" o "steam_1245620" en la
// biblioteca importada), así que el enlace es store.steampowered.com/app/<id>/
window.steamStoreUrl = function (game) {
    if (game === null || game === undefined) return null;
    if (typeof game !== 'object') game = { id: game };
    if (game.store_url && /^https:\/\/store\.steampowered\.com\//.test(game.store_url)) return game.store_url;
    const m = String(game.id ?? '').match(/^(?:steam_)?(\d+)$/);
    return m ? `https://store.steampowered.com/app/${m[1]}/` : null;
};

// "Ver en Steam" para juegos que aún no salen; "Comprar en Steam" para el resto
window.steamBuyLabel = function (game) {
    const released = game && game.released;
    const notOut = !released || new Date(released) > new Date();
    return notOut ? 'Ver en Steam' : 'Comprar en Steam';
};

window.STEAM_ICON_SVG = '<svg class="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true"><path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.497 1.009 2.452-.397.957-1.497 1.41-2.454 1.015zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.252 0-2.265-1.014-2.265-2.265z"/></svg>';

// Enlace pequeño para las tarjetas (no abre el detalle al hacer clic)
window.steamBuyLinkHtml = function (game) {
    const url = window.steamStoreUrl(game);
    if (!url) return '';
    return `<a href="${window.escapeHtml(url)}" target="_blank" rel="noopener noreferrer"
               onclick="event.stopPropagation()" title="Abrir en la tienda de Steam"
               class="inline-flex items-center gap-1.5 text-[#66c0f4] hover:text-white hover:underline transition whitespace-nowrap">
                ${window.STEAM_ICON_SVG}<span>${window.steamBuyLabel(game)}</span><span aria-hidden="true">↗</span>
            </a>`;
};

// Configura un botón <a> grande (ficha del juego y modal)
window.setSteamButton = function (el, game) {
    if (!el) return;
    const url = window.steamStoreUrl(game);
    if (!url) { el.classList.add('hidden'); return; }
    el.href = url;
    el.innerHTML = `${window.STEAM_ICON_SVG}<span>${window.steamBuyLabel(game)}</span><span aria-hidden="true">↗</span>`;
    el.classList.remove('hidden');
};

let bubbles = [];
let mouse = { x: -1000, y: -1000, active: false, dragging: null };
let animationId = null;
let isBubblesEnabled = localStorage.getItem('bubblesEnabled') !== 'false';

// Inyectar filtro SVG para el efecto Gooey
function injectGooFilter() {
    if (document.getElementById('goo-filter-svg')) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "goo-filter-svg";
    svg.style.display = "none";
    svg.innerHTML = `
        <defs>
            <filter id="goo">
                <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
                <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo" />
                <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
            </filter>
        </defs>
    `;
    document.body.appendChild(svg);
}

class Bubble {
    constructor(id, isLilac) {
        this.id = id;
        // Burbujas más pequeñas en pantallas de celular
        this.radius = window.innerWidth < 768 ? Math.random() * 25 + 30 : Math.random() * 60 + 60;
        this.width = this.radius * 2;
        this.reset();
        this.y = Math.random() * window.innerHeight;

        this.element = document.createElement('div');
        this.element.className = `bubble ${isLilac ? 'bubble-lilac' : 'bubble-dynamic'}`;
        this.element.style.width = `${this.width}px`;
        this.element.style.height = `${this.width}px`;

        const container = document.getElementById('bubbles-container');
        if (container) container.appendChild(this.element);
    }

    reset() {
        this.x = Math.random() * window.innerWidth;
        this.y = window.innerHeight + this.radius + Math.random() * 200;
        this.vx = (Math.random() - 0.5) * 0.5;
        this.vy = -Math.random() * 0.8 - 0.2;
    }

    update() {
        if (mouse.dragging === this) {
            const targetVx = (mouse.x - this.x) * 0.15;
            const targetVy = (mouse.y - this.y) * 0.15;
            this.vx += (targetVx - this.vx) * 0.5;
            this.vy += (targetVy - this.vy) * 0.5;
        } else {
            this.vx *= 0.98;
            this.vy *= 0.98;
            this.vy -= 0.015;
            this.vx += (Math.random() - 0.5) * 0.01;
        }

        this.x += this.vx;
        this.y += this.vy;

        if (this.y < -this.radius - 100) {
            this.reset();
        }

        if (this.x < 0) {
            this.x = 0;
            this.vx *= -0.5;
        } else if (this.x > window.innerWidth) {
            this.x = window.innerWidth;
            this.vx *= -0.5;
        }

        this.element.style.transform = `translate3d(${this.x - this.radius}px, ${this.y - this.radius}px, 0)`;
    }
}

function initPhysics() {
    const container = document.getElementById('bubbles-container');
    if (!container) return;

    // Efecto elegido: 'bubbles' (burbujas) o 'bugs' (bichos pixel)
    const effect = localStorage.getItem('bgEffect') === 'bugs' ? 'bugs' : 'bubbles';
    if (window.PixelBugs) window.PixelBugs.stop();

    // Si están desactivados o se eligieron los bichos, quitar las burbujas
    if (!isBubblesEnabled || effect === 'bugs') {
        container.innerHTML = '';
        bubbles = [];
        if (animationId) cancelAnimationFrame(animationId);
        if (isBubblesEnabled && effect === 'bugs') startPixelBugs();
        return;
    }

    container.innerHTML = '';
    bubbles = [];
    // En celular, menos burbujas para que no tapen el contenido
    const total = window.innerWidth < 768 ? 6 : 12;
    for (let i = 0; i < total; i++) {
        bubbles.push(new Bubble(i, i < total / 2));
    }

    if (animationId) cancelAnimationFrame(animationId);
    animate();
}

function toggleBubbles(active) {
    isBubblesEnabled = active;
    localStorage.setItem('bubblesEnabled', active);
    initPhysics();
}

// Hacerlo global para que configuracion.html pueda llamarlo
window.setBubblesEnabled = toggleBubbles;

// Carga bugs.js solo cuando se usa (y lo arranca)
function startPixelBugs() {
    if (window.PixelBugs) return window.PixelBugs.start();
    const s = document.createElement('script');
    s.src = 'bugs.js';
    s.onload = () => { if (localStorage.getItem('bgEffect') === 'bugs' && isBubblesEnabled) window.PixelBugs.start(); };
    document.head.appendChild(s);
}

// Cambiar el efecto de fondo desde Configuración
window.setBgEffect = function (effect) {
    localStorage.setItem('bgEffect', effect === 'bugs' ? 'bugs' : 'bubbles');
    initPhysics();
};

function checkCollisions() {
    for (let i = 0; i < bubbles.length; i++) {
        for (let j = i + 1; j < bubbles.length; j++) {
            const b1 = bubbles[i];
            const b2 = bubbles[j];
            const dx = b2.x - b1.x;
            const dy = b2.y - b1.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const minDist = b1.radius + b2.radius;

            if (dist < minDist) {
                const angle = Math.atan2(dy, dx);
                const targetX = b1.x + Math.cos(angle) * minDist;
                const targetY = b1.y + Math.sin(angle) * minDist;
                const strength = 0.08;
                const ax = (targetX - b2.x) * strength;
                const ay = (targetY - b2.y) * strength;

                if (mouse.dragging !== b1) {
                    b1.vx -= ax;
                    b1.vy -= ay;
                }
                if (mouse.dragging !== b2) {
                    b2.vx += ax;
                    b2.vy += ay;
                }
            }
        }
    }
}

function animate() {
    if (!isBubblesEnabled) return;
    checkCollisions();
    bubbles.forEach(b => b.update());
    animationId = requestAnimationFrame(animate);
}

function setupEvents() {
    const handleMove = (e) => {
        const x = e.touches ? e.touches[0].clientX : e.clientX;
        const y = e.touches ? e.touches[0].clientY : e.clientY;
        mouse.x = x;
        mouse.y = y;
    };

    const handleDown = (e) => {
        handleMove(e);
        mouse.active = true;
        let closestDist = Infinity;
        let found = null;
        bubbles.forEach(b => {
            const dx = b.x - mouse.x;
            const dy = b.y - mouse.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < b.radius && dist < closestDist) {
                closestDist = dist;
                found = b;
            }
        });
        if (found) mouse.dragging = found;
    };

    const handleUp = () => {
        mouse.active = false;
        mouse.dragging = null;
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mousedown', handleDown);
    window.addEventListener('mouseup', handleUp);
    window.addEventListener('touchstart', handleDown);
    window.addEventListener('touchmove', handleMove);
    window.addEventListener('touchend', handleUp);
}

function toggleDarkMode() {
    document.body.classList.toggle('light');
    localStorage.setItem('lightMode', document.body.classList.contains('light'));
}

// ── Color del tema ("re:gaming is …") ────────────────────────────────────────
// Paleta de variaciones. Cada entrada define el tono base y uno más oscuro
// (para hover y para el texto en modo claro). Los valores son canales "R G B".
window.THEME_COLORS = [
    { id: 'lila',      name: 'lila',      rgb: '200 162 255', dark: '165 117 235' },
    { id: 'azul',      name: 'azul',      rgb: '96 165 250',  dark: '37 99 235'   },
    { id: 'cielo',     name: 'cielo',     rgb: '56 189 248',  dark: '2 132 199'   },
    { id: 'cian',      name: 'cian',      rgb: '34 211 238',  dark: '8 145 178'   },
    { id: 'esmeralda', name: 'esmeralda', rgb: '52 211 153',  dark: '5 150 105'   },
    { id: 'lima',      name: 'lima',      rgb: '163 230 53',  dark: '101 163 13'  },
    { id: 'ambar',     name: 'ámbar',     rgb: '251 191 36',  dark: '217 119 6'   },
    { id: 'naranja',   name: 'naranja',   rgb: '251 146 60',  dark: '234 88 12'   },
    { id: 'rojo',      name: 'rojo',      rgb: '248 113 113', dark: '220 38 38'   },
    { id: 'rosa',      name: 'rosa',      rgb: '244 114 182', dark: '219 39 119'  },
    { id: 'fucsia',    name: 'fucsia',    rgb: '232 121 249', dark: '192 38 211'  },
    { id: 'turquesa',  name: 'turquesa',  rgb: '45 212 191',  dark: '13 148 136'  },
];

window.getThemeColor = function () {
    const id = localStorage.getItem('themeColor') || 'lila';
    return window.THEME_COLORS.find(c => c.id === id) || window.THEME_COLORS[0];
};

// Tono (0-360) de un color "r g b" para recolorear el logo PNG con hue-rotate.
function rgbHue(str) {
    const [r, g, b] = str.trim().split(/\s+/).map(n => +n / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d === 0) return 0;
    let h;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    return h < 0 ? h + 360 : h;
}
const LOGO_BASE_HUE = rgbHue('200 162 255'); // morado original del PNG (~264)

// Aplica un color del tema a toda la web y lo recuerda.
window.applyThemeColor = function (id, persist = true) {
    const c = window.THEME_COLORS.find(x => x.id === id) || window.THEME_COLORS[0];
    const root = document.documentElement;
    root.style.setProperty('--primary-rgb', c.rgb);
    root.style.setProperty('--primary-dark-rgb', c.dark);
    // Gira el tono del logo PNG hacia el color elegido (grises casi no cambian)
    root.style.setProperty('--logo-hue', (rgbHue(c.rgb) - LOGO_BASE_HUE).toFixed(1) + 'deg');
    if (persist) localStorage.setItem('themeColor', c.id);
    document.dispatchEvent(new CustomEvent('themecolorchange', { detail: c }));
    return c;
};

// Aplicar el color guardado de inmediato (este script corre al final del body).
window.applyThemeColor(localStorage.getItem('themeColor') || 'lila', false);

// Moderadores y superadmin ven el enlace al panel (el servidor igual verifica el rol)
function isStaffRole() {
    const role = localStorage.getItem('role');
    return role === 'moderator' || role === 'superadmin';
}

/**
 * Al cargar cada página con sesión iniciada: actualiza el rol guardado y, si la
 * cuenta fue suspendida, avisa y cierra la sesión.
 */
async function syncSessionStatus() {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
        const res = await fetch('/api/users/profile', { headers: { Authorization: `Bearer ${token}` } });
        if (res.status === 403) {
            const data = await res.json().catch(() => ({}));
            if (data.banned) {
                localStorage.clear();
                const msg = (data.message || 'Tu cuenta está suspendida.') + (data.reason ? `\nMotivo: ${data.reason}` : '');
                if (window.showAlert) await window.showAlert(msg); else alert(msg);
                window.location.href = 'index.html';
            }
            return;
        }
        if (!res.ok) return;
        const data = await res.json();
        const role = data.profile && data.profile.role;
        if (role && role !== localStorage.getItem('role')) {
            localStorage.setItem('role', role);
            updateNavigation();
        }
    } catch { /* sin conexión: se mantiene lo guardado */ }
}

function updateNavigation() {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    const username = localStorage.getItem('username') || "Usuario";
    const adminLink = isLoggedIn && isStaffRole()
        ? `<a href="admin.html" class="block px-6 py-3 hover:bg-gray-100 dark:hover:bg-slate-700 transition flex items-center gap-3 text-primary font-semibold">🛡️ Panel de Administración</a>`
        : '';
    const storedPic = localStorage.getItem('profilePic');
    const profilePic = storedPic && storedPic !== 'null' ? storedPic : window.defaultAvatar(username);

    const navContainer = document.getElementById('nav-menu');
    if (!navContainer) return;

    // Enlaces principales como iconos (con su nombre al pasar el mouse).
    // En escritorio van en la barra; en celular, en el menú ☰.
    const here = location.pathname.split('/').pop() || 'index.html';
    const NAV_ICONS = [
        ['rankings.html', 'Rankings', 'M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0'],
        ['mensajes.html', 'Mensajes', 'M20.25 8.511c.884.284 1.5 1.128 1.5 2.097v4.286c0 1.136-.847 2.1-1.98 2.193-.34.027-.68.052-1.02.072v3.091l-3-3c-1.354 0-2.694-.055-4.02-.163a2.115 2.115 0 0 1-.825-.242m9.345-8.334a2.126 2.126 0 0 0-.476-.095 48.64 48.64 0 0 0-8.048 0c-1.131.094-1.976 1.057-1.976 2.192v4.286c0 .837.46 1.58 1.155 1.951m9.345-8.334V6.637c0-1.621-1.152-3.026-2.76-3.235A48.455 48.455 0 0 0 11.25 3c-2.115 0-4.198.137-6.24.402-1.608.209-2.76 1.614-2.76 3.235v6.226c0 1.621 1.152 3.026 2.76 3.235.577.075 1.157.14 1.74.194V21l4.155-4.155'],
        ['clips.html', 'Clips', 'm15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z'],
        ['personas.html', 'Personas', 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z'],
    ];
    const desktopLinks = NAV_ICONS.map(([href, label, d]) => `
            <a href="${href}" class="nav-icon hidden md:inline-flex${here === href ? ' is-current' : ''}" data-tip="${label}" aria-label="${label}"${here === href ? ' aria-current="page"' : ''}>
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.7" stroke="currentColor" class="w-6 h-6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>
            </a>`).join('') + `
            <button type="button" id="gs-mobile-btn" class="nav-icon md:hidden" aria-label="Buscar">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.8" stroke="currentColor" class="w-6 h-6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"/></svg>
            </button>`;
    const hamburger = `
            <button type="button" id="mobile-menu-btn" onclick="toggleMobileMenu(event)" aria-label="Abrir menú" aria-expanded="false"
                    class="md:hidden p-2 -mr-2 rounded-xl text-gray-200 hover:text-primary hover:bg-white/5 transition">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-7 h-7">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                </svg>
            </button>`;

    if (isLoggedIn) {
        navContainer.innerHTML = `
            ${desktopLinks}

            <!-- Campanita de Notificaciones -->
            <div class="relative flex items-center" id="bell-container">
                <button onclick="toggleNotificationMenu(event)" class="relative p-2 text-gray-600 dark:text-gray-300 hover:text-primary dark:hover:text-primary transition flex items-center justify-center">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                    <span id="notification-badge" class="absolute top-1.5 right-1.5 bg-red-600 text-white text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 leading-none flex items-center justify-center shadow-lg shadow-red-600/40 animate-pulse hidden">0</span>
                </button>
                <div id="notification-dropdown" class="hidden absolute right-0 mt-12 top-0 w-80 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl py-4 z-50 border border-gray-100 dark:border-slate-800 text-black dark:text-white">
                    <div class="px-6 py-3 border-b dark:border-slate-800 flex justify-between items-center">
                        <span class="font-bold text-lg text-gray-800 dark:text-gray-100">Notificaciones</span>
                        <button onclick="markAllNotificationsRead(event)" class="text-xs text-primary hover:text-primary-dark transition font-semibold">Marcar todo leído</button>
                    </div>
                    <div id="notifications-list" class="max-h-80 overflow-y-auto divide-y dark:divide-slate-800">
                        <div class="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                            Cargando...
                        </div>
                    </div>
                </div>
            </div>

            <div class="relative group">
                <img src="${escapeHtml(profilePic)}" alt="Perfil" onerror="this.onerror=null;this.src=window.defaultAvatar(${jsArg(username)})" class="w-10 h-10 rounded-2xl object-cover border-2 border-primary cursor-pointer hover:border-primary-dark transition-all" onclick="toggleUserMenu()">
                <div id="user-dropdown" class="hidden absolute right-0 mt-3 w-64 bg-white dark:bg-slate-800 rounded-3xl shadow-2xl py-4 z-50 border border-gray-100 dark:border-slate-700">
                    <div class="px-6 py-4 border-b dark:border-slate-700">
                        <p class="font-semibold text-lg">${escapeHtml(username)}${streamerBadge(username)}</p>
                    </div>
                    <a href="profile.html" class="block px-6 py-3 hover:bg-gray-100 dark:hover:bg-slate-700 transition flex items-center gap-3">Mi Perfil</a>
                    <a href="dashboard.html" class="block px-6 py-3 hover:bg-gray-100 dark:hover:bg-slate-700 transition flex items-center gap-3">Panel de Usuario</a>
                    <a href="configuracion.html" class="block px-6 py-3 hover:bg-gray-100 dark:hover:bg-slate-700 transition flex items-center gap-3">Configuración</a>
                    ${adminLink}
                    <div class="border-t dark:border-slate-700 my-2"></div>
                    <button onclick="logout(); return false;" class="w-full text-left px-6 py-3 hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400 transition flex items-center gap-3">Cerrar Sesión</button>
                </div>
            </div>
            ${hamburger}
        `;
    } else {
        navContainer.innerHTML = `
            ${desktopLinks}
            <a href="login.html" class="btn-primary px-4 py-2 md:px-6 md:py-3 text-base">Iniciar Sesión</a>
            ${hamburger}
        `;
    }

    renderMobileMenu(isLoggedIn);
    renderBottomNav(isLoggedIn);
}

// ── Barra de navegación inferior (solo celular) ──────────────────────────────
// Reemplaza al menú ☰ en móvil: Inicio, Juegos, Clips, Ranking, Chat, Perfil.
function renderBottomNav(isLoggedIn) {
    if (!document.getElementById('main-nav')) return; // no en páginas de login/registro
    const here = location.pathname.split('/').pop() || 'index.html';

    // En el Chat (pantalla completa con su input abajo) no va la barra:
    // conserva su menú ☰ y su layout tal cual.
    if (here === 'mensajes.html') {
        document.body.classList.remove('has-bottom-nav');
        document.getElementById('bottom-nav')?.remove();
        return;
    }
    document.body.classList.add('has-bottom-nav');

    let bar = document.getElementById('bottom-nav');
    if (!bar) {
        bar = document.createElement('nav');
        bar.id = 'bottom-nav';
        bar.className = 'md:hidden';
        bar.setAttribute('aria-label', 'Navegación');
        document.body.appendChild(bar);
    }

    // [href, etiqueta, SVG interno de Lucide]
    const ITEMS = [
        ['index.html', 'Inicio', '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'],
        ['games.html', 'Juegos', '<line x1="6" x2="10" y1="11" y2="11"/><line x1="8" x2="8" y1="9" y2="13"/><line x1="15" x2="15.01" y1="12" y2="12"/><line x1="18" x2="18.01" y1="10" y2="10"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z"/>'],
        ['clips.html', 'Clips', '<path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"/><path d="m6.2 5.3 3.1 3.9"/><path d="m12.4 3.4 3.1 4"/><path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>'],
        ['rankings.html', 'Ranking', '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'],
        ['mensajes.html', 'Chats', '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2Z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>'],
        [isLoggedIn ? 'profile.html' : 'login.html', 'Perfil', '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>'],
    ];

    bar.innerHTML = ITEMS.map(([href, label, icon]) => {
        const active = here === href || (label === 'Perfil' && here === 'profile.html');
        return `
            <a href="${href}" class="bn-item${active ? ' is-active' : ''}"${active ? ' aria-current="page"' : ''}>
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>
                <span>${label}</span>
            </a>`;
    }).join('');
}

// ── Menú ☰ para celular ──────────────────────────────────────────────────────
function renderMobileMenu(isLoggedIn) {
    const nav = document.getElementById('main-nav');
    if (!nav) return;

    let panel = document.getElementById('mobile-menu');
    if (!panel) {
        panel = document.createElement('div');
        panel.id = 'mobile-menu';
        panel.className = 'md:hidden hidden border-t border-white/10 bg-black/95 backdrop-blur-md';
        nav.appendChild(panel);
    }

    const here = location.pathname.split('/').pop() || 'index.html';
    const link = (href, label) => `
        <a href="${href}" class="block px-6 py-3.5 text-base font-semibold ${here === href ? 'text-primary bg-white/5' : 'text-gray-200'} hover:text-primary hover:bg-white/5 transition">${label}</a>`;

    panel.innerHTML = `
        <nav class="py-2" aria-label="Menú principal">
            ${link('index.html', 'Inicio')}
            ${link('games.html', 'Explorar juegos')}
            ${link('rankings.html', 'Rankings')}
            ${link('clips.html', 'Clips')}
            ${link('mensajes.html', 'Mensajes')}
            ${link('personas.html', 'Buscar personas')}
            ${isLoggedIn ? `
                <div class="border-t border-white/10 my-2"></div>
                ${link('profile.html', 'Mi Perfil')}
                ${link('dashboard.html', 'Panel de Usuario')}
                ${link('configuracion.html', 'Configuración')}
                ${isStaffRole() ? link('admin.html', '🛡️ Panel de Administración') : ''}
                <button onclick="logout(); return false;" class="w-full text-left px-6 py-3.5 text-base font-semibold text-red-400 hover:bg-red-900/30 transition">Cerrar Sesión</button>
            ` : ''}
        </nav>`;
}

window.toggleMobileMenu = function (e) {
    if (e) e.stopPropagation();
    const panel = document.getElementById('mobile-menu');
    const btn = document.getElementById('mobile-menu-btn');
    if (!panel) return;
    const open = panel.classList.toggle('hidden') === false;
    if (btn) btn.setAttribute('aria-expanded', String(open));
};

// Cerrar el menú ☰ al tocar fuera de él
document.addEventListener('click', (e) => {
    const panel = document.getElementById('mobile-menu');
    if (!panel || panel.classList.contains('hidden')) return;
    if (!e.target.closest('#mobile-menu') && !e.target.closest('#mobile-menu-btn')) {
        panel.classList.add('hidden');
        document.getElementById('mobile-menu-btn')?.setAttribute('aria-expanded', 'false');
    }
});

function toggleUserMenu() {
    const dropdown = document.getElementById('user-dropdown');
    dropdown.classList.toggle('hidden');
}

async function logout() {
    if (await showConfirm("¿Quieres cerrar sesión?")) {
        localStorage.clear();
        window.location.href = "index.html";
    }
}

// Toggle del desplegable de notificaciones
window.toggleNotificationMenu = function(e) {
    e.stopPropagation();
    const dropdown = document.getElementById('notification-dropdown');
    const userDropdown = document.getElementById('user-dropdown');
    if (userDropdown) userDropdown.classList.add('hidden'); // Ocultar el otro dropdown
    if (dropdown) {
        dropdown.classList.toggle('hidden');
    }
};

// Polling asíncrono para notificaciones reales
window.fetchNotifications = async function() {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    if (!isLoggedIn) return;

    const token = localStorage.getItem('token');
    if (!token) return;

    try {
        const response = await fetch('/api/notifications', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();

        if (data.success) {
            updateNotificationUI(data.notifications);
        }
    } catch (error) {
        console.error('Error fetching notifications:', error);
    }
};

// Formatear texto dinámico por tipo en español
function getNotificationMessage(notification) {
    const sender = `<strong>${escapeHtml(notification.sender_username)}</strong>`;
    switch (notification.type) {
        case 'friend_request':
            return `${sender} te envió una solicitud de amistad.`;
        case 'friend_accept':
            return `${sender} aceptó tu solicitud de amistad.`;
        case 'clip_comment':
            return `${sender} comentó tu clip.`;
        case 'clip_like':
            return `${sender} reaccionó a tu clip.`;
        case 'forum_comment':
            return `${sender} comentó tu publicación.`;
        case 'forum_vote':
            return `${sender} reaccionó a tu publicación.`;
        case 'chat_message':
            return `Nuevo mensaje privado de ${sender}.`;
        case 'mention':
            return `${sender} te mencionó.`;
        default:
            return `${sender} realizó una acción.`;
    }
}

// Redireccionar al recurso apropiado al hacer click
window.handleNotificationClick = async function(e, id, type, referenceId, senderId) {
    e.preventDefault();
    const token = localStorage.getItem('token');
    
    // Marcar como leída en backend
    try {
        await fetch(`/api/notifications/${id}/read`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
    } catch (err) {
        console.error('Error marking notification read:', err);
    }

    // Redireccionar según tipo
    if (type === 'friend_request' && senderId) {
        // Ir al perfil del usuario que envió la solicitud
        window.location.href = `profile.html?id=${senderId}`;
    } else if (type === 'friend_accept' && senderId) {
        window.location.href = `profile.html?id=${senderId}`;
    } else if (type === 'chat_message') {
        window.location.href = 'mensajes.html';
    } else if (['clip_comment', 'clip_like', 'mention'].includes(type)) {
        window.location.href = 'clips.html';
    } else {
        window.location.href = 'index.html';
    }
};

// Marcar todas como leídas
window.markAllNotificationsRead = async function(e) {
    if (e) e.stopPropagation();
    const token = localStorage.getItem('token');
    
    try {
        const response = await fetch('/api/notifications/read-all', {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await response.json();
        if (data.success) {
            fetchNotifications(); // Recargar
        }
    } catch (err) {
        console.error('Error marking all notifications read:', err);
    }
};

// ── Acciones rápidas en notificaciones de solicitud de amistad ───────────────

/** Marca la notificación como leída sin redirigir (para el clic en avatar/texto) */
window.friendNotif_markRead = async function(e, notifId) {
    // Deja que el enlace navegue; solo marca en background
    const token = localStorage.getItem('token');
    fetch(`/api/notifications/${notifId}/read`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
    }).catch(() => {});
};

/** Acepta la solicitud desde el dropdown de notificaciones */
window.friendNotif_accept = async function(e, notifId, requestId, senderId) {
    e.preventDefault();
    e.stopPropagation();

    const token    = localStorage.getItem('token');
    const actionsEl = document.getElementById(`notif-actions-${notifId}`);

    // Feedback visual inmediato
    if (actionsEl) {
        actionsEl.innerHTML = `<span class="text-xs text-gray-400 flex items-center gap-1">
            <svg class="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg> Procesando…</span>`;
    }

    try {
        const [acceptRes] = await Promise.all([
            fetch(`/api/friends/accept/${requestId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            }),
            // Marcar notificación como leída en paralelo
            fetch(`/api/notifications/${notifId}/read`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            })
        ]);

        const data = await acceptRes.json();

        const notifEl = document.getElementById(`notif-${notifId}`);
        if (data.success) {
            // Reemplazar botones por mensaje de confirmación
            if (actionsEl) {
                actionsEl.innerHTML = `<span class="text-xs text-green-400 font-semibold flex items-center gap-1">
                    <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                        <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/>
                    </svg> ¡Ahora sois amigos!</span>`;
            }
            // Quitar borde lila de no-leída
            if (notifEl) notifEl.classList.remove('bg-primary/5', 'border-l-4', 'border-primary', 'font-medium');
            // Actualizar badge y lista tras breve pausa
            setTimeout(() => fetchNotifications(), 1800);
        } else {
            if (actionsEl) actionsEl.innerHTML = `<span class="text-xs text-red-400">${escapeHtml(data.message || 'Error al aceptar.')}</span>`;
        }
    } catch {
        if (actionsEl) actionsEl.innerHTML = `<span class="text-xs text-red-400">Error de conexión.</span>`;
    }
};

/** Rechaza la solicitud desde el dropdown de notificaciones */
window.friendNotif_reject = async function(e, notifId, requestId) {
    e.preventDefault();
    e.stopPropagation();

    const token     = localStorage.getItem('token');
    const actionsEl = document.getElementById(`notif-actions-${notifId}`);

    if (actionsEl) {
        actionsEl.innerHTML = `<span class="text-xs text-gray-400 flex items-center gap-1">
            <svg class="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"/>
                <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
            </svg> Procesando…</span>`;
    }

    try {
        const [rejectRes] = await Promise.all([
            fetch(`/api/friends/reject/${requestId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            }),
            fetch(`/api/notifications/${notifId}/read`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            })
        ]);

        const data = await rejectRes.json();
        const notifEl = document.getElementById(`notif-${notifId}`);

        if (data.success) {
            if (actionsEl) {
                actionsEl.innerHTML = `<span class="text-xs text-gray-400 flex items-center gap-1">
                    <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/>
                    </svg> Solicitud rechazada.</span>`;
            }
            if (notifEl) notifEl.classList.remove('bg-primary/5', 'border-l-4', 'border-primary', 'font-medium');
            setTimeout(() => fetchNotifications(), 1800);
        } else {
            if (actionsEl) actionsEl.innerHTML = `<span class="text-xs text-red-400">${escapeHtml(data.message || 'Error al rechazar.')}</span>`;
        }
    } catch {
        if (actionsEl) actionsEl.innerHTML = `<span class="text-xs text-red-400">Error de conexión.</span>`;
    }
};

// Actualizar la interfaz (conteo y lista)
function updateNotificationUI(notifications) {
    const badge = document.getElementById('notification-badge');
    const list = document.getElementById('notifications-list');
    
    const unreadCount = notifications.filter(n => !n.is_read).length;

    // Actualizar badge
    if (badge) {
        if (unreadCount > 0) {
            badge.textContent = unreadCount;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }

    // Actualizar lista
    if (list) {
        if (notifications.length === 0) {
            list.innerHTML = `
                <div class="px-6 py-8 text-center text-gray-500 dark:text-gray-400">
                    <p class="text-sm">No tienes notificaciones</p>
                </div>
            `;
            return;
        }

        list.innerHTML = notifications.map(n => {
            const avatar = n.sender_profile_image || window.defaultAvatar(n.sender_username);
            const readClass = n.is_read ? 'opacity-60 hover:opacity-100' : 'bg-primary/5 border-l-4 border-primary font-medium';
            const msg = getNotificationMessage(n);
            const time = timeAgo(n.created_at);

            // ── Solicitud de amistad: card especial con botones Aceptar/Rechazar ──
            if (n.type === 'friend_request' && !n.is_read) {
                return `
                <div id="notif-${n.id}" class="px-6 py-4 ${readClass} flex gap-4 items-start">
                    <a href="profile.html?id=${n.sender_id}"
                       onclick="friendNotif_markRead(event, ${n.id})"
                       class="shrink-0">
                        <img src="${escapeHtml(avatar)}" alt="${escapeHtml(n.sender_username)}"
                             class="w-10 h-10 rounded-2xl object-cover border border-white/10 hover:ring-2 hover:ring-primary/50 transition">
                    </a>
                    <div class="flex flex-col gap-1.5 min-w-0 flex-1">
                        <a href="profile.html?id=${n.sender_id}"
                           onclick="friendNotif_markRead(event, ${n.id})"
                           class="text-sm text-gray-800 dark:text-gray-200 leading-tight break-words hover:text-primary transition">
                            ${msg}
                        </a>
                        <span class="text-[11px] text-gray-400">${time}</span>
                        <div class="flex gap-2 mt-1" id="notif-actions-${n.id}">
                            <button onclick="friendNotif_accept(event, ${n.id}, ${jsArg(n.reference_id)}, ${n.sender_id})"
                                class="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold
                                       bg-primary text-black hover:bg-primary-dark
                                       transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5">
                                <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/>
                                </svg>
                                Aceptar
                            </button>
                            <button onclick="friendNotif_reject(event, ${n.id}, ${jsArg(n.reference_id)})"
                                class="flex-1 py-1.5 px-3 rounded-xl text-xs font-bold
                                       border border-red-500/30 text-red-400
                                       hover:bg-red-500/10 transition-all duration-150 cursor-pointer
                                       flex items-center justify-center gap-1.5">
                                <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12"/>
                                </svg>
                                Rechazar
                            </button>
                        </div>
                    </div>
                </div>`;
            }

            // ── Resto de notificaciones — comportamiento original ──────────────
            return `
                <a href="#" onclick="handleNotificationClick(event, ${n.id}, ${jsArg(n.type)}, ${jsArg(n.reference_id)}, ${n.sender_id})" class="block px-6 py-4 transition hover:bg-gray-100 dark:hover:bg-slate-800 ${readClass} flex gap-4 items-start">
                    <img src="${escapeHtml(avatar)}" alt="${escapeHtml(n.sender_username)}" class="w-10 h-10 rounded-2xl object-cover border border-white/10 shrink-0">
                    <div class="flex flex-col gap-0.5 min-w-0">
                        <p class="text-sm text-gray-800 dark:text-gray-200 leading-tight break-words">${msg}</p>
                        <span class="text-[11px] text-gray-400">${time}</span>
                    </div>
                </a>
            `;
        }).join('');
    }
}

// Auxiliar de tiempo
function timeAgo(dateString) {
    const now = new Date();
    const past = new Date(dateString);
    const ms = now - past;
    const sec = Math.floor(ms / 1000);
    const min = Math.floor(sec / 60);
    const hr = Math.floor(min / 60);
    const day = Math.floor(hr / 24);

    if (day > 0) return `hace ${day} d`;
    if (hr > 0) return `hace ${hr} h`;
    if (min > 0) return `hace ${min} m`;
    return 'hace unos instantes';
}

document.addEventListener('click', (e) => {
    const dropdown = document.getElementById('user-dropdown');
    if (dropdown && !e.target.closest('.group')) {
        dropdown.classList.add('hidden');
    }
    const bellDropdown = document.getElementById('notification-dropdown');
    if (bellDropdown && !e.target.closest('#bell-container')) {
        bellDropdown.classList.add('hidden');
    }
});

// DOMContentLoaded moved to end of file

// Cache del lado del cliente para evitar peticiones redundantes al cambiar de categoría
const _explorerCache = {};

async function loadGames(category = 'popular') {
    const container = document.getElementById('games-container');
    if (!container) return;

    // Actualizar título del selector
    const select = document.getElementById('game-explorer-select');
    if (select) {
        const h2 = container.closest('section')?.querySelector('h2');
        if (h2) h2.textContent = select.options[select.selectedIndex].text;
    }

    // Mostrar skeleton mientras carga
    const SKELETON_COUNT = 10;
    container.innerHTML = Array.from({ length: SKELETON_COUNT }).map(() => `
        <div class="animate-pulse flex flex-col bg-[#0f0f0f] rounded-2xl overflow-hidden border border-white/5">
            <div class="w-full aspect-[16/10] sm:aspect-[3/4] bg-gray-800"></div>
            <div class="p-5 flex flex-col gap-3">
                <div class="h-5 bg-gray-700 rounded w-4/5"></div>
                <div class="h-4 bg-gray-700 rounded w-3/5"></div>
            </div>
        </div>
    `).join('');

    try {
        // Usar caché del cliente (5 min TTL)
        const currency = getCurrency();
        const cacheKey = `${category}:${currency}`;
        const cached = _explorerCache[cacheKey];
        let games;

        if (cached && Date.now() < cached.expiresAt) {
            games = cached.games;
        } else {
            // Todas las categorías usan /discover/:category (el backend también maneja "popular")
            const endpoint = `/api/games/discover/${category}?currency=${encodeURIComponent(currency)}`;
            const response = await fetch(endpoint);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();

            if (!data.success) throw new Error(data.message || 'Error desconocido');
            games = data.games || [];

            _explorerCache[cacheKey] = { games, expiresAt: Date.now() + 5 * 60 * 1000 };
        }

        container.innerHTML = '';

        // Mensaje especial si no hay datos (ej. descuentos sin resultados)
        if (!games.length) {
            container.innerHTML = `
                <div class="col-span-full flex flex-col items-center justify-center py-16 text-center gap-4">
                    <span class="text-5xl">🔍</span>
                    <p class="text-gray-400 text-lg font-semibold">No hay datos disponibles para esta categoría en este momento.</p>
                    <p class="text-gray-500 text-sm">Inténtalo de nuevo más tarde.</p>
                </div>`;
            return;
        }

        games.forEach(game => {
            if (!game || !game.id || !game.name) return;

            const rating   = (game.rating != null && game.rating > 0) ? Number(game.rating).toFixed(2) : null;
            const ratingDisplay = rating ?? 'Sin valoraciones';
            const released = game.released || '';
            const releaseDate = released
                ? new Date(released).toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' })
                : 'Por anunciar';
            const safeName = game.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            const image    = game.background_image || '';

            // Badge de descuento (solo categoría "discount")
            const discount = game._discount;
            const discountBadge = discount
                ? `<div class="absolute top-4 left-4 bg-green-500 text-black text-xs font-black px-2 py-1 rounded-lg shadow-lg">-${discount.savings}%</div>`
                : '';

            // Precio en la moneda elegida (oferta, precio normal o "Gratis")
            const priceBlock = priceHtml(game);

            // Imagen con fallback — fondo desenfocado + portada completa (contain)
            const imgHtml = image
                ? `<div class="absolute inset-0 bg-cover bg-center scale-110 blur-sm opacity-60 brightness-50"
                          style="background-image:url('${escapeHtml(image)}')" aria-hidden="true"></div>
                   <img src="${escapeHtml(image)}" alt="${escapeHtml(game.name)}"
                        class="relative w-full h-full object-contain transition-transform duration-500 group-hover:scale-105 drop-shadow-[0_2px_16px_rgba(0,0,0,0.7)]"
                        onerror="this.style.display='none'">`
                : `<div class="w-full h-full flex items-center justify-center text-gray-600 text-xs">Sin imagen</div>`;

            container.innerHTML += `
                <div onclick="window.location.href='game-details.html?id=${game.id}'"
                     class="group cursor-pointer relative flex flex-col bg-[#0f0f0f] text-white rounded-2xl overflow-hidden shadow-lg border border-white/5 transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl hover:shadow-primary/20">

                    <div class="relative w-full aspect-[16/10] sm:aspect-[3/4] overflow-hidden bg-gray-900">
                        ${imgHtml}
                        <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                        ${discountBadge}
                        <div class="absolute top-4 right-4 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 flex items-center gap-1.5 shadow-lg">
                            <span class="text-amber-400 text-sm">${rating ? '★' : ''}</span>
                            <span class="text-white font-bold text-sm">${ratingDisplay}</span>
                        </div>
                    </div>

                    <div class="p-5 flex flex-col flex-grow">
                        <h2 class="text-xl font-bold mb-2 line-clamp-1 text-white" title="${escapeHtml(game.name)}">${escapeHtml(game.name)}</h2>
                        ${positiveReviewsHtml(game)}

                        <div class="mt-auto flex items-center justify-between">
                            <div class="flex flex-col">
                                <span class="text-xs text-gray-400 uppercase tracking-wider font-semibold">
                                    ${category === 'upcoming' ? 'Sale el' : 'Lanzamiento'}
                                </span>
                                <span class="text-sm text-gray-300">${releaseDate}</span>
                                ${priceBlock}
                            </div>
                            <button id="add-btn-${game.id}"
                                onclick="event.stopPropagation(); addToMyList(${game.id}, ${jsArg(game.name)}, ${jsArg(image)}, ${jsArg(rating ?? '')}, ${jsArg(released)})"
                                class="w-10 h-10 rounded-full bg-gray-800 flex items-center justify-center text-gray-300 hover:bg-primary hover:text-black transition-all duration-300 cursor-pointer">
                                <svg id="add-icon-${game.id}" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" class="w-5 h-5">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                                </svg>
                            </button>
                        </div>

                        <div class="mt-4 pt-4 border-t border-white/5 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 text-xs font-bold">
                            <span class="text-primary hover:underline whitespace-nowrap">Ver detalle →</span>
                            ${steamBuyLinkHtml(game)}
                        </div>
                    </div>
                </div>
            `;
        });

        if (typeof updateAddButtonsState === 'function') {
            updateAddButtonsState();
        }

    } catch (error) {
        console.error('Error loading games [' + category + ']:', error);
        container.innerHTML = `
            <div class="col-span-full flex flex-col items-center justify-center py-16 text-center gap-4">
                <span class="text-5xl">⚠️</span>
                <p class="text-gray-400 text-lg font-semibold">Error cargando los juegos.</p>
                <p class="text-gray-500 text-sm">Verifica tu conexión o inténtalo de nuevo.</p>
                <button onclick="loadGames('${category}')"
                    class="mt-2 px-5 py-2 bg-primary text-white rounded-xl text-sm font-bold hover:opacity-90 transition">
                    Reintentar
                </button>
            </div>`;
    }
}

// ==========================================
// MI LISTA DE JUEGOS LOGIC
// ==========================================

function getMyList() {
    return JSON.parse(localStorage.getItem('myGameList')) || [];
}

function saveMyList(list) {
    localStorage.setItem('myGameList', JSON.stringify(list));
}

// Sincronizar favoritos del usuario desde la BD en SQL Server
window.syncMyList = async function() {
    if (window.isPublicProfileView) return;
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    const token = localStorage.getItem('token');
    
    if (!isLoggedIn || !token) {
        saveMyList([]);
        renderMyList();
        if (typeof updateAddButtonsState === 'function') {
            updateAddButtonsState();
        }
        return;
    }
    
    try {
        const response = await fetch('/api/user-games', {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        
        if (response.status === 401) {
            localStorage.clear();
            if (window.showAlert) window.showAlert("Tu sesión ha expirado. Por favor inicia sesión de nuevo.");
            window.location.href = 'login.html';
            return;
        }
        
        const data = await response.json();
        if (data.success && data.games) {
            const mappedList = data.games.map(g => ({
                id: g.game_id.toString(),
                name: g.game_name,
                image: g.game_image,
                rating: g.rating,
                released: g.released
            }));
            saveMyList(mappedList);
            renderMyList();
            if (typeof updateAddButtonsState === 'function') {
                updateAddButtonsState();
            }
        }
    } catch (error) {
        console.error("Error syncing list with database:", error);
    }
};

function renderMyList() {
    if (window.isPublicProfileView) return;
    const list = getMyList();
    const section = document.getElementById('my-list-section');
    const container = document.getElementById('my-list-container');
    
    if (!section || !container) return;

    if (list.length === 0) {
        section.classList.remove('opacity-100', 'translate-y-0');
        section.classList.add('opacity-0', '-translate-y-4');
        setTimeout(() => section.classList.add('hidden'), 500);
        return;
    }

    section.classList.remove('hidden');
    void section.offsetWidth;
    section.classList.remove('opacity-0', '-translate-y-4');
    section.classList.add('opacity-100', 'translate-y-0');

    container.innerHTML = list.map(game => {
        const releaseDate = game.released 
            ? new Date(game.released).toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' })
            : 'N/A';
        return `
            <div id="mylist-card-${escapeHtml(game.id)}" onclick="window.location.href='game-details.html?id='+encodeURIComponent(${jsArg(game.id)})" class="group cursor-pointer relative flex flex-col bg-[#0f0f0f] text-white rounded-2xl overflow-hidden shadow-lg border border-white/5 transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl hover:shadow-primary/30">
                <div class="relative w-full aspect-[16/10] sm:aspect-[3/4] overflow-hidden bg-gray-900">
                    <div class="absolute inset-0 bg-cover bg-center scale-110 blur-sm opacity-60 brightness-50"
                         style="background-image:url('${escapeHtml(game.image)}')" aria-hidden="true"></div>
                    <img src="${escapeHtml(game.image)}" alt="${escapeHtml(game.name)}" class="relative w-full h-full object-contain transition-transform duration-500 group-hover:scale-105 drop-shadow-[0_2px_16px_rgba(0,0,0,0.7)]">
                    <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                    <div class="absolute top-4 right-4 bg-black/70 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/10 flex items-center gap-1.5 shadow-lg">
                        <span class="text-amber-400 text-sm">★</span>
                        <span class="text-white font-bold text-sm">${escapeHtml(game.rating)}</span>
                    </div>
                </div>
                <div class="p-5 flex flex-col flex-grow">
                    <h2 class="text-xl font-bold mb-2 line-clamp-1 text-white" title="${escapeHtml(game.name)}">${escapeHtml(game.name)}</h2>
                    <div class="mt-auto flex items-center justify-between">
                        <div class="flex flex-col">
                            <span class="text-xs text-gray-400 uppercase tracking-wider font-semibold">Lanzamiento</span>
                            <span class="text-sm text-gray-300">${releaseDate}</span>
                        </div>
                        <button onclick="event.stopPropagation(); removeFromMyList(${jsArg(game.id)})" class="w-10 h-10 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center hover:bg-red-500 hover:text-white transition-all duration-300 hover:shadow-[0_0_15px_rgba(239,68,68,0.4)] cursor-pointer" title="Eliminar de mi lista">
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor" class="w-5 h-5">
                                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

window.addToMyList = async function(id, name, image, rating, released) {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    const token = localStorage.getItem('token');
    
    if (!isLoggedIn || !token) {
        if (window.showAlert) window.showAlert("Inicia sesión para añadir juegos a tu perfil.");
        else alert("Inicia sesión para añadir juegos a tu perfil.");
        return;
    }

    try {
        const response = await fetch('/api/user-games', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                game_id: id.toString(),
                game_name: name,
                game_image: image,
                rating: parseFloat(rating) || 0,
                released: released || new Date().toISOString().split('T')[0]
            })
        });

        if (response.status === 401) {
            localStorage.clear();
            if (window.showAlert) window.showAlert("Sesión expirada. Por favor vuelve a iniciar sesión.");
            window.location.href = 'login.html';
            return;
        }

        const data = await response.json();

        if (data.success) {
            let list = getMyList();
            const exists = list.find(g => g.id.toString() === id.toString());
            if (!exists) {
                list.push({ id: id.toString(), name, image, rating, released });
                saveMyList(list);
            }
            
            if (window.showAlert) window.showAlert(`¡Se ha añadido "${name}" a tu biblioteca!`);
            else alert(`¡Se ha añadido "${name}" a tu biblioteca!`);

            renderMyList();
            if (typeof updateAddButtonsState === 'function') {
                updateAddButtonsState();
            }
        } else {
            if (window.showAlert) window.showAlert(data.message || "Error al añadir el juego");
            else alert(data.message || "Error al añadir el juego");
        }
    } catch (error) {
        console.error("Error adding game to SQL:", error);
        if (window.showAlert) window.showAlert("Error conectando al servidor");
    }
};

window.removeFromMyList = async function(id) {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    const token = localStorage.getItem('token');
    
    if (!isLoggedIn || !token) return;

    try {
        const card = document.getElementById(`mylist-card-${id}`);
        if (card) {
            card.classList.add('opacity-0', 'scale-95');
        }
        
        const response = await fetch(`/api/user-games/${id}`, {
            method: 'DELETE',
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });

        const data = await response.json();

        if (data.success) {
            let list = getMyList();
            list = list.filter(g => g.id.toString() !== id.toString());
            saveMyList(list);
            
            if (window.showAlert) window.showAlert("Juego eliminado de tu biblioteca");
            
            renderMyList();
            if (typeof updateAddButtonsState === 'function') {
                updateAddButtonsState();
            }
        } else {
            if (window.showAlert) window.showAlert(data.message || "Error al eliminar el juego");
            renderMyList();
        }
    } catch (error) {
        console.error("Error removing game from SQL:", error);
        renderMyList();
    }
};

window.updateAddButtonsState = function() {
    const list = getMyList();
    const buttons = document.querySelectorAll('[id^="add-btn-"]');
    
    buttons.forEach(btn => {
        if (btn.id === 'add-btn-details') return;
        const id = btn.id.replace('add-btn-', '');
        const icon = document.getElementById(`add-icon-${id}`);
        if (!icon) return;

        const gameInList = list.find(g => g.id.toString() === id.toString());
        
        if (gameInList) {
            icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />';
            icon.classList.add('text-green-400', 'scale-125');
            btn.className = "w-10 h-10 rounded-full bg-primary/10 border-2 border-primary text-green-400 flex items-center justify-center transition-all duration-300 shadow-[0_0_15px_rgb(var(--primary-rgb) / 0.5)] cursor-pointer hover:bg-red-500/20 hover:text-red-500 hover:border-red-500";
            btn.title = "Eliminar de mi lista";
            btn.setAttribute('onclick', `event.stopPropagation(); removeFromMyList(${JSON.stringify(String(id))})`);
        } else {
            icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />';
            icon.classList.remove('text-green-400', 'scale-125');
            btn.className = "w-10 h-10 rounded-full bg-gray-800 flex items-center justify-center text-gray-300 hover:bg-primary hover:text-black transition-all duration-300 cursor-pointer";
            btn.title = "Añadir a mi lista";
            
            const card = btn.closest('[onclick*="game-details.html"]');
            let name = "Juego";
            let image = "";
            let rating = "0";
            let released = "";
            
            if (card) {
                const imgElem = card.querySelector('img');
                const titleElem = card.querySelector('h2') || card.querySelector('h3');
                const ratingElem = card.querySelector('.text-white.font-bold') || card.querySelector('span.text-white');
                
                if (imgElem) image = imgElem.src;
                if (titleElem) name = titleElem.textContent;
                if (ratingElem) {
                    const ratingMatch = ratingElem.textContent.match(/[\d.]+/);
                    if (ratingMatch) rating = ratingMatch[0];
                }
            }
            const safeName = name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            btn.setAttribute('onclick', `event.stopPropagation(); addToMyList(${[id, name, image, rating, released].map(v => JSON.stringify(String(v ?? ''))).join(', ')})`);
        }
    });

    // También actualizar botón de detalles en game-details.html si existe
    const detailsBtn = document.getElementById('add-btn-details');
    if (detailsBtn) {
        const urlParams = new URLSearchParams(window.location.search);
        const gameId = urlParams.get('id');
        if (gameId) {
            const gameInList = list.find(g => g.id.toString() === gameId.toString());
            if (gameInList) {
                detailsBtn.className = "px-4 py-2 rounded-xl bg-green-500/20 text-green-400 border border-green-500/30 transition-all duration-300 font-bold text-sm flex items-center gap-2 cursor-pointer hover:bg-red-500/20 hover:text-red-500 hover:border-red-500 shadow-md";
                detailsBtn.innerHTML = `
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor" class="w-4 h-4 text-green-400">
                        <path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                    </svg>
                    <span>En biblioteca</span>
                `;
                detailsBtn.setAttribute('onclick', `event.stopPropagation(); removeFromMyList(${JSON.stringify(String(gameId))})`);
            } else {
                detailsBtn.className = "px-4 py-2 rounded-xl bg-gray-800 hover:bg-primary hover:text-black text-gray-200 transition-all duration-300 font-bold text-sm flex items-center gap-2 cursor-pointer border border-transparent shadow-md";
                detailsBtn.innerHTML = `
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor" class="w-4 h-4">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    <span>Añadir a biblioteca</span>
                `;
                
                const name = document.getElementById('game-title') ? document.getElementById('game-title').textContent : 'Juego';
                const imgElem = document.getElementById('game-poster');
                const image = imgElem ? imgElem.src : '';
                const ratingElem = document.getElementById('game-rating');
                const rating = ratingElem ? ratingElem.textContent : '0.0';
                
                const safeName = name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
                detailsBtn.setAttribute('onclick', `event.stopPropagation(); addToMyList(${[gameId, name, image, rating, ''].map(v => JSON.stringify(String(v ?? ''))).join(', ')})`);
            }
        }
    }
};

// ==========================================
// SISTEMA DE MODAL DINÁMICO DE DETALLES
// ==========================================

function createGameModal() {
    let overlay = document.getElementById('game-modal-overlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'game-modal-overlay';
    overlay.className = 'fixed inset-0 z-[100] flex items-center justify-center bg-black/85 backdrop-blur-md opacity-0 pointer-events-none transition-opacity duration-300';
    
    overlay.innerHTML = `
        <div id="game-modal-content" class="relative w-full max-w-4xl max-h-[90vh] overflow-hidden bg-[#0a0a0a] text-white rounded-3xl border border-white/10 shadow-[0_0_50px_rgb(var(--primary-rgb) / 0.25)] scale-95 translate-y-4 transition-all duration-300 flex flex-col mx-4 animate-fadeIn">
            <!-- Banner superior / Cabecera -->
            <div class="relative w-full h-[220px] md:h-[300px] overflow-hidden flex-shrink-0">
                <img id="modal-banner-img" src="" alt="Banner" class="w-full h-full object-cover">
                <div class="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/40 to-transparent"></div>
                
                <!-- Botón de Cerrar (X) -->
                <button onclick="closeGameModal()" class="absolute top-6 right-6 w-10 h-10 rounded-full bg-black/60 hover:bg-primary hover:text-black text-white flex items-center justify-center border border-white/10 transition duration-300 cursor-pointer">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"></path>
                    </svg>
                </button>
                
                <!-- Contenido encima del banner -->
                <div class="absolute bottom-6 left-8 right-8">
                    <div class="flex flex-wrap gap-2 mb-2" id="modal-top-genres"></div>
                    <h1 id="modal-game-title" class="text-3xl md:text-5xl font-black text-white tracking-tight drop-shadow-lg leading-tight"></h1>
                </div>
            </div>

            <!-- Contenido principal con scroll -->
            <div class="flex-grow overflow-y-auto p-8 custom-scrollbar">
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <!-- Columna Izquierda (Descripción y Trailer) -->
                    <div class="lg:col-span-2 space-y-6">
                        <div>
                            <h3 class="text-xs uppercase tracking-wider text-primary font-bold mb-3">Sobre el juego</h3>
                            <div id="modal-game-description" class="text-gray-300 leading-relaxed text-base space-y-4 max-h-[350px] overflow-y-auto pr-2 custom-scrollbar"></div>
                        </div>

                        <!-- Trailer / Clip Container -->
                        <div id="modal-trailer-container" class="hidden space-y-3">
                            <h3 class="text-xs uppercase tracking-wider text-primary font-bold">Tráiler Oficial</h3>
                            <div class="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-white/5 shadow-inner">
                                <video id="modal-video" controls class="w-full h-full object-cover"></video>
                            </div>
                        </div>
                    </div>

                    <!-- Columna Derecha (Metadata) -->
                    <div class="space-y-6 bg-[#111] p-6 rounded-2xl border border-white/5 h-fit shadow-md">
                        <div class="grid grid-cols-2 gap-4">
                            <div>
                                <span class="block text-xs uppercase tracking-wider text-gray-400 font-semibold mb-1">Lanzamiento</span>
                                <span id="modal-release-date" class="text-sm font-medium text-white"></span>
                            </div>
                            <div>
                                <span class="block text-xs uppercase tracking-wider text-gray-400 font-semibold mb-1">Valoración</span>
                                <div class="flex items-center gap-1.5">
                                    <span class="text-amber-400 text-sm">★</span>
                                    <span id="modal-rating" class="text-sm font-bold text-white"></span>
                                </div>
                            </div>
                        </div>

                        <hr class="border-white/10">

                        <!-- Plataformas -->
                        <div>
                            <span class="block text-xs uppercase tracking-wider text-gray-400 font-semibold mb-2">Plataformas</span>
                            <div id="modal-platforms" class="flex flex-wrap gap-1.5"></div>
                        </div>

                        <!-- Géneros -->
                        <div>
                            <span class="block text-xs uppercase tracking-wider text-gray-400 font-semibold mb-2">Géneros</span>
                            <div id="modal-genres" class="flex flex-wrap gap-1.5"></div>
                        </div>

                        <!-- Tags -->
                        <div>
                            <span class="block text-xs uppercase tracking-wider text-gray-400 font-semibold mb-2">Etiquetas</span>
                            <div id="modal-tags" class="flex flex-wrap gap-1"></div>
                        </div>

                        <hr class="border-white/10">

                        <!-- Botón de Favoritos -->
                        <button id="modal-fav-btn" class="w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition duration-300 shadow-lg cursor-pointer"></button>

                        <!-- Enlace de compra en Steam -->
                        <a id="modal-steam-btn" href="#" target="_blank" rel="noopener noreferrer"
                           class="hidden w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition duration-300 bg-[#1b2838] hover:bg-[#2a475e] text-[#c7d5e0] hover:text-white border border-[#66c0f4]/30"></a>
                    </div>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
            closeGameModal();
        }
    });

    return overlay;
}

function renderModalSkeleton() {
    document.getElementById('modal-banner-img').src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect width="100" height="100" fill="%23141414"/></svg>';
    document.getElementById('modal-top-genres').innerHTML = `
        <div class="h-5 w-16 bg-white/10 rounded-full animate-pulse"></div>
        <div class="h-5 w-20 bg-white/10 rounded-full animate-pulse"></div>
    `;
    document.getElementById('modal-game-title').innerHTML = `
        <div class="h-10 w-2/3 bg-white/10 rounded-xl animate-pulse"></div>
    `;
    document.getElementById('modal-game-description').innerHTML = `
        <div class="space-y-3 animate-pulse">
            <div class="h-4 bg-white/10 rounded-md w-full"></div>
            <div class="h-4 bg-white/10 rounded-md w-11/12"></div>
            <div class="h-4 bg-white/10 rounded-md w-10/12"></div>
            <div class="h-4 bg-white/10 rounded-md w-full"></div>
            <div class="h-4 bg-white/10 rounded-md w-9/12"></div>
        </div>
    `;
    document.getElementById('modal-trailer-container').classList.add('hidden');
    document.getElementById('modal-release-date').innerHTML = `<div class="h-4 w-20 bg-white/10 rounded-md animate-pulse"></div>`;
    document.getElementById('modal-rating').innerHTML = `<div class="h-4 w-12 bg-white/10 rounded-md animate-pulse"></div>`;
    
    document.getElementById('modal-platforms').innerHTML = `
        <div class="h-6 w-14 bg-white/10 rounded-lg animate-pulse"></div>
        <div class="h-6 w-16 bg-white/10 rounded-lg animate-pulse"></div>
    `;
    document.getElementById('modal-genres').innerHTML = `
        <div class="h-6 w-16 bg-white/10 rounded-lg animate-pulse"></div>
        <div class="h-6 w-20 bg-white/10 rounded-lg animate-pulse"></div>
    `;
    document.getElementById('modal-tags').innerHTML = `
        <div class="h-5 w-12 bg-white/10 rounded-md animate-pulse"></div>
        <div class="h-5 w-14 bg-white/10 rounded-md animate-pulse"></div>
        <div class="h-5 w-16 bg-white/10 rounded-md animate-pulse"></div>
    `;
    
    const favBtn = document.getElementById('modal-fav-btn');
    favBtn.className = 'w-full py-4 rounded-xl bg-white/10 animate-pulse text-transparent cursor-wait';
    favBtn.innerHTML = 'Cargando...';

    const steamBtn = document.getElementById('modal-steam-btn');
    if (steamBtn) steamBtn.classList.add('hidden');
}

function renderModalData(game) {
    document.getElementById('modal-banner-img').src = game.background_image || '';
    window.setSteamButton(document.getElementById('modal-steam-btn'), game);
    
    const topGenresHtml = (game.genres || []).slice(0, 2).map(g => `
        <span class="text-xs font-bold uppercase px-3 py-1 rounded-full bg-primary/20 text-primary border border-primary/20 backdrop-blur-sm shadow-sm">${escapeHtml(g.name)}</span>
    `).join('');
    document.getElementById('modal-top-genres').innerHTML = topGenresHtml;
    
    document.getElementById('modal-game-title').textContent = game.name;
    
    let descHtml = game.description || game.description_raw || '<p class="text-gray-400">Sin descripción disponible.</p>';
    document.getElementById('modal-game-description').innerHTML = descHtml;
    
    const trailerContainer = document.getElementById('modal-trailer-container');
    const video = document.getElementById('modal-video');
    
    if (game.clip && game.clip.clip) {
        trailerContainer.classList.remove('hidden');
        video.setAttribute('poster', game.clip.preview || game.background_image_additional || game.background_image || '');
        window.setVideoSource(video, game.clip.clip);
    } else {
        trailerContainer.classList.add('hidden');
        window.setVideoSource(video, '');
    }
    
    const releaseDate = game.released 
        ? new Date(game.released).toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric' })
        : 'N/A';
    document.getElementById('modal-release-date').textContent = releaseDate;
    
    document.getElementById('modal-rating').textContent = (game.rating != null && game.rating > 0)
        ? Number(game.rating).toFixed(2)
        : 'Sin valoraciones';
    
    const platformsHtml = (game.platforms || []).map(p => `
        <span class="text-xs px-2.5 py-1.5 rounded-lg bg-white/10 dark:bg-white/[0.04] text-gray-300 font-medium border border-white/5">${escapeHtml(p.platform.name)}</span>
    `).join('');
    document.getElementById('modal-platforms').innerHTML = platformsHtml || '<span class="text-xs text-gray-400">N/A</span>';
    
    const genresHtml = (game.genres || []).map(g => `
        <span class="text-xs px-2.5 py-1.5 rounded-lg bg-primary/10 text-primary font-bold border border-primary/10 shadow-sm shadow-primary/5">${escapeHtml(g.name)}</span>
    `).join('');
    document.getElementById('modal-genres').innerHTML = genresHtml || '<span class="text-xs text-gray-400">N/A</span>';
    
    const tagsHtml = (game.tags || []).slice(0, 6).map(t => `
        <span class="text-[11px] px-2 py-0.5 rounded-md bg-white/5 text-gray-400 border border-white/5 hover:text-white transition duration-300">${escapeHtml(t.name)}</span>
    `).join('');
    document.getElementById('modal-tags').innerHTML = tagsHtml || '<span class="text-xs text-gray-400">N/A</span>';
    
    updateFavoriteButton(game);
}

function updateFavoriteButton(game) {
    const favBtn = document.getElementById('modal-fav-btn');
    if (!favBtn) return;
    
    const list = getMyList();
    const isFavorite = list.some(fav => fav.id.toString() === game.id.toString());
    
    if (isFavorite) {
        favBtn.className = 'w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition duration-300 shadow-lg bg-red-600/20 hover:bg-red-600/30 text-red-500 border border-red-500/30 hover:border-red-500/50 shadow-red-500/5 cursor-pointer';
        favBtn.innerHTML = `
            <svg class="w-5 h-5 fill-current" viewBox="0 0 24 24">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
            </svg>
            Quitar de Biblioteca
        `;
        favBtn.onclick = async () => {
            await removeFromMyList(game.id.toString());
            updateFavoriteButton(game);
        };
    } else {
        favBtn.className = 'w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 transition duration-300 shadow-lg bg-primary hover:bg-primary-dark text-black shadow-primary/10 cursor-pointer';
        favBtn.innerHTML = `
            <svg class="w-5 h-5 fill-none stroke-current stroke-[2.5]" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
            </svg>
            Añadir a Biblioteca
        `;
        favBtn.onclick = async () => {
            const name = game.name || 'Juego';
            const img = game.background_image || '';
            const rating = game.rating || 0;
            const released = game.released || '';
            await addToMyList(game.id, name, img, rating, released);
            updateFavoriteButton(game);
        };
    }
}

window.openGameModal = async function(gameId) {
    const idStr = String(gameId);

    // ── Juegos de Steam: no tienen ID de RAWG, usar datos locales ──────────
    if (idStr.startsWith('steam_')) {
        const appId = idStr.replace('steam_', '');
        const list  = getMyList();
        const local = list.find(g => g.id === idStr || g.id === gameId.toString());

        const overlay = createGameModal();
        const content = document.getElementById('game-modal-content');
        overlay.classList.remove('pointer-events-none', 'opacity-0');
        overlay.classList.add('opacity-100');
        content.classList.remove('scale-95', 'translate-y-4');
        content.classList.add('scale-100', 'translate-y-0');
        document.body.classList.add('overflow-hidden');

        renderModalSkeleton();

        const name    = local?.name  || 'Juego de Steam';
        const image   = local?.image || `https://cdn.akamai.steamstatic.com/steam/apps/${appId}/header.jpg`;
        const hours   = local?.rating || 0;
        const storeUrl = `https://store.steampowered.com/app/${appId}/`;

        // Sintetizar un objeto compatible con renderModalData
        const syntheticGame = {
            id:               idStr,
            name:             name,
            background_image: image,
            description:      `<p class="text-gray-300">Este juego proviene de tu biblioteca de Steam.</p>
                               <p class="text-gray-400 mt-2">Tiempo jugado registrado: <strong class="text-white">${hours > 0 ? hours + ' h' : 'Sin datos'}</strong></p>
                               <a href="${storeUrl}" target="_blank" rel="noopener"
                                  class="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-xl bg-[#1b2838] border border-[#4c6b22]/40 text-white hover:bg-[#2a475e] transition font-semibold text-sm">
                                  <svg class="w-4 h-4 fill-current" viewBox="0 0 24 24"><path d="M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0zM7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25 1.297.539 2.793-.076 3.332-1.375.263-.63.264-1.319.005-1.949s-.75-1.121-1.377-1.383c-.624-.26-1.29-.249-1.878-.03l1.523.63c.956.4 1.409 1.497 1.009 2.452-.397.957-1.497 1.41-2.454 1.015zm11.415-9.303c0-1.662-1.353-3.015-3.015-3.015-1.665 0-3.015 1.353-3.015 3.015 0 1.665 1.35 3.015 3.015 3.015 1.663 0 3.015-1.35 3.015-3.015zm-5.273.005c0-1.252 1.013-2.266 2.265-2.266 1.249 0 2.266 1.014 2.266 2.266 0 1.251-1.017 2.265-2.266 2.265-1.252 0-2.265-1.014-2.265-2.265z"/></svg>
                                  Ver en Steam Store
                               </a>`,
            rating:           0,
            released:         local?.released || null,
            genres:           [],
            platforms:        [{ platform: { name: 'PC (Steam)' } }],
            tags:             [],
        };

        renderModalData(syntheticGame);
        return;
    }

    // ── Juegos normales de RAWG ─────────────────────────────────────────────
    const overlay = createGameModal();
    const content = document.getElementById('game-modal-content');
    
    overlay.classList.remove('pointer-events-none', 'opacity-0');
    overlay.classList.add('opacity-100');
    
    content.classList.remove('scale-95', 'translate-y-4');
    content.classList.add('scale-100', 'translate-y-0');
    
    document.body.classList.add('overflow-hidden');
    
    renderModalSkeleton();
    
    try {
        const response = await fetch(`/api/games/${encodeURIComponent(gameId)}`);
        const data = await response.json();
        if (!response.ok || !data.success || !data.game) {
            throw new Error(data.message || `Error HTTP ${response.status}`);
        }

        renderModalData(data.game);
        
    } catch (error) {
        console.error("Error fetching game details:", error);
        document.getElementById('modal-game-description').innerHTML = `
            <div class="text-center py-8">
                <p class="text-red-500 font-bold mb-2">Error al cargar la información del juego.</p>
                <button onclick="openGameModal(${gameId})" class="btn-primary px-4 py-2 text-sm cursor-pointer">Reintentar</button>
            </div>
        `;
    }
};

window.closeGameModal = function() {
    const overlay = document.getElementById('game-modal-overlay');
    const content = document.getElementById('game-modal-content');
    if (!overlay) return;
    
    const video = document.getElementById('modal-video');
    if (video) video.pause();
    
    overlay.classList.remove('opacity-100');
    overlay.classList.add('opacity-0');
    overlay.classList.add('pointer-events-none');
    
    content.classList.remove('scale-100', 'translate-y-0');
    content.classList.add('scale-95', 'translate-y-4');
    
    document.body.classList.remove('overflow-hidden');
};

// Escuchar tecla ESC
window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeGameModal();
    }
});

document.addEventListener('DOMContentLoaded', () => {
    injectGooFilter();
    initPhysics();
    setupEvents();
    updateNavigation();

    // Barra de búsqueda global del header (archivo aparte para no agrandar main.js)
    if (document.getElementById('main-nav') && !document.querySelector('script[src="globalsearch.js"]')) {
        const gs = document.createElement('script');
        gs.src = 'globalsearch.js';
        document.body.appendChild(gs);
    }
    
    // Sincronizar y renderizar favoritos desde base de datos real SQL Server
    syncMyList();

    // Iniciar polling de notificaciones reales si está logeado
    if (localStorage.getItem('isLoggedIn') === 'true') {
        syncSessionStatus();
        fetchNotifications();
        setInterval(fetchNotifications, 5000); // Refresco cada 5 segundos
    }

    if (localStorage.getItem('lightMode') === 'true') {
        document.body.classList.add('light');
    }

    const select = document.getElementById('game-explorer-select');
    if (select) {
        select.addEventListener('change', (e) => loadGames(e.target.value));
    }

    // Selector de moneda del inicio: recarga la categoría actual con los nuevos precios
    // Solo en el inicio (la página que tiene el selector de categorías).
    // Explorar (games.html) usa el mismo id de contenedor pero carga sus propios
    // juegos; antes esta carga los sobrescribía con "Juegos Populares".
    if (select) {
        initCurrencySelect(document.getElementById('home-currency-select'), () => {
            loadGames(select.value);
        });

        loadGames();
    }
});