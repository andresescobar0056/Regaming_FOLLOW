// admin.js — Panel de administración (admin.html).
// El servidor valida todos los permisos; aquí solo se ocultan los botones que no aplican.
(function () {
    const ROLE_LABEL = { user: 'Usuario', streamer: 'Streamer', moderator: 'Moderador', superadmin: 'Superadmin' };
    const ACTION_LABEL = {
        set_role: '🎭 Cambio de rol', ban: '⛔ Suspensión', unban: '✅ Reactivación',
        reset_image: '🖼️ Imagen eliminada', delete_clip: '🗑️ Clip eliminado', delete_comment: '🗑️ Comentario eliminado',
        create_user: '➕ Cuenta creada', delete_user: '❌ Cuenta eliminada',
    };

    const esc = (v) => window.escapeHtml(v == null ? '' : String(v));
    const fmtDate = (d) => d ? new Date(d).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const rolePill = (r) => `<span class="role-pill role-${esc(r)}">${esc(ROLE_LABEL[r] || r)}</span>`;
    const avatar = (u) => esc(u.profile_image || window.defaultAvatar(u.username));

    let me = null;         // { id, role }
    let limits = null;     // { modMaxBanDays, assignableRoles }
    const isSuper = () => me && me.role === 'superadmin';

    // ── API ──────────────────────────────────────────────────────────────────
    async function api(path, options = {}) {
        const res = await fetch('/api/admin' + path, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
            },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            const err = new Error(data.message || 'Error del servidor');
            err.status = res.status;
            throw err;
        }
        return data;
    }

    async function notify(msg) {
        if (window.showAlert) await window.showAlert(msg); else alert(msg);
    }
    async function ask(msg) {
        return window.showConfirm ? window.showConfirm(msg) : confirm(msg);
    }

    function pager(el, page, hasMore, onGo) {
        el.innerHTML = '';
        if (page <= 1 && !hasMore) return;
        const mk = (label, p, disabled) => {
            const b = document.createElement('button');
            b.className = 'act-btn'; b.textContent = label; b.disabled = disabled;
            b.onclick = () => onGo(p);
            return b;
        };
        el.append(mk('← Anterior', page - 1, page <= 1));
        const span = document.createElement('span');
        span.className = 'text-gray-400 self-center text-sm'; span.textContent = `Página ${page}`;
        el.append(span, mk('Siguiente →', page + 1, !hasMore));
    }

    function debounce(fn, ms = 350) {
        let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    }

    const loading = '<p class="text-gray-500 text-center py-10">Cargando…</p>';
    const empty = (msg) => `<p class="text-gray-500 text-center py-10">${msg}</p>`;

    // ── Resumen ──────────────────────────────────────────────────────────────
    async function loadOverview() {
        const data = await api('/stats');
        me = data.me; limits = data.limits;
        const s = data.stats;
        const tiles = [
            ['Usuarios', s.users], ['Nuevos (7 días)', s.new_users_week], ['Suspendidos', s.banned],
            ['Clips', s.clips], ['Comentarios', s.clip_comments],
            ['Moderadores', s.byRole.moderator || 0],
        ];
        document.getElementById('stats-grid').innerHTML = tiles.map(([label, n]) => `
            <div class="admin-card p-5">
                <p class="text-3xl font-extrabold" style="color: var(--primary-ink)">${Number(n) || 0}</p>
                <p class="text-xs text-gray-400 uppercase tracking-wider mt-1">${label}</p>
            </div>`).join('');

        document.getElementById('me-role').outerHTML = rolePill(me.role);
        document.getElementById('create-user-btn').classList.toggle('hidden', !isSuper());
        document.getElementById('perm-info').innerHTML = isSuper()
            ? `<p class="font-semibold text-white mb-2">Eres superadmin</p>
               Puedes crear y eliminar cuentas, cambiar roles (usuario, streamer, moderador), suspender por cualquier
               tiempo o de forma permanente, y borrar cualquier contenido público. Para nombrar otro superadmin usa en el servidor:
               <code class="text-primary">node set-role.js &lt;usuario&gt; superadmin</code>`
            : `<p class="font-semibold text-white mb-2">Eres moderador</p>
               Puedes borrar clips, comentarios de clips y fotos de perfil inapropiadas, y suspender usuarios
               hasta ${limits.modMaxBanDays} días. No puedes actuar sobre otros moderadores ni cambiar roles.
               Todas las acciones quedan en el registro.`;
    }

    // ── Usuarios ─────────────────────────────────────────────────────────────
    const usersState = { page: 1 };

    function canActOn(u) {
        if (u.id === me.id || u.role === 'superadmin') return false;
        if (u.role === 'moderator' && !isSuper()) return false;
        return true;
    }

    async function loadUsers(page = usersState.page) {
        usersState.page = page;
        const list = document.getElementById('users-list');
        list.innerHTML = loading;
        const q = encodeURIComponent(document.getElementById('users-q').value.trim());
        const filter = document.getElementById('users-filter').value;
        try {
            const data = await api(`/users?q=${q}&filter=${filter}&page=${page}`);
            list.innerHTML = data.users.length ? data.users.map(userRow).join('') : empty('No hay usuarios con ese filtro.');
            pager(document.getElementById('users-pager'), data.page, data.hasMore, loadUsers);
        } catch (e) { list.innerHTML = empty(esc(e.message)); }
    }

    function userRow(u) {
        const act = canActOn(u);
        const banInfo = u.banned
            ? `<p class="text-xs text-red-300 mt-1">⛔ Suspendido ${u.ban_permanent ? 'permanentemente' : 'hasta ' + esc(fmtDate(u.banned_until))}${u.ban_reason ? ' · ' + esc(u.ban_reason) : ''}</p>`
            : '';
        const roleControl = isSuper() && act
            ? `<select class="adm-input text-sm py-1.5" data-role-for="${u.id}" data-username="${esc(u.username)}">
                   ${limits.assignableRoles.map(r => `<option value="${r}" ${r === u.role ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}
               </select>`
            : rolePill(u.role);
        const canUnban = u.banned && (!u.ban_permanent || isSuper());
        const actions = act ? `
            ${u.banned
                ? `<button class="act-btn" data-unban="${u.id}" data-username="${esc(u.username)}" ${canUnban ? '' : 'disabled title="Solo el superadmin"'}>Reactivar</button>`
                : `<button class="act-btn danger" data-ban="${u.id}" data-username="${esc(u.username)}">Suspender</button>`}
            ${u.profile_image ? `<button class="act-btn" data-reset="${u.id}" data-type="avatar" data-username="${esc(u.username)}">Quitar foto</button>` : ''}
            ${u.profile_background ? `<button class="act-btn" data-reset="${u.id}" data-type="background" data-username="${esc(u.username)}">Quitar fondo</button>` : ''}
            ${isSuper() ? `<button class="act-btn danger" data-delete="${u.id}" data-username="${esc(u.username)}">Eliminar cuenta</button>` : ''}`
            : `<span class="text-xs text-gray-500">${u.id === me.id ? 'Tú' : 'Sin permisos'}</span>`;

        return `
            <div class="admin-card p-4 flex flex-wrap items-center gap-4 ${u.banned ? 'border-red-500/30' : ''}">
                <img src="${avatar(u)}" alt="" class="w-12 h-12 rounded-xl object-cover" onerror="this.onerror=null;this.src=window.defaultAvatar(${window.jsArg ? window.jsArg(u.username) : '\'?\''})">
                <div class="flex-1 min-w-[180px]">
                    <div class="flex items-center gap-2 flex-wrap">
                        <a href="profile.html?id=${u.id}" class="font-bold hover:text-primary">${esc(u.username)}</a>
                        ${roleControl}
                        ${u.is_verified ? '' : '<span class="text-xs text-yellow-400">correo sin verificar</span>'}
                    </div>
                    <p class="text-xs text-gray-500 mt-0.5">
                        ${u.email ? esc(u.email) + ' · ' : ''}Desde ${esc(fmtDate(u.created_at))} · ${Number(u.clips_count)} clips
                    </p>
                    ${banInfo}
                </div>
                <div class="flex flex-wrap gap-2">${actions}</div>
            </div>`;
    }

    // ── Diálogo de suspensión ────────────────────────────────────────────────
    const banDialog = document.getElementById('ban-dialog');
    let banTarget = null;

    function openBan(id, username) {
        banTarget = id;
        document.getElementById('ban-username').textContent = username;
        const opts = [[1, '1 día'], [3, '3 días'], [7, '7 días'], [14, '14 días'], [30, '30 días']];
        if (isSuper()) opts.push([90, '90 días'], [365, '1 año'], [0, 'Permanente']);
        document.getElementById('ban-days').innerHTML =
            opts.filter(([d]) => isSuper() || d <= limits.modMaxBanDays)
                .map(([d, l]) => `<option value="${d}">${l}</option>`).join('');
        document.getElementById('ban-reason').value = '';
        banDialog.showModal();
    }

    document.getElementById('ban-cancel').onclick = () => banDialog.close();
    document.getElementById('ban-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const reason = document.getElementById('ban-reason').value.trim();
        if (!reason) return;
        const days = parseInt(document.getElementById('ban-days').value, 10);
        banDialog.close();
        try {
            const r = await api(`/users/${banTarget}/ban`, { method: 'POST', body: JSON.stringify({ days, reason }) });
            await notify(r.message);
        } catch (err) { await notify(err.message); }
        loadUsers();
    });

    // Acciones de la lista de usuarios (delegación de eventos)
    document.getElementById('users-list').addEventListener('click', async (e) => {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        const name = b.dataset.username;
        try {
            if (b.dataset.ban) return openBan(parseInt(b.dataset.ban, 10), name);
            if (b.dataset.delete) {
                const typed = window.showPrompt
                    ? await window.showPrompt(`⚠️ Vas a ELIMINAR la cuenta de ${name} para siempre: sus clips, comentarios, amigos, mensajes y fotos. No se puede deshacer.\n\nEscribe ${name} para confirmar:`)
                    : prompt(`Escribe ${name} para confirmar:`);
                if (typed === null || typed === undefined) return;
                if (typed.trim() !== name) return notify('El nombre no coincide. No se eliminó nada.');
                await notify((await api(`/users/${b.dataset.delete}`, { method: 'DELETE', body: JSON.stringify({ confirm: typed.trim() }) })).message);
            }
            if (b.dataset.unban) {
                if (!(await ask(`¿Reactivar la cuenta de ${name}?`))) return;
                await notify((await api(`/users/${b.dataset.unban}/ban`, { method: 'DELETE' })).message);
            }
            if (b.dataset.reset) {
                const what = b.dataset.type === 'background' ? 'el fondo de perfil' : 'la foto de perfil';
                if (!(await ask(`¿Quitar ${what} de ${name}? Se borrará la imagen.`))) return;
                await notify((await api(`/users/${b.dataset.reset}/image?type=${b.dataset.type}`, { method: 'DELETE' })).message);
            }
        } catch (err) { await notify(err.message); }
        loadUsers();
    });

    document.getElementById('users-list').addEventListener('change', async (e) => {
        const sel = e.target.closest('select[data-role-for]');
        if (!sel) return;
        const role = sel.value;
        if (!(await ask(`¿Cambiar el rol de ${sel.dataset.username} a ${ROLE_LABEL[role]}?`))) return loadUsers();
        try {
            const r = await api(`/users/${sel.dataset.roleFor}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
            await notify(r.message);
        } catch (err) { await notify(err.message); }
        loadUsers();
    });

    // ── Crear cuenta (solo superadmin) ───────────────────────────────────────
    const createDialog = document.getElementById('create-dialog');
    const cuError = document.getElementById('cu-error');

    function generatePassword() {
        const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?'];
        const all = sets.join('');
        const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
        const chars = sets.map(s => s[rnd(s.length)]);           // uno de cada tipo
        while (chars.length < 14) chars.push(all[rnd(all.length)]);
        for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
        return chars.join('');
    }

    document.getElementById('create-user-btn').onclick = () => {
        document.getElementById('create-form').reset();
        document.getElementById('cu-password').value = generatePassword();
        cuError.classList.add('hidden');
        createDialog.showModal();
        document.getElementById('cu-username').focus();
    };
    document.getElementById('cu-generate').onclick = () => {
        document.getElementById('cu-password').value = generatePassword();
    };
    document.getElementById('cu-cancel').onclick = () => createDialog.close();

    document.getElementById('create-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submit = document.getElementById('cu-submit');
        const body = {
            username: document.getElementById('cu-username').value.trim(),
            email: document.getElementById('cu-email').value.trim(),
            password: document.getElementById('cu-password').value,
            role: document.getElementById('cu-role').value,
            sendVerification: document.getElementById('cu-verify').checked,
        };
        submit.disabled = true;
        cuError.classList.add('hidden');
        try {
            const r = await api('/users', { method: 'POST', body: JSON.stringify(body) });
            createDialog.close();
            await notify(`${r.message}\n\nUsuario: ${body.username}\nContraseña: ${body.password}\n\nGuárdala ahora: no se volverá a mostrar.`);
            document.getElementById('users-q').value = '';
            document.getElementById('users-filter').value = 'all';
            loadUsers(1);
        } catch (err) {
            // El error se muestra dentro del formulario para no perder lo escrito
            cuError.textContent = err.message;
            cuError.classList.remove('hidden');
        } finally {
            submit.disabled = false;
        }
    });

    // ── Clips ────────────────────────────────────────────────────────────────
    async function loadClips(page = 1) {
        const list = document.getElementById('clips-list');
        list.innerHTML = loading;
        const q = encodeURIComponent(document.getElementById('clips-q').value.trim());
        try {
            const data = await api(`/clips?q=${q}&page=${page}`);
            list.innerHTML = data.clips.length ? data.clips.map(c => `
                <div class="admin-card overflow-hidden flex flex-col">
                    <video src="${esc(c.video_url)}" preload="metadata" controls class="w-full aspect-video bg-black"></video>
                    <div class="p-4 flex flex-col gap-1 flex-1">
                        <p class="font-bold leading-tight">${esc(c.title)}</p>
                        <p class="text-xs text-gray-400">${esc(c.game_name)}</p>
                        <p class="text-xs text-gray-500">por <a class="hover:text-primary" href="profile.html?id=${c.user_id}">${esc(c.username)}</a> · ${esc(fmtDate(c.created_at))}</p>
                        <p class="text-xs text-gray-500">${Number(c.views) || 0} vistas · ${Number(c.comments_count)} comentarios</p>
                        <button class="act-btn danger mt-3 self-start" data-del-clip="${c.id}" data-title="${esc(c.title)}">Eliminar clip</button>
                    </div>
                </div>`).join('') : empty('No hay clips.');
            pager(document.getElementById('clips-pager'), data.page, data.hasMore, loadClips);
        } catch (e) { list.innerHTML = empty(esc(e.message)); }
    }

    document.getElementById('clips-list').addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-del-clip]');
        if (!b) return;
        const reason = window.showPrompt
            ? await window.showPrompt(`¿Eliminar el clip "${b.dataset.title}"? Se borrará el video, sus likes y comentarios.\n\nMotivo (opcional):`)
            : prompt('Motivo (opcional):');
        if (reason === null) return;
        try {
            await notify((await api(`/clips/${b.dataset.delClip}`, { method: 'DELETE', body: JSON.stringify({ reason }) })).message);
        } catch (err) { await notify(err.message); }
        loadClips();
    });

    // ── Comentarios ──────────────────────────────────────────────────────────
    async function loadComments(page = 1) {
        const list = document.getElementById('comments-list');
        list.innerHTML = loading;
        const q = encodeURIComponent(document.getElementById('comments-q').value.trim());
        try {
            const data = await api(`/clip-comments?q=${q}&page=${page}`);
            list.innerHTML = data.comments.length ? data.comments.map(c => `
                <div class="admin-card p-4 flex gap-4 items-start">
                    <div class="flex-1 min-w-0">
                        <p class="text-xs text-gray-500 mb-1">
                            <a class="font-semibold text-gray-300 hover:text-primary" href="profile.html?id=${c.user_id}">${esc(c.username)}</a>
                            en «${esc(c.clip_title)}» · ${esc(fmtDate(c.created_at))}
                        </p>
                        <p class="text-gray-200 break-words whitespace-pre-line">${esc(c.content)}</p>
                    </div>
                    <button class="act-btn danger shrink-0" data-del-comment="${c.id}">Eliminar</button>
                </div>`).join('') : empty('No hay comentarios.');
            pager(document.getElementById('comments-pager'), data.page, data.hasMore, loadComments);
        } catch (e) { list.innerHTML = empty(esc(e.message)); }
    }

    document.getElementById('comments-list').addEventListener('click', async (e) => {
        const b = e.target.closest('button[data-del-comment]');
        if (!b || !(await ask('¿Eliminar este comentario?'))) return;
        try {
            await notify((await api(`/clip-comments/${b.dataset.delComment}`, { method: 'DELETE' })).message);
        } catch (err) { await notify(err.message); }
        loadComments();
    });

    // ── Registro ─────────────────────────────────────────────────────────────
    async function loadLog(page = 1) {
        const list = document.getElementById('log-list');
        list.innerHTML = loading;
        try {
            const data = await api(`/log?page=${page}`);
            list.innerHTML = data.entries.length ? data.entries.map(l => `
                <div class="p-4 flex flex-wrap gap-x-4 gap-y-1 items-baseline">
                    <span class="font-semibold text-sm w-48 shrink-0">${esc(ACTION_LABEL[l.action] || l.action)}</span>
                    <span class="text-gray-300 text-sm flex-1 min-w-[200px] break-words">${esc(l.detail || '')}</span>
                    <span class="text-xs text-gray-500">${esc(l.actor || 'Terminal')} · ${esc(fmtDate(l.created_at))}</span>
                </div>`).join('') : empty('Todavía no hay acciones registradas.');
            pager(document.getElementById('log-pager'), data.page, data.hasMore, loadLog);
        } catch (e) { list.innerHTML = empty(esc(e.message)); }
    }

    // ── Pestañas ─────────────────────────────────────────────────────────────
    const loaders = { overview: loadOverview, users: () => loadUsers(1), clips: () => loadClips(1), comments: () => loadComments(1), log: () => loadLog(1) };

    document.querySelectorAll('.admin-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.admin-tab').forEach(t => t.classList.toggle('active', t === tab));
            document.querySelectorAll('[data-panel]').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== tab.dataset.tab));
            loaders[tab.dataset.tab]().catch(err => notify(err.message));
        });
    });

    document.getElementById('users-q').addEventListener('input', debounce(() => loadUsers(1)));
    document.getElementById('users-filter').addEventListener('change', () => loadUsers(1));
    document.getElementById('clips-q').addEventListener('input', debounce(() => loadClips(1)));
    document.getElementById('comments-q').addEventListener('input', debounce(() => loadComments(1)));

    // ── Inicio: comprobar acceso ─────────────────────────────────────────────
    function denied(msg) {
        if (msg) document.getElementById('no-access-msg').textContent = msg;
        document.getElementById('no-access').classList.remove('hidden');
    }

    document.addEventListener('DOMContentLoaded', async () => {
        if (!localStorage.getItem('token')) return denied('Inicia sesión con una cuenta de moderador o administrador.');
        try {
            await loadOverview();
            document.getElementById('admin-app').classList.remove('hidden');
        } catch (e) {
            denied(e.status === 403 || e.status === 401 ? null : e.message);
        }
    });
})();
