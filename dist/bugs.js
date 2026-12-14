// bugs.js — Fondo "Bichos pixel": escarabajos retro que caminan por la pantalla
// y escupen cuadritos al tocarlos. Diseño original de Regaming.
(function () {
    // Sprites 11x8 (1 = cuerpo, 2 = ojo), dos cuadros de animación
    const FRAMES = [
        ['00100000100', '00010001000', '00111111100', '01121112110', '11111111111', '10111111101', '10100000101', '00011011000'],
        ['00100000100', '10010001001', '10111111101', '11121112111', '11111111111', '01111111110', '00100000100', '01000000010'],
    ];
    // Los colores siguen el tema de la web (variables --primary-rgb / --primary-dark-rgb).
    // Si cambia el color desde Configuracion, se recalculan al vuelo.
    let COLORS = ['#C8A2FF', '#A575EB', '#8B5CF6', '#E9D5FF'];
    let SPARKS = ['#C8A2FF', '#F0ABFC', '#FFFFFF', '#A78BFA', '#FDE68A'];

    function readRgb(name, fallback) {
        const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        const m = v.match(/(\d+)\D+(\d+)\D+(\d+)/);
        return m ? [+m[1], +m[2], +m[3]] : fallback;
    }
    // Mezcla un color [r,g,b] con blanco (t=0 original, t=1 blanco) -> string css
    const tint = (c, t) => `rgb(${c.map(n => Math.round(n + (255 - n) * t)).join(',')})`;

    function refreshColors() {
        const base = readRgb('--primary-rgb', [200, 162, 255]);
        const dark = readRgb('--primary-dark-rgb', [165, 117, 235]);
        COLORS = [tint(base, 0), tint(dark, 0), tint(base, 0.25), tint(base, 0.6)];
        SPARKS = [tint(base, 0), tint(base, 0.5), '#FFFFFF', tint(dark, 0.2), tint(base, 0.75)];
        // Re-colorear los bichos ya existentes conservando su patron
        for (let i = 0; i < bugs.length; i++) bugs[i].color = COLORS[i % COLORS.length];
    }

    let canvas, ctx, bugs = [], parts = [], raf = null, running = false, lastFrame = 0;
    document.addEventListener('themecolorchange', () => { if (running) refreshColors(); });
    const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isMobile = () => window.innerWidth < 768;
    const scale = () => (isMobile() ? 3 : 4);

    function makeBug(i) {
        const s = scale(), speed = (Math.random() * 0.6 + 0.4) * (isMobile() ? 0.8 : 1);
        const a = Math.random() * Math.PI * 2;
        return {
            x: Math.random() * (innerWidth - 11 * s), y: Math.random() * (innerHeight - 8 * s),
            vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
            color: COLORS[i % COLORS.length], frame: 0, stun: 0, turn: Math.random() * 200,
        };
    }

    function resize() {
        canvas.width = innerWidth; canvas.height = innerHeight;
        ctx.imageSmoothingEnabled = false;
    }

    function drawBug(b) {
        const s = scale(), rows = FRAMES[b.frame];
        for (let y = 0; y < rows.length; y++) {
            for (let x = 0; x < rows[y].length; x++) {
                const c = rows[y][x];
                if (c === '0') continue;
                ctx.fillStyle = b.stun > 0 ? (b.stun % 6 < 3 ? '#FFFFFF' : b.color) : (c === '2' ? '#111' : b.color);
                ctx.fillRect(Math.round(b.x + x * s), Math.round(b.y + y * s), s, s);
            }
        }
    }

    function burst(b) {
        const s = scale(), cx = b.x + 5.5 * s, cy = b.y + 4 * s;
        for (let i = 0; i < 26; i++) {
            const a = Math.random() * Math.PI * 2, v = Math.random() * 5 + 2;
            parts.push({
                x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2,
                size: (Math.random() < 0.5 ? 1 : 2) * s, life: 40 + Math.random() * 25,
                color: SPARKS[(Math.random() * SPARKS.length) | 0],
            });
        }
        b.stun = 36;
        const a = Math.random() * Math.PI * 2, sp = Math.hypot(b.vx, b.vy) * 1.8;
        b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; // huye en otra dirección
    }

    function step(t) {
        if (!running) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const s = scale(), animate = t - lastFrame > 280;
        if (animate) lastFrame = t;

        for (const b of bugs) {
            if (!reduced) {
                if (b.stun > 0) b.stun--;
                const sp = Math.hypot(b.vx, b.vy), max = isMobile() ? 1.2 : 1.6;
                if (sp > max) { b.vx *= 0.97; b.vy *= 0.97; } // se calma tras huir
                if (--b.turn < 0) { // cambio de rumbo suave
                    const a = Math.atan2(b.vy, b.vx) + (Math.random() - 0.5) * 1.5;
                    b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.turn = 120 + Math.random() * 200;
                }
                b.x += b.vx; b.y += b.vy;
                if (b.x < 0 || b.x > innerWidth - 11 * s) { b.vx *= -1; b.x = Math.max(0, Math.min(b.x, innerWidth - 11 * s)); }
                if (b.y < 0 || b.y > innerHeight - 8 * s) { b.vy *= -1; b.y = Math.max(0, Math.min(b.y, innerHeight - 8 * s)); }
                if (animate) b.frame ^= 1;
            }
            drawBug(b);
        }

        for (let i = parts.length - 1; i >= 0; i--) {
            const p = parts[i];
            p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.vx *= 0.98; p.life--;
            if (p.life <= 0) { parts.splice(i, 1); continue; }
            ctx.globalAlpha = Math.min(1, p.life / 20);
            ctx.fillStyle = p.color;
            ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        }
        ctx.globalAlpha = 1;
        raf = requestAnimationFrame(step);
    }

    // Tocar un bicho: no bloquea botones ni enlaces (se ignora si tocas algo interactivo)
    function onPointer(e) {
        if (!running || e.target.closest('a,button,input,select,textarea,label,[onclick],.card')) return;
        const s = scale();
        for (const b of bugs) {
            const pad = s * 2;
            if (e.clientX >= b.x - pad && e.clientX <= b.x + 11 * s + pad &&
                e.clientY >= b.y - pad && e.clientY <= b.y + 8 * s + pad) { burst(b); break; }
        }
    }

    function onVisibility() {
        if (document.hidden) { cancelAnimationFrame(raf); raf = null; }
        else if (running && !raf) raf = requestAnimationFrame(step);
    }

    window.PixelBugs = {
        start() {
            if (running) return;
            // Directo en <body>: el contenedor de burbujas tiene un filtro que los difumina
            const host = document.body;
            canvas = document.createElement('canvas');
            canvas.id = 'pixel-bugs';
            canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1;';
            host.appendChild(canvas);
            ctx = canvas.getContext('2d');
            resize();
            refreshColors();
            const total = isMobile() ? 4 : 8;
            bugs = Array.from({ length: total }, (_, i) => makeBug(i));
            parts = [];
            running = true;
            addEventListener('resize', resize);
            document.addEventListener('pointerdown', onPointer);
            document.addEventListener('visibilitychange', onVisibility);
            raf = requestAnimationFrame(step);
        },
        stop() {
            running = false;
            cancelAnimationFrame(raf); raf = null;
            removeEventListener('resize', resize);
            document.removeEventListener('pointerdown', onPointer);
            document.removeEventListener('visibilitychange', onVisibility);
            if (canvas) canvas.remove();
            canvas = null; bugs = []; parts = [];
        },
    };
})();
