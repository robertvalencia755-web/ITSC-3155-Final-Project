import { Router } from 'express';
import { sql } from 'kysely';
import { createHash, randomInt } from 'node:crypto';
import { Resend } from 'resend';
import { db } from '../db/database.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { endSession, requireAuth, startSession } from '../auth/session.js';
import { normalizeEmail, PASSWORD_MAX, validateSignup } from '../Validation/authValidation.js';

const router = Router();
const resend = new Resend(process.env.RESEND_API_KEY);

// Checked against when the account is unknown, so a wrong email or username takes as long as a
// wrong password and response time does not reveal which accounts exist.
const DUMMY_HASH = hashPassword('not-a-real-password');

// Postgres error code for a unique constraint violation.
const UNIQUE_VIOLATION = '23505';

// OTP lifetime in milliseconds (10 minutes).
const OTP_TTL_MS = 10 * 60 * 1000;

// POST /api/auth/signup  { email, username, password }
// Creates the account and signs it in.
router.post('/signup', async (req, res, next) => {
  const result = validateSignup(req.body);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  const { email, username, password } = result.value;

  try {
    const taken = await db
      .selectFrom('users')
      .select(['email', 'username'])
      .where((eb) =>
        eb.or([
          eb('email', '=', email),
          eb(sql`lower(username)`, '=', username.toLowerCase()),
        ])
      )
      .executeTakeFirst();
    if (taken) {
      res.status(409).json({
        error: taken.email === email
          ? 'An account with that email already exists'
          : 'That username is taken',
      });
      return;
    }

    const user = await db
      .insertInto('users')
      .values({ email, username, password_hash: await hashPassword(password) })
      .returning(['user_id', 'username', 'email', 'created_at'])
      .executeTakeFirstOrThrow();

    await startSession(res, user.user_id);
    res.status(201).json({ ...user, uncc_verified: false });
  } catch (error) {
    // Two sign-ups for the same name at the same moment: the second hits the unique constraint.
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
      res.status(409).json({ error: 'That email or username is already in use' });
      return;
    }
    next(error);
  }
});

// POST /api/auth/login  { login, password }
// login is an email or a username. A body with "email" instead of "login" also works.
router.post('/login', async (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const login = body.login ?? body.email;
  const password = body.password;
  if (
    typeof login !== 'string' ||
    login.trim() === '' ||
    typeof password !== 'string' ||
    password === '' ||
    password.length > PASSWORD_MAX
  ) {
    res.status(400).json({ error: 'Enter your email or username and your password' });
    return;
  }

  try {
    const value = login.trim();
    const user = await db
      .selectFrom('users as u')
      .select(['u.user_id', 'u.username', 'u.email', 'u.created_at', 'u.password_hash', sql<boolean>`u.uncc_verified_at is not null`.as('uncc_verified')])
      .where(
        value.includes('@')
          ? (eb) => eb('u.email', '=', normalizeEmail(value))
          : (eb) => eb(sql`lower(u.username)`, '=', value.toLowerCase())
      )
      .executeTakeFirst();

    const matches = await verifyPassword(password, user?.password_hash ?? (await DUMMY_HASH));
    if (!user || !matches) {
      // Same message either way, so the form does not confirm which accounts exist.
      res.status(401).json({ error: 'Incorrect email, username or password' });
      return;
    }

    await startSession(res, user.user_id);
    const { password_hash: _hash, ...publicUser } = user;
    res.json(publicUser);
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    await endSession(req, res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

// GET /api/auth/me
// The signed-in user, or 401. Pages call this to decide what to show.
router.get('/me', requireAuth, (req, res) => {
  res.json(req.user);
});

// ── Forgot / Reset Password ───────────────────────────────────────────────────

// POST /api/auth/forgot-password  { email }
// Sends a 6-digit OTP to the address if it belongs to a registered account.
// Always returns 200 regardless of whether the email exists (prevents enumeration).
router.post('/forgot-password', async (req, res, next) => {
  const raw = (req.body as Record<string, unknown>)?.email;
  const email = typeof raw === 'string' ? normalizeEmail(raw) : '';

  if (!email) {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }

  try {
    const user = await db
      .selectFrom('users')
      .select(['user_id', 'username'])
      .where('email', '=', email)
      .executeTakeFirst();

    if (user) {
      // Generate a 6-digit OTP and store its SHA-256 hash.
      const otp = String(randomInt(100000, 1000000));
      const tokenHash = createHash('sha256').update(otp).digest('hex');
      const expiresAt = new Date(Date.now() + OTP_TTL_MS);

      // Expire any previous unused tokens for this user first.
      await db
        .updateTable('password_reset_tokens')
        .set({ used_at: new Date() })
        .where('user_id', '=', user.user_id)
        .where('used_at', 'is', null)
        .execute();

      await db
        .insertInto('password_reset_tokens')
        .values({ user_id: user.user_id, token_hash: tokenHash, expires_at: expiresAt })
        .execute();

      const { error: sendError } = await resend.emails.send({
        from: 'CourseLens <noreply@courselens.shop>',
        to: email,
        subject: 'Your CourseLens password reset code',
        html: `
          <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
            <h2 style="color:#005035">Password Reset</h2>
            <p>Hi ${user.username},</p>
            <p>Use the code below to reset your CourseLens password. It expires in <strong>10 minutes</strong>.</p>
            <div style="font-size:36px;font-weight:bold;letter-spacing:8px;text-align:center;
                        background:#f4f6f5;border-radius:8px;padding:20px;margin:24px 0;color:#005035">
              ${otp}
            </div>
            <p style="color:#666;font-size:13px">If you didn't request this, you can safely ignore this email.</p>
          </div>
        `,
      });
      if (sendError) {
        console.error('[Resend] Failed to send password reset email:', sendError);
      }
    }

    // Always 200 — do not reveal whether the email is registered.
    res.json({ message: 'If that email is registered, a reset code has been sent.' });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/verify-reset-code  { email, code }
// Validates the OTP and returns a short-lived reset token the client uses next.
router.post('/verify-reset-code', async (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email  = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const code   = typeof body.code  === 'string' ? body.code.trim() : '';

  if (!email || !code) {
    res.status(400).json({ error: 'Email and code are required.' });
    return;
  }

  try {
    const user = await db
      .selectFrom('users')
      .select('user_id')
      .where('email', '=', email)
      .executeTakeFirst();

    if (!user) {
      res.status(400).json({ error: 'Invalid or expired code.' });
      return;
    }

    const tokenHash = createHash('sha256').update(code).digest('hex');
    const record = await db
      .selectFrom('password_reset_tokens')
      .select(['id', 'expires_at'])
      .where('user_id', '=', user.user_id)
      .where('token_hash', '=', tokenHash)
      .where('used_at', 'is', null)
      .executeTakeFirst();

    if (!record || new Date(record.expires_at) < new Date()) {
      res.status(400).json({ error: 'Invalid or expired code.' });
      return;
    }

    // Mark this OTP as used so it cannot be replayed.
    await db
      .updateTable('password_reset_tokens')
      .set({ used_at: new Date() })
      .where('id', '=', record.id)
      .execute();

    // Issue a fresh short-lived reset token (also hashed) the client passes to /reset-password.
    const resetToken = String(randomInt(0, 2 ** 48)).padStart(15, '0') + String(user.user_id);
    const resetHash  = createHash('sha256').update(resetToken).digest('hex');
    const resetExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 min

    await db
      .insertInto('password_reset_tokens')
      .values({ user_id: user.user_id, token_hash: resetHash, expires_at: resetExpiry })
      .execute();

    res.json({ resetToken });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/reset-password  { email, resetToken, newPassword }
// Sets the new password if the reset token is valid.
router.post('/reset-password', async (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const email       = typeof body.email       === 'string' ? normalizeEmail(body.email) : '';
  const resetToken  = typeof body.resetToken  === 'string' ? body.resetToken.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!email || !resetToken || !newPassword) {
    res.status(400).json({ error: 'Email, reset token, and new password are required.' });
    return;
  }
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (newPassword.length > PASSWORD_MAX) {
    res.status(400).json({ error: 'Password is too long.' });
    return;
  }

  try {
    const user = await db
      .selectFrom('users')
      .select('user_id')
      .where('email', '=', email)
      .executeTakeFirst();

    if (!user) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }

    const resetHash = createHash('sha256').update(resetToken).digest('hex');
    const record = await db
      .selectFrom('password_reset_tokens')
      .select(['id', 'expires_at'])
      .where('user_id', '=', user.user_id)
      .where('token_hash', '=', resetHash)
      .where('used_at', 'is', null)
      .executeTakeFirst();

    if (!record || new Date(record.expires_at) < new Date()) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }

    // Consume the reset token and update the password in one go.
    await db
      .updateTable('password_reset_tokens')
      .set({ used_at: new Date() })
      .where('id', '=', record.id)
      .execute();

    await db
      .updateTable('users')
      .set({ password_hash: await hashPassword(newPassword) })
      .where('user_id', '=', user.user_id)
      .execute();

    // Invalidate all existing sessions so old devices are logged out.
    await db
      .deleteFrom('sessions')
      .where('user_id', '=', user.user_id)
      .execute();

    res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    next(error);
  }
});

export default router;
