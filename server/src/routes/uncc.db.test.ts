// UNCC verification against the local database. Same setup as api.db.test.ts:
// docker compose up -d, npm run db:migrate, npm run db:seed, then npm run test:db.
// Each test signs up its own throwaway accounts and deletes them afterwards.
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { db } from '../db/database.js';

const createdUserIds: number[] = [];

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await db.deleteFrom('users').where('user_id', 'in', createdUserIds).execute();
  }
  await db.destroy();
});

// Signs up a fresh account and returns its session cookie.
async function newAccount(): Promise<string> {
  const name = `uncc_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const signup = await request(app)
    .post('/api/auth/signup')
    .send({ email: `${name}@example.com`, username: name.slice(0, 30), password: 'password123' });
  createdUserIds.push(signup.body.user_id);
  const cookies = signup.headers['set-cookie'] as unknown as string[];
  return cookies[0].split(';')[0];
}

function uniqueUnccEmail(): string {
  return `t${Date.now()}${Math.floor(Math.random() * 1e6)}@charlotte.edu`;
}

describe('UNCC verification', () => {
  it('needs a signed-in user', async () => {
    expect((await request(app).get('/api/auth/uncc')).status).toBe(401);
    expect((await request(app).post('/api/auth/uncc/start').send({ email: 'a@charlotte.edu' })).status).toBe(401);
  });

  it('refuses addresses outside charlotte.edu and uncc.edu', async () => {
    const cookie = await newAccount();
    const response = await request(app)
      .post('/api/auth/uncc/start')
      .set('Cookie', cookie)
      .send({ email: 'someone@gmail.com' });
    expect(response.status).toBe(400);
  });

  it('verifies with the emailed code, shows on /me and the public profile, then unlinks', async () => {
    const cookie = await newAccount();
    const email = uniqueUnccEmail();

    const start = await request(app).post('/api/auth/uncc/start').set('Cookie', cookie).send({ email });
    expect(start.status).toBe(202);
    expect(start.body.sent_to).toBe(email);
    expect(start.body.dev_code).toMatch(/^\d{6}$/);

    const pending = await request(app).get('/api/auth/uncc').set('Cookie', cookie);
    expect(pending.body).toMatchObject({ verified: false, pending: { uncc_email: email } });

    const confirm = await request(app)
      .post('/api/auth/uncc/confirm')
      .set('Cookie', cookie)
      .send({ code: start.body.dev_code });
    expect(confirm.status).toBe(200);
    expect(confirm.body).toMatchObject({ verified: true, uncc_email: email });

    const status = await request(app).get('/api/auth/uncc').set('Cookie', cookie);
    expect(status.body).toMatchObject({ verified: true, uncc_email: email, pending: null });

    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.uncc_verified).toBe(true);
    const profile = await request(app).get(`/api/users/${me.body.user_id}`);
    expect(profile.body.uncc_verified).toBe(true);
    expect(profile.body).not.toHaveProperty('uncc_email');

    const unlink = await request(app).delete('/api/auth/uncc').set('Cookie', cookie);
    expect(unlink.status).toBe(204);
    const after = await request(app).get('/api/auth/uncc').set('Cookie', cookie);
    expect(after.body).toMatchObject({ verified: false, uncc_email: null });
  });

  it('rejects a wrong code and throws the code away after five misses', async () => {
    const cookie = await newAccount();
    const start = await request(app)
      .post('/api/auth/uncc/start')
      .set('Cookie', cookie)
      .send({ email: uniqueUnccEmail() });
    const wrong = start.body.dev_code === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 4; attempt++) {
      const response = await request(app).post('/api/auth/uncc/confirm').set('Cookie', cookie).send({ code: wrong });
      expect(response.status).toBe(400);
      expect(response.body.attempts_left).toBe(5 - attempt);
    }
    const fifth = await request(app).post('/api/auth/uncc/confirm').set('Cookie', cookie).send({ code: wrong });
    expect(fifth.body.error).toMatch(/Too many/);

    // The right code no longer works either.
    const late = await request(app)
      .post('/api/auth/uncc/confirm')
      .set('Cookie', cookie)
      .send({ code: start.body.dev_code });
    expect(late.status).toBe(400);
  });

  it('asks for a minute between codes', async () => {
    const cookie = await newAccount();
    const email = uniqueUnccEmail();
    await request(app).post('/api/auth/uncc/start').set('Cookie', cookie).send({ email });
    const again = await request(app).post('/api/auth/uncc/start').set('Cookie', cookie).send({ email });
    expect(again.status).toBe(429);
  });

  it('marks reviews by verified students', async () => {
    const course = await request(app).get('/api/courses').query({ q: 'ITSC 2214' });
    const reviews = await request(app).get(`/api/courses/${course.body[0].course_id}/reviews`);
    const maya = reviews.body.find((r: { username: string }) => r.username === 'maya_cs');
    expect(maya?.uncc_verified).toBe(true);
    for (const review of reviews.body) {
      expect(typeof review.uncc_verified).toBe('boolean');
    }
  });

  it('will not link one address to two accounts', async () => {
    const email = uniqueUnccEmail();
    const first = await newAccount();
    const start = await request(app).post('/api/auth/uncc/start').set('Cookie', first).send({ email });
    await request(app).post('/api/auth/uncc/confirm').set('Cookie', first).send({ code: start.body.dev_code });

    const second = await newAccount();
    const taken = await request(app).post('/api/auth/uncc/start').set('Cookie', second).send({ email });
    expect(taken.status).toBe(409);
  });
});
