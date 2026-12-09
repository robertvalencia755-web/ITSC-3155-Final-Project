import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type { NextFunction, Request, Response } from 'express';

const { mockDb, state } = vi.hoisted(() => {
  process.env.RESEND_API_KEY ||= 're_test_key';

  const state = {
    currentUser: undefined as
      | {
          user_id: number;
          username: string;
          email: string;
          created_at: Date;
          is_admin: boolean;
          uncc_verified: boolean;
        }
      | undefined,
    courseReviews: [
      {
        review_id: 1,
        user_id: 7,
        professor_id: 5,
        course_id: 10,
        date_written: '2026-10-01',
        overall_rating: 5,
        grade: 'A',
        difficulty: 3,
        textbook_used: false,
        semester: 'Fall 2026',
        workload: 'Moderate',
        skills: ['SQL'],
        time_commitment: 6,
        usefulness: 5,
        review_text: 'Anonymous review text',
        is_anonymous: true,
        username: 'maya_cs',
        professor_name: 'Alice Moreno',
        uncc_verified: true,
      },
      {
        review_id: 2,
        user_id: 8,
        professor_id: 5,
        course_id: 10,
        date_written: '2026-10-02',
        overall_rating: 4,
        grade: 'B',
        difficulty: 4,
        textbook_used: true,
        semester: 'Fall 2026',
        workload: 'Heavy',
        skills: ['Git'],
        time_commitment: 8,
        usefulness: 4,
        review_text: 'Public review text',
        is_anonymous: false,
        username: 'public_student',
        professor_name: 'Alice Moreno',
        uncc_verified: false,
      },
    ],
    insertedReview: null as Record<string, unknown> | null,
    updatedReview: null as Record<string, unknown> | null,
    userReviewsQueryFiltered: false,
  };

  function buildSelectChain(table: string) {
    let whereFilters: Array<[string, unknown]> = [];
    const chain: Record<string, any> = {
      innerJoin: () => chain,
      leftJoin: () => chain,
      select: () => chain,
      selectAll: () => chain,
      where: (col: string, _op: string, val: unknown) => {
        whereFilters.push([col, val]);
        if (table.startsWith('reviews') && col === 'r.is_anonymous' && val === false) {
          state.userReviewsQueryFiltered = true;
        }
        return chain;
      },
      groupBy: () => chain,
      orderBy: () => chain,
      execute: async () => {
        if (table.startsWith('reviews')) {
          if (state.userReviewsQueryFiltered) {
            return state.courseReviews.filter((r) => !r.is_anonymous);
          }
          return state.courseReviews;
        }
        return [];
      },
      executeTakeFirst: async () => {
        if (table === 'professors') return { professor_id: 5 };
        if (table === 'courses') return { course_id: 10 };
        if (table === 'reviews') {
          return { review_id: 1, user_id: 7, course_id: 10, professor_id: 5 };
        }
        return undefined;
      },
    };
    return chain;
  }

  function buildInsertChain(table: string) {
    let insertedValues: Record<string, unknown> = {};
    const chain: Record<string, any> = {
      values: (vals: Record<string, unknown>) => {
        insertedValues = vals;
        return chain;
      },
      onConflict: () => chain,
      returningAll: () => chain,
      execute: async () => [],
      executeTakeFirstOrThrow: async () => {
        if (table === 'reviews') {
          state.insertedReview = { review_id: 99, date_written: '2026-12-09', ...insertedValues };
          return state.insertedReview;
        }
        return insertedValues;
      },
    };
    return chain;
  }

  function buildUpdateChain(table: string) {
    let updatedValues: Record<string, unknown> = {};
    const chain: Record<string, any> = {
      set: (vals: Record<string, unknown>) => {
        updatedValues = vals;
        return chain;
      },
      where: () => chain,
      returningAll: () => chain,
      executeTakeFirstOrThrow: async () => {
        if (table === 'reviews') {
          state.updatedReview = { review_id: 1, ...updatedValues };
          return state.updatedReview;
        }
        return updatedValues;
      },
    };
    return chain;
  }

  const mockDb: Record<string, any> = {
    selectFrom: (table: string) => buildSelectChain(table),
    insertInto: (table: string) => buildInsertChain(table),
    updateTable: (table: string) => buildUpdateChain(table),
    transaction: () => ({
      execute: async (fn: (trx: typeof mockDb) => Promise<unknown>) => fn(mockDb),
    }),
  };

  return { mockDb, state };
});

vi.mock('../db/database.js', () => ({
  db: mockDb,
}));

vi.mock('../auth/session.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auth/session.js')>();
  return {
    ...actual,
    loadUser: (req: Request, _res: Response, next: NextFunction) => {
      req.user = state.currentUser;
      next();
    },
  };
});

import app from '../app.js';
import { sanitizeReviewForViewer } from './helpers.js';

describe('Anonymous reviews', () => {
  beforeEach(() => {
    state.currentUser = undefined;
    state.insertedReview = null;
    state.updatedReview = null;
    state.userReviewsQueryFiltered = false;
  });

  it('sanitizeReviewForViewer hides username and user_id from public and non-admin viewers', () => {
    const anonReview = { review_id: 1, user_id: 7, username: 'maya_cs', is_anonymous: true };

    expect(sanitizeReviewForViewer(anonReview, undefined)).toEqual({
      review_id: 1,
      user_id: null,
      username: 'anonymous',
      is_anonymous: true,
    });

    expect(sanitizeReviewForViewer(anonReview, { user_id: 8, is_admin: false })).toEqual({
      review_id: 1,
      user_id: null,
      username: 'anonymous',
      is_anonymous: true,
    });

    // Author keeps user_id for edit/delete checks, while username still says 'anonymous'
    expect(sanitizeReviewForViewer(anonReview, { user_id: 7, is_admin: false })).toEqual({
      review_id: 1,
      user_id: 7,
      username: 'anonymous',
      is_anonymous: true,
    });

    // Admin sees the real username and user_id
    expect(sanitizeReviewForViewer(anonReview, { user_id: 1, is_admin: true })).toEqual(anonReview);
  });

  it('GET /api/courses/:id/reviews hides anonymous username from non-admins and reveals to admins', async () => {
    // Public / unauthenticated
    const publicRes = await request(app).get('/api/courses/10/reviews');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body[0]).toMatchObject({ username: 'anonymous', user_id: null, is_anonymous: true });
    expect(publicRes.body[1]).toMatchObject({ username: 'public_student', user_id: 8, is_anonymous: false });

    // Signed-in non-admin student (different user)
    state.currentUser = {
      user_id: 8,
      username: 'public_student',
      email: 'pub@uncc.edu',
      created_at: new Date(),
      is_admin: false,
      uncc_verified: true,
    };
    const studentRes = await request(app).get('/api/courses/10/reviews');
    expect(studentRes.status).toBe(200);
    expect(studentRes.body[0]).toMatchObject({ username: 'anonymous', user_id: null, is_anonymous: true });

    // Signed-in admin
    state.currentUser = {
      user_id: 1,
      username: 'admin_user',
      email: 'admin@uncc.edu',
      created_at: new Date(),
      is_admin: true,
      uncc_verified: true,
    };
    const adminRes = await request(app).get('/api/courses/10/reviews');
    expect(adminRes.status).toBe(200);
    expect(adminRes.body[0]).toMatchObject({ username: 'maya_cs', user_id: 7, is_anonymous: true });
  });

  it('GET /api/professors/:id/reviews hides anonymous username from non-admins and reveals to admins', async () => {
    const publicRes = await request(app).get('/api/professors/5/reviews');
    expect(publicRes.status).toBe(200);
    expect(publicRes.body[0]).toMatchObject({ username: 'anonymous', user_id: null, is_anonymous: true });

    state.currentUser = {
      user_id: 1,
      username: 'admin_user',
      email: 'admin@uncc.edu',
      created_at: new Date(),
      is_admin: true,
      uncc_verified: true,
    };
    const adminRes = await request(app).get('/api/professors/5/reviews');
    expect(adminRes.status).toBe(200);
    expect(adminRes.body[0]).toMatchObject({ username: 'maya_cs', user_id: 7, is_anonymous: true });
  });

  it('GET /api/users/:id/reviews hides anonymous reviews from third parties but shows them to owner and admin', async () => {
    const thirdPartyRes = await request(app).get('/api/users/7/reviews');
    expect(thirdPartyRes.status).toBe(200);
    expect(thirdPartyRes.body).toHaveLength(1);
    expect(thirdPartyRes.body[0].is_anonymous).toBe(false);

    state.userReviewsQueryFiltered = false;
    state.currentUser = {
      user_id: 7,
      username: 'maya_cs',
      email: 'maya@uncc.edu',
      created_at: new Date(),
      is_admin: false,
      uncc_verified: true,
    };
    const ownerRes = await request(app).get('/api/users/7/reviews');
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body).toHaveLength(2);
  });

  it('POST /api/reviews and PATCH /api/reviews/:id persist is_anonymous', async () => {
    state.currentUser = {
      user_id: 7,
      username: 'maya_cs',
      email: 'maya@uncc.edu',
      created_at: new Date(),
      is_admin: false,
      uncc_verified: true,
    };

    const createRes = await request(app).post('/api/reviews').send({
      course_id: 10,
      professor_id: 5,
      overall_rating: 5,
      difficulty: 3,
      usefulness: 5,
      semester: 'Fall 2026',
      textbook_used: false,
      is_anonymous: true,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.is_anonymous).toBe(true);

    const patchRes = await request(app).patch('/api/reviews/1').send({
      is_anonymous: false,
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.is_anonymous).toBe(false);

    const badPatchRes = await request(app).patch('/api/reviews/1').send({
      is_anonymous: 'not-a-boolean',
    });
    expect(badPatchRes.status).toBe(400);
  });
});
