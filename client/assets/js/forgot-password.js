const API_URL = 'http://localhost:3000/api';

// ── DOM refs ─────────────────────────────────────────────────────────────────
const stepEmail    = document.querySelector('#step-email');
const stepCode     = document.querySelector('#step-code');
const stepPassword = document.querySelector('#step-password');
const stepSuccess  = document.querySelector('#step-success');

const emailForm      = document.querySelector('#email-form');
const emailInput     = document.querySelector('#reset-email');
const emailError     = document.querySelector('#email-form-error');
const sendCodeBtn    = document.querySelector('#send-code-btn');

const codeForm       = document.querySelector('#code-form');
const otpInput       = document.querySelector('#otp-input');
const codeError      = document.querySelector('#code-form-error');
const verifyCodeBtn  = document.querySelector('#verify-code-btn');
const resendCodeLink = document.querySelector('#resend-code-link');
const codeSubtitle   = document.querySelector('#code-subtitle');

const passwordForm    = document.querySelector('#password-form');
const newPasswordInput     = document.querySelector('#new-password');
const confirmPasswordInput = document.querySelector('#confirm-new-password');
const passwordError        = document.querySelector('#password-form-error');
const resetPasswordBtn     = document.querySelector('#reset-password-btn');

// State shared between steps
let confirmedEmail = '';
let resetToken     = '';

// ── Helpers ───────────────────────────────────────────────────────────────────
function showStep(step) {
    [stepEmail, stepCode, stepPassword, stepSuccess].forEach((s) => {
        if (s) s.hidden = true;
    });
    if (step) step.hidden = false;
}

function showError(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
}

function clearError(el) {
    if (!el) return;
    el.textContent = '';
    el.hidden = true;
}

function setLoading(btn, loading, label) {
    if (!btn) return;
    btn.disabled = loading;
    btn.textContent = loading ? 'Please wait...' : label;
}

// ── Step 1: Send OTP ──────────────────────────────────────────────────────────
async function sendResetCode(email) {
    const res = await fetch(`${API_URL}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to send reset code.');
    }
}

if (emailForm) {
    emailForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearError(emailError);

        const email = emailInput?.value.trim() ?? '';
        if (!email) {
            showError(emailError, 'Please enter your email address.');
            return;
        }

        setLoading(sendCodeBtn, true, 'Send Reset Code');
        try {
            await sendResetCode(email);
            confirmedEmail = email;
            if (codeSubtitle) {
                codeSubtitle.textContent = `We sent a 6-digit code to ${email}. It expires in 10 minutes.`;
            }
            showStep(stepCode);
            otpInput?.focus();
        } catch (err) {
            showError(emailError, err.message);
        } finally {
            setLoading(sendCodeBtn, false, 'Send Reset Code');
        }
    });
}

// ── Step 1 → resend link (goes back to step 2 after re-sending) ───────────────
if (resendCodeLink) {
    resendCodeLink.addEventListener('click', async (e) => {
        e.preventDefault();
        clearError(codeError);
        resendCodeLink.textContent = 'Sending...';
        try {
            await sendResetCode(confirmedEmail);
            if (otpInput) otpInput.value = '';
            if (codeSubtitle) {
                codeSubtitle.textContent = `A new code has been sent to ${confirmedEmail}. It expires in 10 minutes.`;
            }
        } catch (err) {
            showError(codeError, err.message);
        } finally {
            resendCodeLink.textContent = 'Resend code';
        }
    });
}

// ── Step 2: Verify OTP ────────────────────────────────────────────────────────
if (codeForm) {
    codeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearError(codeError);

        const code = otpInput?.value.trim() ?? '';
        if (!/^\d{6}$/.test(code)) {
            showError(codeError, 'Please enter the 6-digit code from your email.');
            return;
        }

        setLoading(verifyCodeBtn, true, 'Verify Code');
        try {
            const res = await fetch(`${API_URL}/auth/verify-reset-code`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: confirmedEmail, code }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Invalid or expired code.');

            resetToken = data.resetToken;
            showStep(stepPassword);
            newPasswordInput?.focus();
        } catch (err) {
            showError(codeError, err.message);
        } finally {
            setLoading(verifyCodeBtn, false, 'Verify Code');
        }
    });
}

// ── Step 3: Set new password ──────────────────────────────────────────────────
if (passwordForm) {
    passwordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearError(passwordError);

        const newPw     = newPasswordInput?.value ?? '';
        const confirmPw = confirmPasswordInput?.value ?? '';

        if (newPw.length < 8) {
            showError(passwordError, 'Password must be at least 8 characters.');
            return;
        }
        if (newPw !== confirmPw) {
            showError(passwordError, 'Passwords do not match.');
            return;
        }

        setLoading(resetPasswordBtn, true, 'Set New Password');
        try {
            const res = await fetch(`${API_URL}/auth/reset-password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: confirmedEmail, resetToken, newPassword: newPw }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Failed to reset password.');

            showStep(stepSuccess);
        } catch (err) {
            showError(passwordError, err.message);
        } finally {
            setLoading(resetPasswordBtn, false, 'Set New Password');
        }
    });
}

// Start on step 1
showStep(stepEmail);
