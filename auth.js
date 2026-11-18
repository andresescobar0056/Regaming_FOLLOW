document.addEventListener('DOMContentLoaded', () => {

    const loginForm    = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');

    // =========================================================================
    // LOGIN
    // =========================================================================
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('login-username').value;
            const password = document.getElementById('login-password').value;

            try {
                const response = await fetch('/api/auth/login', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ username, password }),
                });

                const data = await response.json();

                if (data.success) {
                    localStorage.setItem('token',     data.token);
                    localStorage.setItem('isLoggedIn','true');
                    localStorage.setItem('username',  data.user.username);
                    localStorage.setItem('userId',    data.user.id);
                    localStorage.setItem('role',      data.user.role || 'user');
                    if (data.user.profile_image) {
                        localStorage.setItem('profilePic', data.user.profile_image);
                    } else {
                        localStorage.removeItem('profilePic');
                    }

                    if (typeof showAlert !== 'undefined') {
                        await showAlert(`Bienvenido de nuevo, ${data.user.username}`);
                    } else {
                        alert(`Bienvenido de nuevo, ${data.user.username}`);
                    }

                    window.location.href = 'index.html';

                } else if (data.requiresVerification) {
                    // Cuenta existe pero el email no está verificado
                    const emailHint = data.email ? ` (${data.email})` : '';
                    const msg = `${data.message}\n\n¿Quieres que te reenviemos el correo de verificación${emailHint}?`;

                    if (confirm(msg)) {
                        await resendVerificationEmail(data.email || username);
                    }

                } else {
                    if (typeof showAlert !== 'undefined') await showAlert(data.message);
                    else alert(data.message);
                }
            } catch (error) {
                console.log(error);
                if (typeof showAlert !== 'undefined') await showAlert('Error conectando al servidor');
                else alert('Error conectando al servidor');
            }
        });
    }

    // =========================================================================
    // REGISTER
    // =========================================================================
    if (registerForm) {
        const usernameInput = document.getElementById('reg-username');
        const emailInput    = document.getElementById('reg-email');
        const passwordInput = document.getElementById('reg-password');

        // ── Expresiones regulares ─────────────────────────────────────────────
        const USERNAME_REGEX = /^[a-zA-Z0-9\-_.]+$/;
        const EMAIL_REGEX    = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

        // Reglas individuales de contraseña (orden = mismo que en el HTML)
        const PASSWORD_RULES = [
            { id: 'rule-length',  test: (v) => v.length >= 8 && v.length <= 64 },
            { id: 'rule-upper',   test: (v) => /[A-Z]/.test(v) },
            { id: 'rule-lower',   test: (v) => /[a-z]/.test(v) },
            { id: 'rule-number',  test: (v) => /[0-9]/.test(v) },
            { id: 'rule-special', test: (v) => /[^A-Za-z0-9]/.test(v) },
        ];

        const confirmInput = document.getElementById('reg-password-confirm');
        const submitBtn    = document.getElementById('submit-btn');

        // ── Toggle mostrar/ocultar contraseña ─────────────────────────────────
        const toggleBtn  = document.getElementById('toggle-password');
        const eyeOpen    = document.getElementById('eye-open');
        const eyeClosed  = document.getElementById('eye-closed');

        if (toggleBtn && passwordInput) {
            toggleBtn.addEventListener('click', () => {
                const isHidden = passwordInput.type === 'password';
                passwordInput.type = isHidden ? 'text' : 'password';
                eyeOpen  .classList.toggle('hidden',  isHidden);
                eyeClosed.classList.toggle('hidden', !isHidden);
            });
        }

        // ── Toggle mostrar/ocultar confirmación ───────────────────────────────
        const toggleBtnC = document.getElementById('toggle-password-confirm');
        const eyeOpenC   = document.getElementById('eye-open-confirm');
        const eyeClosedC = document.getElementById('eye-closed-confirm');

        if (toggleBtnC && confirmInput) {
            toggleBtnC.addEventListener('click', () => {
                const isHidden = confirmInput.type === 'password';
                confirmInput.type = isHidden ? 'text' : 'password';
                eyeOpenC  .classList.toggle('hidden',  isHidden);
                eyeClosedC.classList.toggle('hidden', !isHidden);
            });
        }

        // ── Helpers de error inline ───────────────────────────────────────────
        function showFieldError(fieldId, errorId, errorTextId, msg) {
            const field     = document.getElementById(fieldId);
            const errorBox  = document.getElementById(errorId);
            const errorText = document.getElementById(errorTextId);
            if (msg) {
                errorText.textContent = msg;
                errorBox.classList.remove('hidden');
                field.classList.add('border-red-400');
                field.classList.remove('border-green-500');
            } else {
                errorBox.classList.add('hidden');
                field.classList.remove('border-red-400');
                field.classList.add('border-green-500');
            }
        }

        function showUsernameError(msg) {
            showFieldError('reg-username', 'username-error', 'username-error-text', msg);
        }

        function showEmailError(msg) {
            showFieldError('reg-email', 'email-error', 'email-error-text', msg);
        }

        function showPasswordError(msg) {
            const errorBox  = document.getElementById('password-error');
            const errorText = document.getElementById('password-error-text');
            if (msg) {
                errorText.textContent = msg;
                errorBox.classList.remove('hidden');
                passwordInput.classList.add('border-red-400');
                passwordInput.classList.remove('border-green-500');
            } else {
                errorBox.classList.add('hidden');
                passwordInput.classList.remove('border-red-400');
                // Solo poner verde si todas las reglas pasan
                if (validatePassword(passwordInput.value) === null) {
                    passwordInput.classList.add('border-green-500');
                }
            }
        }

        function showConfirmError(msg) {
            const errorBox  = document.getElementById('confirm-error');
            const errorText = document.getElementById('confirm-error-text');
            if (msg) {
                errorText.textContent = msg;
                errorBox.classList.remove('hidden');
                confirmInput.classList.add('border-red-400');
                confirmInput.classList.remove('border-green-500');
            } else {
                errorBox.classList.add('hidden');
                confirmInput.classList.remove('border-red-400');
                confirmInput.classList.add('border-green-500');
            }
        }

        // Actualiza el estado del botón según validez de contraseña y coincidencia
        function syncSubmitButton() {
            const passOk  = validatePassword(passwordInput.value) === null;
            const matchOk = confirmInput.value !== '' && confirmInput.value === passwordInput.value;
            const disabled = !passOk || !matchOk;
            submitBtn.disabled = disabled;
            submitBtn.classList.toggle('opacity-50',         disabled);
            submitBtn.classList.toggle('cursor-not-allowed', disabled);
        }
        function updatePasswordRules(value) {
            const rulesBox = document.getElementById('password-rules');
            if (!rulesBox) return;

            if (!value) {
                rulesBox.classList.add('hidden');
                return;
            }
            rulesBox.classList.remove('hidden');

            PASSWORD_RULES.forEach(({ id, test }) => {
                const li   = document.getElementById(id);
                if (!li) return;
                const icon = li.querySelector('.rule-icon');
                const ok   = test(value);

                if (ok) {
                    li.classList.remove('text-gray-400', 'text-red-400');
                    li.classList.add('text-green-400');
                    icon.textContent = '✓';
                } else {
                    li.classList.remove('text-gray-400', 'text-green-400');
                    li.classList.add('text-red-400');
                    icon.textContent = '✗';
                }
            });
        }

        // ── Validadores puros ─────────────────────────────────────────────────
        function validateUsername(value) {
            if (!value)               return 'El nombre de usuario es obligatorio.';
            if (value.includes(' '))  return 'El nombre de usuario no puede contener espacios.';
            if (value.length < 3)     return 'Mínimo 3 caracteres.';
            if (value.length > 20)    return 'Máximo 20 caracteres.';
            if (!USERNAME_REGEX.test(value))
                return 'Solo se permiten letras, números, guion (-), guion bajo (_) y punto (.).';
            return null;
        }

        function validateEmail(value) {
            if (!value)                    return 'El correo electrónico es obligatorio.';
            if (!EMAIL_REGEX.test(value))  return 'Introduce un correo electrónico válido (ej. usuario@dominio.com).';
            return null;
        }

        function validatePassword(value) {
            if (!value)              return 'La contraseña es obligatoria.';
            if (value.length < 8)    return 'La contraseña debe tener al menos 8 caracteres.';
            if (value.length > 64)   return 'La contraseña no puede superar los 64 caracteres.';
            if (!/[A-Z]/.test(value)) return 'Debe incluir al menos una letra mayúscula.';
            if (!/[a-z]/.test(value)) return 'Debe incluir al menos una letra minúscula.';
            if (!/[0-9]/.test(value)) return 'Debe incluir al menos un número.';
            if (!/[^A-Za-z0-9]/.test(value)) return 'Debe incluir al menos un carácter especial (!@#$%…).';
            return null;
        }

        function validateConfirm(password, confirm) {
            if (!confirm) return 'Debes confirmar la contraseña.';
            if (password !== confirm) return 'Las contraseñas no coinciden.';
            return null;
        }

        // ── Validación en tiempo real ─────────────────────────────────────────
        if (usernameInput) {
            usernameInput.addEventListener('input', () => {
                showUsernameError(validateUsername(usernameInput.value.trim()));
            });
        }

        if (emailInput) {
            emailInput.addEventListener('input', () => {
                showEmailError(validateEmail(emailInput.value.trim()));
            });
            emailInput.addEventListener('blur', () => {
                showEmailError(validateEmail(emailInput.value.trim()));
            });
        }

        if (passwordInput) {
            passwordInput.addEventListener('input', () => {
                const val = passwordInput.value;
                updatePasswordRules(val);
                // Limpiar error de submit mientras corrige
                if (validatePassword(val) === null) {
                    showPasswordError(null);
                } else {
                    document.getElementById('password-error').classList.add('hidden');
                    passwordInput.classList.remove('border-red-400', 'border-green-500');
                }
                // Re-validar confirmación si ya tiene valor
                if (confirmInput.value) {
                    const matchErr = validateConfirm(val, confirmInput.value);
                    showConfirmError(matchErr);
                }
                syncSubmitButton();
            });
        }

        if (confirmInput) {
            confirmInput.addEventListener('input', () => {
                const matchErr = validateConfirm(passwordInput.value, confirmInput.value);
                showConfirmError(matchErr);
                syncSubmitButton();
            });
        }

        // Inicializar botón deshabilitado hasta que todo sea válido
        syncSubmitButton();

        // ── Submit ────────────────────────────────────────────────────────────
        registerForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const username = document.getElementById('reg-username').value.trim();
            const email    = document.getElementById('reg-email').value.trim();
            const password = document.getElementById('reg-password').value;
            const confirm  = document.getElementById('reg-password-confirm').value;

            // Validaciones frontend — ejecutar todas antes de cortar
            const usernameErr = validateUsername(username);
            const emailErr    = validateEmail(email);
            const passwordErr = validatePassword(password);
            const confirmErr  = validateConfirm(password, confirm);

            showUsernameError(usernameErr);
            showEmailError(emailErr);
            showPasswordError(passwordErr);
            showConfirmError(confirmErr);

            if (usernameErr) { usernameInput.focus(); return; }
            if (emailErr)    { emailInput.focus();    return; }
            if (passwordErr) { passwordInput.focus(); return; }
            if (confirmErr)  { confirmInput.focus();  return; }

            try {
                const response = await fetch('/api/auth/register', {
                    method:  'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body:    JSON.stringify({ username, email, password, confirmPassword: confirm }),
                });

                const data = await response.json();

                if (data.success && data.requiresVerification) {
                    registerForm.innerHTML = `
                        <div class="text-center py-4">
                            <div class="w-16 h-16 rounded-full bg-primary/10 border border-primary/30 flex items-center justify-center mx-auto mb-5">
                                <svg xmlns="http://www.w3.org/2000/svg" class="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"/>
                                </svg>
                            </div>
                            <h3 class="text-xl font-bold text-white mb-2">¡Revisa tu correo!</h3>
                            <p class="text-gray-400 text-sm leading-relaxed mb-6">
                                Te hemos enviado un enlace de verificación a<br>
                                <strong class="text-primary">${email}</strong><br><br>
                                Haz clic en el enlace para activar tu cuenta.<br>
                                <span class="text-xs text-gray-500">El enlace expira en 24 horas.</span>
                            </p>
                            <button type="button" onclick="resendVerificationEmail('${email}', this)"
                                class="text-sm text-primary hover:text-primary-dark underline transition">
                                ¿No lo recibiste? Reenviar correo
                            </button>
                        </div>
                    `;

                } else if (data.success) {
                    window.location.href = 'index.html';

                } else {
                    if (data.field === 'username') {
                        showUsernameError(data.message);
                        usernameInput.focus();
                    } else if (data.field === 'email') {
                        showEmailError(data.message);
                        emailInput.focus();
                    } else if (data.field === 'password') {
                        showPasswordError(data.message);
                        passwordInput.focus();
                    } else if (data.field === 'confirmPassword') {
                        showConfirmError(data.message);
                        confirmInput.focus();
                    } else {
                        if (typeof showAlert !== 'undefined') await showAlert(data.message);
                        else alert(data.message);
                    }
                }
            } catch (error) {
                console.log(error);
                if (typeof showAlert !== 'undefined') await showAlert('Error conectando al servidor');
                else alert('Error conectando al servidor');
            }
        });
    }

});

// =============================================================================
// Reenvío de verificación (accesible desde login y register)
// =============================================================================
window.resendVerificationEmail = async function(email, btnElement) {
    if (btnElement) {
        btnElement.disabled = true;
        btnElement.textContent = 'Enviando…';
    }

    try {
        const res  = await fetch('/api/auth/resend-verification', {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify({ email }),
        });
        const data = await res.json();

        const msg = data.success
            ? '✅ Correo reenviado. Revisa tu bandeja de entrada (y spam).'
            : (data.message || 'Error al reenviar. Inténtalo de nuevo.');

        if (typeof showAlert !== 'undefined') await showAlert(msg);
        else alert(msg);

    } catch {
        if (typeof showAlert !== 'undefined') await showAlert('Error de conexión. Inténtalo de nuevo.');
        else alert('Error de conexión. Inténtalo de nuevo.');
    } finally {
        if (btnElement) {
            btnElement.disabled = false;
            btnElement.textContent = '¿No lo recibiste? Reenviar correo';
        }
    }
};

// =============================================================================
// Helper para requests autenticados a la API
// =============================================================================
window.apiFetch = async function(endpoint, options = {}) {
    const token = localStorage.getItem('token');
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
    };

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(endpoint, { ...options, headers });

    if (response.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('isLoggedIn');
        localStorage.removeItem('username');
        localStorage.removeItem('userId');
        localStorage.removeItem('role');
        window.location.href = 'login.html';
        throw new Error('Sesión expirada');
    }

    return response.json();
};
