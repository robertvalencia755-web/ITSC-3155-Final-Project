import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { requireAuth } from '../auth/session.js';
import { mailIsConsoleOnly, sendMail } from '../auth/mailer.js';
import { CODE_LENGTH, normalizeCode, validateUnccEmail } from '../Validation/unccValidation.js';

const router = Router();

const CODE_MINUTES = 15;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const UNIQUE_VIOLATION = '23505';

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function newCode(): string {
  return String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
}

// Every route here acts on the signed-in user's own verification.
router.use(requireAuth);

// GET /api/auth/uncc
// { verified, uncc_email, verified_at, pending: { uncc_email, expires_at } | null }
router.get('/', async (req, res, next) => {
  try {
    const user = await db
      .selectFrom('users')
      .select(['uncc_email', 'uncc_verified_at'])
      .where('user_id', '=', req.user!.user_id)
      .executeTakeFirstOrThrow();
    const pending = await db
      .selectFrom('uncc_verifications')
      .select(['uncc_email', 'expires_at'])
      .where('user_id', '=', req.user!.user_id)
      .where('expires_at', '>', sql<Date>`now()`)
      .executeTakeFirst();

    res.json({
      verified: user.uncc_verified_at !== null,
      uncc_email: user.uncc_email,
      verified_at: user.uncc_verified_at,
      pending: pending ?? null,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/uncc/start  { email }
// Sends a six-digit code to a @charlotte.edu or @uncc.edu address. Replaces any earlier code.
router.post('/start', async (req, res, next) => {
  const result = validateUnccEmail(req.body?.email);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  const email = result.value;
  const userId = req.user!.user_id;

  try {
    const owner = await db
      .selectFrom('users')
      .select('user_id')
      .where('uncc_email', '=', email)
      .executeTakeFirst();
    if (owner && owner.user_id !== userId) {
      res.status(409).json({ error: 'That UNCC address is already linked to another account' });
      return;
    }
    if (owner) {
      res.status(409).json({ error: 'That address is already verified on your account' });
      return;
    }

    // One email a minute, so the button cannot be used to flood a student's inbox.
    const recent = await db
      .selectFrom('uncc_verifications')
      .select('user_id')
      .where('user_id', '=', userId)
      .where('created_at', '>', sql<Date>`now() - make_interval(secs => ${RESEND_SECONDS})`)
      .executeTakeFirst();
    if (recent) {
      res.status(429).json({ error: `Wait a minute before asking for another code` });
      return;
    }

    const code = newCode();
    const expiresAt = new Date(Date.now() + CODE_MINUTES * 60 * 1000);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('uncc_verifications').where('user_id', '=', userId).execute();
      await trx
        .insertInto('uncc_verifications')
        .values({ user_id: userId, uncc_email: email, code_hash: hashCode(code), expires_at: expiresAt })
        .execute();
    });

    await sendMail({
      to: email,
      subject: 'Your CourseLens verification code',
      text: `Your CourseLens UNCC verification code is ${code}. It expires in ${CODE_MINUTES} minutes.`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
          <h2 style="color:#005035">UNCC Student Verification</h2>
          <p>Use the code below to verify your UNC Charlotte email address on CourseLens. It expires in <strong>${CODE_MINUTES} minutes</strong>.</p>
          <div style="font-size:36px;font-weight:bold;letter-spacing:8px;text-align:center;
                      background:#f4f6f5;border-radius:8px;padding:20px;margin:24px 0;color:#005035">
            ${code}
          </div>
          <p style="color:#666;font-size:13px">If you didn't request this, you can safely ignore this email.</p>
        </div>
      `,
    });

    res.status(202).json({
      sent_to: email,
      expires_at: expiresAt,
      ...(mailIsConsoleOnly() ? { dev_code: code } : {}),
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/auth/uncc/confirm  { code }
// Checks the code. On a match the address is linked and the account is marked verified.
router.post('/confirm', async (req, res, next) => {
  const code = normalizeCode(req.body?.code);
  if (!code) {
    res.status(400).json({ error: `Enter the ${CODE_LENGTH}-digit code from the email` });
    return;
  }
  const userId = req.user!.user_id;

  try {
    const pending = await db
      .selectFrom('uncc_verifications')
      .selectAll()
      .where('user_id', '=', userId)
      .executeTakeFirst();
    if (!pending || pending.expires_at.getTime() <= Date.now()) {
      res.status(400).json({ error: 'That code has expired. Ask for a new one.' });
      return;
    }

    const matches = timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(pending.code_hash));
    if (!matches) {
      const attempts = pending.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        // Too many guesses: throw the code away so the next try needs a fresh email.
        await db.deleteFrom('uncc_verifications').where('user_id', '=', userId).execute();
        res.status(400).json({ error: 'Too many wrong codes. Ask for a new one.' });
        return;
      }
      await db
        .updateTable('uncc_verifications')
        .set({ attempts })
        .where('user_id', '=', userId)
        .execute();
      res.status(400).json({ error: 'That code is not right', attempts_left: MAX_ATTEMPTS - attempts });
      return;
    }

    const verified = await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('uncc_verifications').where('user_id', '=', userId).execute();
      return trx
        .updateTable('users')
        .set({ uncc_email: pending.uncc_email, uncc_verified_at: new Date() })
        .where('user_id', '=', userId)
        .returning(['uncc_email', 'uncc_verified_at as verified_at'])
        .executeTakeFirstOrThrow();
    });

    res.json({ verified: true, ...verified });
  } catch (error) {
    // Someone else verified the same address between start and confirm.
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
      res.status(409).json({ error: 'That UNCC address is already linked to another account' });
      return;
    }
    next(error);
  }
});

// DELETE /api/auth/uncc
// Unlinks the address and removes the verified status, plus any code still pending.
router.delete('/', async (req, res, next) => {
  const userId = req.user!.user_id;
  try {
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('uncc_verifications').where('user_id', '=', userId).execute();
      await trx
        .updateTable('users')
        .set({ uncc_email: null, uncc_verified_at: null })
        .where('user_id', '=', userId)
        .execute();
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
