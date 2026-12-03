// globalsearch.js — Barra de búsqueda global del header (la carga main.js en todas las páginas).
//
// Al escribir se abre un panel con secciones en acordeón (Juegos, Personas, Clips,
// Secciones del sitio). Arriba hay "chips" de filtro con el número de resultados
// de cada categoría: a medida que la búsqueda se afina, los números bajan y las
// secciones vacías desaparecen. Tocar un chip limita la búsqueda a esa categoría.
(function () {
    if (window.__globalSearchLoaded) return;
    window.__globalSearchLoaded = true;

    const esc = (v) => window.escapeHtml(v == null ? '' : String(v));
    const isLoggedIn = () => localStorage.getItem('isLoggedIn') === 'true' && !!localStorage.getItem('token');
    const isStaff = () => ['moderator', 'superadmin'].includes(localStorage.getItem('role'));
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

    const ICON = {
        search: 'm21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z',
        games: 'M14.25 6.087c0-.355.186-.676.401-.959.221-.29.349-.634.349-1.003 0-1.036-1.007-1.875-2.25-1.875s-2.25.84-2.25 1.875c0 .369.128.713.349 1.003.215.283.401.604.401.959v0a.64.64 0 0 1-.657.643 48.39 48.39 0 0 1-4.163-.3c.186 1.613.293 3.25.315 4.907a.656.656 0 0 1-.658.663v0c-.355 0-.676-.186-.959-.401a1.647 1.647 0 0 0-1.003-.349c-1.036 0-1.875 1.007-1.875 2.25s.84 2.25 1.875 2.25c.369 0 .713-.128 1.003-.349.283-.215.604-.401.959-.401v0c.31 0 .555.26.532.57a48.039 48.039 0 0 1-.642 5.056c1.518.19 3.058.309 4.616.354a.64.64 0 0 0 .657-.643v0c0-.355-.186-.676-.401-.959a1.647 1.647 0 0 1-.349-1.003c0-1.035 1.008-1.875 2.25-1.875 1.243 0 2.25.84 2.25 1.875 0 .369-.128.713-.349 1.003-.215.283-.4.604-.4.959v0c0 .333.277.599.61.58a48.1 48.1 0 0 0 5.427-.63 48.05 48.05 0 0 0 .582-4.717.532.532 0 0 0-.533-.57v0c-.355 0-.676.186-.959.401-.29.221-.634.349-1.003.349-1.035 0-1.875-1.007-1.875-2.25s.84-2.25 1.875-2.25c.37 0 .713.128 1.003.349.283.215.604.401.96.401v0a.656.656 0 0 0 .658-.663 48.422 48.422 0 0 0-.37-5.36c-1.886.342-3.81.574-5.766.689a.578.578 0 0 1-.61-.58v0Z',
        people: 'M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z',
        clips: 'm15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z',
        pages: 'M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z',
        chevron: 'm19.5 8.25-7.5 7.5-7.5-7.5',
        close: 'M6 18 18 6M6 6l12 12',
    };
    const svg = (name, cls = 'w-5 h-5') =>
        `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.7" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="${ICON[name]}"/></svg>`;

    /** Escapa el texto y resalta lo que coincide con la búsqueda. */
    function highlight(text, q) {
        const t = String(text || '');
        if (!q) return esc(t);
        const i = norm(t).indexOf(norm(q));
        if (i < 0) return esc(t);
        return esc(t.slice(0, i)) + '<mark class="gs-mark">' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length));
    }

    // ── Secciones del sitio (se filtran en el navegador, al instante) ─────────
    const PAGES = [
        { label: 'Inicio', href: 'index.html', desc: 'Página principal', kw: 'home principal destacado lanzamientos' },
        { label: 'Explorar juegos', href: 'games.html', desc: 'Catálogo de Steam y ofertas', kw: 'juegos catalogo steam ofertas tienda' },
        { label: 'Rankings', href: 'rankings.html', desc: 'Los juegos más votados', kw: 'top votos clasificacion mejores' },
        { label: 'Clips', href: 'clips.html', desc: 'Jugadas de la comunidad', kw: 'videos jugadas subir' },
        { label: 'Personas', href: 'personas.html', desc: 'Encuentra otros jugadores', kw: 'usuarios amigos gente buscar' },
        { label: 'Mensajes', href: 'mensajes.html', desc: 'Chats y grupos', kw: 'chat grupos conversaciones', auth: true },
        { label: 'Mi perfil', href: 'profile.html', desc: 'Tu cuenta y biblioteca', kw: 'cuenta foto biblioteca', auth: true },
        { label: 'Panel de usuario', href: 'dashboard.html', desc: 'Tus estadísticas', kw: 'estadisticas resumen', auth: true },
        { label: 'Configuración', href: 'configuracion.html', desc: 'Moneda, tema y conexiones', kw: 'ajustes moneda tema fondo steam', auth: true },
        { label: 'Panel de Administración', href: 'admin.html', desc: 'Moderación y roles', kw: 'admin moderacion roles usuarios', staff: true },
        { label: 'Política de privacidad', href: 'privacidad.html', desc: 'Cómo usamos tus datos', kw: 'legal datos privacidad' },
    ];

    let clipsCache = null; // todos los clips, se piden una vez

    const SECTIONS = [
        {
            key: 'games', title: 'Juegos', icon: 'games', minChars: 2,
            more: (q) => `games.html?q=${encodeURIComponent(q)}`, moreLabel: 'Ver todos en Explorar',
            async search(q) {
                const res = await fetch(`/api/games/search?q=${encodeURIComponent(q)}`);
                const data = await res.json();
                return (data.games || []).map(g => {
                    const year = g.released ? String(g.released).slice(0, 4) : '';
                    const genres = (g.genres || []).slice(0, 2).map(x => x.name).join(', ');
                    return {
                        title: g.name, href: `game-details.html?id=${encodeURIComponent(g.id)}`,
                        img: g.background_image, sub: [year, genres].filter(Boolean).join(' · '),
                    };
                });
            },
        },
        {
            key: 'people', title: 'Personas', icon: 'people', minChars: 1, auth: true,
            more: (q) => `personas.html?q=${encodeURIComponent(q)}`, moreLabel: 'Ver todas en Personas',
            async search(q) {
                const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}`, {
                    headers: { Authorization: `Bearer ${localStorage.getItem('token') || ''}` },
                });
                const data = await res.json();
                return (data.people || []).map(p => ({
                    title: p.username, badge: true, href: `profile.html?id=${p.id}`, round: true,
                    img: p.profile_image || window.defaultAvatar(p.username),
                    sub: `${Number(p.score) || 0} pts${p.is_friend ? ' · Amigo' : ''}`,
                }));
            },
        },
        {
            key: 'clips', title: 'Clips', icon: 'clips', minChars: 1,
            more: () => 'clips.html', moreLabel: 'Ir a Clips',
            async search(q) {
                if (!clipsCache) {
                    const data = await (await fetch('/api/clips')).json();
                    clipsCache = data.clips || [];
                }
                const n = norm(q);
                return clipsCache
                    .filter(c => norm(c.title).includes(n) || norm(c.game_name).includes(n) || norm(c.username).includes(n))
                    .map(c => ({
                        title: c.title, href: `clips.html?clip=${c.id}`, iconOnly: 'clips',
                        sub: `${c.game_name} · por ${c.username}`,
                    }));
            },
        },
        {
            key: 'pages', title: 'Secciones', icon: 'pages', minChars: 0,
            more: null,
            async search(q) {
                const n = norm(q);
                return PAGES
                    .filter(p => (!p.auth || isLoggedIn()) && (!p.staff || isStaff()))
                    .filter(p => !n || norm(p.label).includes(n) || norm(p.kw).includes(n))
                    .map(p => ({ title: p.label, href: p.href, iconOnly: 'pages', sub: p.desc }));
            },
        },
    ];

    // ── Estado ────────────────────────────────────────────────────────────────
    const state = {
        q: '',
        scope: 'all',
        results: {},            // key -> { status: 'idle'|'loading'|'done'|'error'|'auth'|'short', items }
        collapsed: new Set(),   // secciones que el usuario cerró
        seq: {},                // para descartar respuestas viejas
        active: -1,             // índice del resultado resaltado con el teclado
    };
    SECTIONS.forEach(s => { state.results[s.key] = { status: 'idle', items: [] }; state.seq[s.key] = 0; });

    let root, input, panel;

    // ── Construcción ─────────────────────────────────────────────────────────
    function build() {
        const row = document.querySelector('#main-nav > div');
        const navMenu = document.getElementById('nav-menu');
        if (!row || !navMenu || document.getElementById('global-search')) return;

        root = document.createElement('div');
        root.id = 'global-search';
        root.className = 'gs-root';
        root.innerHTML = `
            <div class="gs-field">
                ${svg('search', 'gs-field-icon w-5 h-5')}
                <input id="gs-input" type="search" autocomplete="off" spellcheck="false"
                       placeholder="Buscar juegos, personas, clips…" aria-label="Buscar en Regaming"
                       role="combobox" aria-expanded="false" aria-controls="gs-panel" aria-autocomplete="list">
                <kbd class="gs-kbd" aria-hidden="true">Ctrl K</kbd>
                <button type="button" class="gs-clear" aria-label="Borrar búsqueda">${svg('close', 'w-4 h-4')}</button>
            </div>
            <div id="gs-panel" class="gs-panel" role="listbox" aria-label="Resultados de búsqueda" hidden></div>`;

        // Va en el centro: entre el logo y el bloque que contiene los iconos
        const rightBlock = [...row.children].find(c => c.contains(navMenu)) || navMenu;
        row.insertBefore(root, rightBlock);

        input = root.querySelector('#gs-input');
        panel = root.querySelector('#gs-panel');

        // En Explorar, la búsqueda también filtra la lista de la página
        const initial = new URLSearchParams(location.search).get('q');
        if (initial && /games\.html$/.test(location.pathname)) input.value = initial;
        root.classList.toggle('has-value', !!input.value);

        input.addEventListener('focus', () => { open(); runSearch(); });
        input.addEventListener('input', onInput);
        input.addEventListener('keydown', onKey);
        root.querySelector('.gs-clear').addEventListener('click', () => {
            input.value = ''; onInput(); input.focus();
        });
        panel.addEventListener('mousedown', (e) => e.preventDefault()); // no perder el foco al hacer clic
        panel.addEventListener('click', onPanelClick);

        document.addEventListener('click', (e) => {
            // composedPath() guarda el recorrido original del clic: sirve aunque el
            // botón tocado (p. ej. un chip) ya se haya redibujado y no esté en la página
            const path = e.composedPath();
            if (path.includes(root) || e.target.closest('#gs-mobile-btn')) return;
            close();
        });
        document.addEventListener('keydown', (e) => {
            const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)
                || (document.activeElement && document.activeElement.isContentEditable);
            if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
                e.preventDefault();
                openMobile(true);
                input.focus();
                input.select();
            }
        });
        // Botón 🔍 del celular (está dentro del menú, que se vuelve a dibujar)
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#gs-mobile-btn')) return;
            const nav = document.getElementById('main-nav');
            const willOpen = !nav.classList.contains('gs-mobile-open');
            openMobile(willOpen);
            if (willOpen) input.focus(); else close();
        });
    }

    function openMobile(on) {
        const nav = document.getElementById('main-nav');
        if (nav) nav.classList.toggle('gs-mobile-open', on);
    }

    function open() {
        panel.hidden = false;
        root.classList.add('is-open');
        input.setAttribute('aria-expanded', 'true');
        render();
    }

    function close() {
        if (!panel || panel.hidden) return;
        panel.hidden = true;
        root.classList.remove('is-open');
        input.setAttribute('aria-expanded', 'false');
        state.active = -1;
    }

    // ── Búsqueda ─────────────────────────────────────────────────────────────
    let debounceTimer;
    function onInput() {
        root.classList.toggle('has-value', !!input.value);
        state.active = -1;
        if (panel.hidden) open();
        clearTimeout(debounceTimer);
        // Lo local (secciones y clips ya cargados) responde al instante; lo remoto espera un poco
        runSearch({ localOnly: true });
        debounceTimer = setTimeout(() => runSearch(), 280);

        if (/games\.html$/.test(location.pathname)) {
            document.dispatchEvent(new CustomEvent('regaming:search', { detail: { q: input.value.trim() } }));
        }
    }

    function runSearch({ localOnly = false } = {}) {
        const q = input.value.trim();
        state.q = q;
        SECTIONS.forEach(sec => {
            const isLocal = sec.key === 'pages' || (sec.key === 'clips' && clipsCache);
            if (localOnly && !isLocal) {
                // Mostrar "buscando…" mientras llega la respuesta
                if (q.length >= sec.minChars && !(sec.auth && !isLoggedIn())) {
                    state.results[sec.key] = { ...state.results[sec.key], status: 'loading' };
                }
                return;
            }
            searchSection(sec, q);
        });
        render();
    }

    async function searchSection(sec, q) {
        const id = ++state.seq[sec.key];
        if (sec.auth && !isLoggedIn()) { state.results[sec.key] = { status: 'auth', items: [] }; return; }
        if (q.length < sec.minChars) { state.results[sec.key] = { status: 'short', items: [] }; return; }
        if (!q && sec.key !== 'pages') { state.results[sec.key] = { status: 'short', items: [] }; return; }

        state.results[sec.key] = { ...state.results[sec.key], status: 'loading' };
        try {
            const items = await sec.search(q);
            if (id !== state.seq[sec.key]) return; // llegó una búsqueda más nueva
            state.results[sec.key] = { status: 'done', items };
        } catch {
            if (id !== state.seq[sec.key]) return;
            state.results[sec.key] = { status: 'error', items: [] };
        }
        render();
    }

    // ── Dibujo del panel ─────────────────────────────────────────────────────
    function visibleSections() {
        return SECTIONS.filter(sec => {
            if (state.scope !== 'all') return sec.key === state.scope;
            const r = state.results[sec.key];
            if (!state.q) return sec.key === 'pages';                // sin texto: accesos rápidos
            if (r.status === 'short' || r.status === 'auth') return false;
            if (r.status === 'done' && r.items.length === 0) return false; // se "reduce": desaparece
            return true;
        });
    }

    function chip(key, label, count, icon) {
        const activeCls = state.scope === key ? ' is-active' : '';
        const loading = key !== 'all' && state.results[key].status === 'loading';
        const locked = key !== 'all' && state.results[key].status === 'auth';
        const countHtml = locked ? '<span class="gs-chip-count" title="Inicia sesión">🔒</span>'
            : count == null ? '' : `<span class="gs-chip-count">${loading ? '…' : count}</span>`;
        const zero = (count === 0 || locked) && key !== 'all' ? ' is-zero' : '';
        return `<button type="button" class="gs-chip${activeCls}${zero}" data-scope="${key}">${icon ? svg(icon, 'w-4 h-4') : ''}${label}${countHtml}</button>`;
    }

    function render() {
        if (!panel || panel.hidden) return;
        const q = state.q;
        const counts = {};
        SECTIONS.forEach(s => {
            const r = state.results[s.key];
            counts[s.key] = r.status === 'done' ? r.items.length : (r.status === 'loading' ? null : 0);
        });
        const total = Object.values(counts).reduce((a, b) => a + (b || 0), 0);

        const chips = `
            <div class="gs-chips" role="tablist" aria-label="Filtrar resultados">
                ${chip('all', 'Todo', q ? total : null)}
                ${SECTIONS.map(s => chip(s.key, s.title, q || s.key === 'pages' ? counts[s.key] : null)).join('')}
            </div>`;

        const limitFor = (key) => (key === 'pages' && !q) ? 99 : (state.scope === 'all' ? 4 : 12);
        let idx = 0;
        const body = visibleSections().map(sec => {
            const r = state.results[sec.key];
            const isOpen = !state.collapsed.has(sec.key);
            let inner;
            if (r.status === 'loading') {
                inner = `<div class="gs-msg"><span class="gs-spinner"></span>Buscando ${sec.title.toLowerCase()}…</div>`;
            } else if (r.status === 'auth') {
                inner = `<div class="gs-msg"><a href="login.html" class="gs-link">Inicia sesión</a> para buscar ${sec.title.toLowerCase()}.</div>`;
            } else if (r.status === 'short') {
                inner = `<div class="gs-msg">Escribe al menos ${sec.minChars} letras.</div>`;
            } else if (r.status === 'error') {
                inner = `<div class="gs-msg">No se pudo buscar ahora. Intenta de nuevo.</div>`;
            } else if (!r.items.length) {
                inner = `<div class="gs-msg">Sin resultados para «${esc(q)}».</div>`;
            } else {
                const limit = limitFor(sec.key);
                inner = r.items.slice(0, limit).map(it => {
                    const i = idx++;
                    const media = it.img
                        ? `<img src="${esc(it.img)}" alt="" class="gs-thumb${it.round ? ' is-round' : ''}" loading="lazy" onerror="this.style.visibility='hidden'">`
                        : `<span class="gs-thumb gs-thumb-icon">${svg(it.iconOnly || sec.icon, 'w-5 h-5')}</span>`;
                    const name = highlight(it.title, q) + (it.badge && window.streamerBadge ? window.streamerBadge(it.title) : '');
                    return `<a href="${esc(it.href)}" class="gs-item${i === state.active ? ' is-active' : ''}" data-idx="${i}" role="option">
                                ${media}
                                <span class="gs-item-text"><span class="gs-item-title">${name}</span>
                                ${it.sub ? `<span class="gs-item-sub">${esc(it.sub)}</span>` : ''}</span>
                            </a>`;
                }).join('');
                const extra = r.items.length - limit;
                if (sec.more && q) {
                    inner += `<a href="${esc(sec.more(q))}" class="gs-more">${sec.moreLabel}${extra > 0 ? ` (+${extra})` : ''} →</a>`;
                }
            }
            const count = r.status === 'done' ? `<span class="gs-acc-count">${r.items.length}</span>` : '';
            return `
                <section class="gs-acc${isOpen ? ' is-open' : ''}" data-section="${sec.key}">
                    <button type="button" class="gs-acc-head" data-toggle="${sec.key}" aria-expanded="${isOpen}">
                        <span class="gs-acc-icon">${svg(sec.icon, 'w-4 h-4')}</span>
                        <span class="gs-acc-title">${sec.title}</span>${count}
                        ${svg('chevron', 'gs-chevron w-4 h-4')}
                    </button>
                    <div class="gs-acc-body"><div class="gs-acc-inner">${inner}</div></div>
                </section>`;
        }).join('');

        const empty = q && !body && SECTIONS.every(s => state.results[s.key].status !== 'loading')
            ? `<div class="gs-empty">${svg('search', 'w-8 h-8')}<p>No encontramos nada para «${esc(q)}».</p>
               <a class="gs-link" href="games.html?q=${encodeURIComponent(q)}">Buscar «${esc(q)}» en el catálogo de juegos →</a></div>`
            : '';

        panel.innerHTML = `
            ${chips}
            <div class="gs-body">${body || empty || '<div class="gs-msg">Escribe para buscar.</div>'}</div>
            <div class="gs-foot"><span><kbd>↑</kbd><kbd>↓</kbd> moverse</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> cerrar</span></div>`;
    }

    // ── Interacción ──────────────────────────────────────────────────────────
    function onPanelClick(e) {
        const scopeBtn = e.target.closest('[data-scope]');
        if (scopeBtn) {
            state.scope = state.scope === scopeBtn.dataset.scope ? 'all' : scopeBtn.dataset.scope;
            state.active = -1;
            state.collapsed.delete(state.scope);
            render();
            input.focus();
            return;
        }
        const toggle = e.target.closest('[data-toggle]');
        if (toggle) {
            const key = toggle.dataset.toggle;
            const section = toggle.closest('.gs-acc');
            if (state.collapsed.has(key)) state.collapsed.delete(key); else state.collapsed.add(key);
            // Animar solo esta sección, sin volver a dibujar todo
            section.classList.toggle('is-open', !state.collapsed.has(key));
            toggle.setAttribute('aria-expanded', String(!state.collapsed.has(key)));
            input.focus();
        }
    }

    function items() { return [...panel.querySelectorAll('.gs-acc.is-open .gs-item')]; }

    function onKey(e) {
        if (e.key === 'Escape') {
            if (input.value) { input.value = ''; onInput(); } else { close(); openMobile(false); input.blur(); }
            return;
        }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (panel.hidden) open();
            const list = items();
            if (!list.length) return;
            const cur = list.findIndex(a => a.classList.contains('is-active'));
            const next = e.key === 'ArrowDown' ? (cur + 1) % list.length : (cur - 1 + list.length) % list.length;
            list.forEach(a => a.classList.remove('is-active'));
            list[next].classList.add('is-active');
            list[next].scrollIntoView({ block: 'nearest' });
            state.active = Number(list[next].dataset.idx);
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            const list = items();
            const target = list.find(a => a.classList.contains('is-active')) || list[0];
            const q = input.value.trim();
            if (target) window.location.href = target.href;
            else if (q) window.location.href = `games.html?q=${encodeURIComponent(q)}`;
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
})();
