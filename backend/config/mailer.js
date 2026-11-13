/**
 * config/mailer.js
 * Configura el transporte de Nodemailer usando las variables de entorno.
 *
 * Variables necesarias en .env:
 *   MAIL_HOST     — servidor SMTP (ej. smtp.gmail.com)
 *   MAIL_PORT     — puerto SMTP (587 para TLS, 465 para SSL)
 *   MAIL_SECURE   — "true" solo si usas el puerto 465
 *   MAIL_USER     — dirección de correo remitente
 *   MAIL_PASS     — contraseña o App Password de la cuenta
 *   MAIL_FROM     — nombre visible del remitente (opcional)
 */
const nodemailer = require('nodemailer');

// Escapa texto para insertarlo de forma segura en el HTML del correo
function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

const transporter = nodemailer.createTransport({
    host:   process.env.MAIL_HOST   || 'smtp.gmail.com',
    port:   parseInt(process.env.MAIL_PORT || '587', 10),
    secure: process.env.MAIL_SECURE === 'true',   // true = 465, false = STARTTLS
    auth: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASS,
    },
});

/**
 * Envía el correo de verificación al usuario recién registrado.
 * @param {string} to       - dirección destino
 * @param {string} username - nombre de usuario
 * @param {string} token    - token de verificación (64 hex chars)
 */
async function sendVerificationEmail(to, username, token) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    const verifyUrl  = `${frontendUrl}/verify-email.html?token=${token}`;
    const fromName   = process.env.MAIL_FROM || 're:gaming';

    await transporter.sendMail({
        from: `"${fromName}" <${process.env.MAIL_USER}>`,
        to,
        subject: 'Verifica tu cuenta en re:gaming',
        html: `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#000;font-family:Inter,system-ui,sans-serif;color:#fff;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
    <tr><td align="center">
      <table width="480" cellpadding="0" cellspacing="0"
             style="background:#111;border-radius:24px;border:1px solid rgba(255,255,255,0.08);overflow:hidden;">

        <!-- Header morado -->
        <tr>
          <td style="background:linear-gradient(135deg,#1a0a2e,#0d0d0d);padding:36px 40px;text-align:center;">
            <h1 style="margin:0;font-size:2.2rem;font-weight:800;letter-spacing:-1px;color:#C8A2FF;">
              re:gaming
            </h1>
          </td>
        </tr>

        <!-- Cuerpo -->
        <tr>
          <td style="padding:40px;">
            <h2 style="margin:0 0 12px;font-size:1.4rem;font-weight:700;color:#fff;">
              Hola, ${escapeHtml(username)}👋
            </h2>
            <p style="margin:0 0 24px;color:rgba(255,255,255,0.65);line-height:1.6;">
              Gracias por unirte a la comunidad. Haz clic en el botón de abajo
              para verificar tu dirección de correo y activar tu cuenta.
            </p>

            <!-- Botón -->
            <table cellpadding="0" cellspacing="0" style="margin:0 auto 32px;">
              <tr>
                <td align="center"
                    style="background:#C8A2FF;border-radius:9999px;padding:0;">
                  <a href="${verifyUrl}"
                     style="display:inline-block;padding:14px 36px;color:#000;
                            font-weight:700;font-size:1rem;text-decoration:none;
                            border-radius:9999px;">
                    Verificar mi correo
                  </a>
                </td>
              </tr>
            </table>

            <p style="margin:0 0 8px;color:rgba(255,255,255,0.4);font-size:0.8rem;line-height:1.5;">
              Si el botón no funciona, copia y pega este enlace en tu navegador:
            </p>
            <p style="margin:0 0 32px;word-break:break-all;">
              <a href="${verifyUrl}"
                 style="color:#C8A2FF;font-size:0.8rem;">${verifyUrl}</a>
            </p>

            <hr style="border:none;border-top:1px solid rgba(255,255,255,0.08);margin:0 0 24px;">
            <p style="margin:0;color:rgba(255,255,255,0.3);font-size:0.75rem;line-height:1.5;">
              Este enlace expira en <strong style="color:rgba(255,255,255,0.5);">24 horas</strong>.
              Si no creaste esta cuenta, ignora este mensaje.
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`,
        text: `Hola ${username},\n\nVerifica tu cuenta en re:gaming:\n${verifyUrl}\n\nEste enlace expira en 24 horas.`,
    });
}

module.exports = { transporter, sendVerificationEmail };
