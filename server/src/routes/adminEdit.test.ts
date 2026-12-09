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
    course: {
      course_id: 10,
      department_id: 1,
      course_code: 'ITSC 3155',
      course_name: 'Software Engineering',
      department_name: 'Computer Science',
    } as
      | {
          course_id: number;
          department_id: number;
          course_code: string;
          course_name: string;
          department_name: string;
        }
      | undefined,
    duplicateCourse: undefined as { course_id: number } | undefined,
    professor: {
      professor_id: 5,
      department_id: 1,
      name: 'Alice Moreno',
      department_name: 'Computer Science',
    } as
      | {
          professor_id: number;
          department_id: number;
          name: string;
          department_name: string;
        }
      | undefined,
    department: { department_id: 1, department_name: 'Computer Science' } as
      | { department_id: number; department_name: string }
      | undefined,
    deletedReview: { review_id: 99, course_id: 10, professor_id: 5 } as
      | { review_id: number; course_id: number; professor_id: number }
      | undefined,
    review: {
      review_id: 99,
      user_id: 7,
      course_id: 10,
      professor_id: 5,
      overall_rating: 4,
      difficulty: 3,
      usefulness: 5,
      grade: 'A',
      semester: 'Fall 2025',
      textbook_used: false,
      workload: null,
      skills: null,
      time_commitment: 5,
      review_text: 'Great course',
    } as Record<string, unknown> | undefined,
    courseSelectCount: 0,
    updatedCourses: [] as Array<Record<string, unknown>>,
    updatedProfessors: [] as Array<Record<string, unknown>>,
  };

  function makeSelectChain(table: string) {
    let whereCalls: Array<[unknown, unknown, unknown]> = [];
    const chain = {
      select: () => chain,
      innerJoin: () => chain,
      where: (col: unknown, op: unknown, val: unknown) => {
        whereCalls.push([col, op, val]);
        return chain;
      },
      executeTakeFirst: async () => {
        if (table === 'courses' || table === 'courses as c') {
          const isDuplicateLookup = whereCalls.some(([, op]) => op === '!=');
          if (isDuplicateLookup) {
            return state.duplicateCourse;
          }
          state.courseSelectCount += 1;
          return state.course;
        }
        if (table === 'professors' || table === 'professors as p') {
          return state.professor;
        }
        if (table === 'departments') {
          return state.department;
        }
        if (table === 'reviews') {
          return state.review;
        }
        return undefined;
      },
      executeTakeFirstOrThrow: async () => {
        if (table === 'courses as c') {
          return state.course!;
        }
        if (table === 'professors as p') {
          return state.professor!;
        }
        throw new Error(`Unexpected executeTakeFirstOrThrow on ${table}`);
      },
    };
    return chain;
  }

  function makeUpdateChain(table: string) {
    let setObj: Record<string, unknown> = {};
    const chain = {
      set: (values: Record<string, unknown>) => {
        setObj = values;
        return chain;
      },
      where: () => chain,
      returningAll: () => chain,
      execute: async () => {
        if (table === 'courses' && state.course) {
          state.updatedCourses.push(setObj);
          state.course = { ...state.course, ...setObj } as typeof state.course;
        }
        if (table === 'professors' && state.professor) {
          state.updatedProfessors.push(setObj);
          state.professor = { ...state.professor, ...setObj } as typeof state.professor;
        }
        return [];
      },
      executeTakeFirstOrThrow: async () => {
        if (table === 'reviews' && state.review) {
          state.review = { ...state.review, ...setObj };
          return state.review;
        }
        throw new Error(`Unexpected executeTakeFirstOrThrow on ${table}`);
      },
    };
    return chain;
  }

  function makeDeleteChain(table: string) {
    const chain = {
      where: () => chain,
      returning: () => chain,
      execute: async () => [],
      executeTakeFirst: async () => {
        if (table === 'reviews') {
          return state.deletedReview;
        }
        if (table === 'courses') {
          return state.course;
        }
        if (table === 'professors') {
          return state.professor;
        }
        if (table === 'departments') {
          return state.department;
        }
        return undefined;
      },
      executeTakeFirstOrThrow: async () => {
        if (table === 'departments') {
          return state.department!;
        }
        throw new Error(`Unexpected executeTakeFirstOrThrow on ${table}`);
      },
    };
    return chain;
  }

  function makeInsertChain(table: string) {
    let valuesObj: Record<string, unknown> = {};
    const chain = {
      values: (v: Record<string, unknown>) => {
        valuesObj = v;
        return chain;
      },
      returning: () => chain,
      onConflict: () => chain,
      execute: async () => [],
      executeTakeFirstOrThrow: async () => {
        if (table === 'professors') {
          return { professor_id: 21, ...valuesObj };
        }
        if (table === 'departments') {
          return { department_id: 12, ...valuesObj };
        }
        return valuesObj;
      },
    };
    return chain;
  }

  const mockDb = {
    selectFrom: (table: string) => makeSelectChain(table),
    insertInto: (table: string) => makeInsertChain(table),
    updateTable: (table: string) => makeUpdateChain(table),
    deleteFrom: (table: string) => makeDeleteChain(table),
    transaction: () => ({
      execute: async <T>(cb: (trx: unknown) => Promise<T>) => cb(mockDb),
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

const regularUser = {
  user_id: 7,
  username: 'student_user',
  email: 'student@charlotte.edu',
  created_at: new Date('2026-01-01T00:00:00Z'),
  is_admin: false,
  uncc_verified: true,
};

const adminUser = {
  user_id: 1,
  username: 'admin_user',
  email: 'admin@charlotte.edu',
  created_at: new Date('2026-01-01T00:00:00Z'),
  is_admin: true,
  uncc_verified: true,
};

describe('Admin inline edit & review deletion routes', () => {
  beforeEach(() => {
    state.currentUser = undefined;
    state.course = {
      course_id: 10,
      department_id: 1,
      course_code: 'ITSC 3155',
      course_name: 'Software Engineering',
      department_name: 'Computer Science',
    };
    state.duplicateCourse = undefined;
    state.professor = {
      professor_id: 5,
      department_id: 1,
      name: 'Alice Moreno',
      department_name: 'Computer Science',
    };
    state.department = { department_id: 1, department_name: 'Computer Science' };
    state.deletedReview = { review_id: 99, course_id: 10, professor_id: 5 };
    state.review = {
      review_id: 99,
      user_id: 7,
      course_id: 10,
      professor_id: 5,
      overall_rating: 4,
      difficulty: 3,
      usefulness: 5,
      grade: 'A',
      semester: 'Fall 2025',
      textbook_used: false,
      workload: null,
      skills: null,
      time_commitment: 5,
      review_text: 'Great course',
    };
    state.courseSelectCount = 0;
    state.updatedCourses = [];
    state.updatedProfessors = [];
  });

  describe('PATCH /api/courses/:id', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      const unauth = await request(app).patch('/api/courses/10').send({ course_name: 'New Name' });
      expect(unauth.status).toBe(401);

      state.currentUser = regularUser;
      const nonAdmin = await request(app).patch('/api/courses/10').send({ course_name: 'New Name' });
      expect(nonAdmin.status).toBe(403);
    });

    it('validates course ID, fields, and non-empty update payload', async () => {
      state.currentUser = adminUser;

      expect((await request(app).patch('/api/courses/abc').send({ course_name: 'New' })).status).toBe(400);
      expect((await request(app).patch('/api/courses/10').send({})).status).toBe(400);
      expect((await request(app).patch('/api/courses/10').send({ course_name: 'A' })).status).toBe(400);
      expect((await request(app).patch('/api/courses/10').send({ course_code: '   ' })).status).toBe(400);
      expect((await request(app).patch('/api/courses/10').send({ department_id: 'bad' })).status).toBe(400);
    });

    it('returns 404 when course does not exist and 409 on duplicate code in department', async () => {
      state.currentUser = adminUser;

      state.course = undefined;
      const notFound = await request(app).patch('/api/courses/999').send({ course_name: 'Valid Name' });
      expect(notFound.status).toBe(404);

      state.course = {
        course_id: 10,
        department_id: 1,
        course_code: 'ITSC 3155',
        course_name: 'Software Engineering',
        department_name: 'Computer Science',
      };
      state.duplicateCourse = { course_id: 11 };
      const conflict = await request(app).patch('/api/courses/10').send({ course_code: 'itsc 2214' });
      expect(conflict.status).toBe(409);
    });

    it('updates course_name, course_code, and department_id for admins', async () => {
      state.currentUser = adminUser;

      const res = await request(app)
        .patch('/api/courses/10')
        .send({ course_name: '  Adv Software Eng  ', course_code: 'itsc  4155', department_id: 1 });

      expect(res.status).toBe(200);
      expect(state.updatedCourses[0]).toEqual({
        course_name: 'Adv Software Eng',
        course_code: 'ITSC 4155',
        department_id: 1,
      });
      expect(res.body).toMatchObject({
        course_id: 10,
        course_name: 'Adv Software Eng',
        course_code: 'ITSC 4155',
      });
    });
  });

  describe('PATCH /api/professors/:id', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      const unauth = await request(app).patch('/api/professors/5').send({ name: 'Dr. Ada' });
      expect(unauth.status).toBe(401);

      state.currentUser = regularUser;
      const nonAdmin = await request(app).patch('/api/professors/5').send({ name: 'Dr. Ada' });
      expect(nonAdmin.status).toBe(403);
    });

    it('validates professor ID, fields, and handles 404', async () => {
      state.currentUser = adminUser;

      expect((await request(app).patch('/api/professors/xyz').send({ name: 'Dr. Ada' })).status).toBe(400);
      expect((await request(app).patch('/api/professors/5').send({})).status).toBe(400);
      expect((await request(app).patch('/api/professors/5').send({ name: 'A' })).status).toBe(400);

      state.professor = undefined;
      expect((await request(app).patch('/api/professors/999').send({ name: 'Dr. Ada' })).status).toBe(404);
    });

    it('updates professor name and department_id for admins', async () => {
      state.currentUser = adminUser;

      const res = await request(app)
        .patch('/api/professors/5')
        .send({ name: '  Dr. Alice Moreno  ', department_id: 1 });

      expect(res.status).toBe(200);
      expect(state.updatedProfessors[0]).toEqual({
        name: 'Dr. Alice Moreno',
        department_id: 1,
      });
      expect(res.body).toMatchObject({
        professor_id: 5,
        name: 'Dr. Alice Moreno',
      });
    });
  });

  describe('PATCH /api/reviews/:id', () => {
    it('rejects unauthenticated and non-owner users', async () => {
      const unauth = await request(app).patch('/api/reviews/99').send({ overall_rating: 5 });
      expect(unauth.status).toBe(401);

      state.currentUser = { ...regularUser, user_id: 999 };
      const otherUser = await request(app).patch('/api/reviews/99').send({ overall_rating: 5 });
      expect(otherUser.status).toBe(403);

      state.currentUser = adminUser;
      const nonOwnerAdmin = await request(app).patch('/api/reviews/99').send({ overall_rating: 5 });
      expect(nonOwnerAdmin.status).toBe(403);
    });

    it('validates review ID, fields, and returns 404 when review does not exist', async () => {
      state.currentUser = regularUser;

      expect((await request(app).patch('/api/reviews/not-a-number').send({ overall_rating: 5 })).status).toBe(400);
      expect((await request(app).patch('/api/reviews/99').send({})).status).toBe(400);
      expect((await request(app).patch('/api/reviews/99').send({ overall_rating: 6 })).status).toBe(400);
      expect((await request(app).patch('/api/reviews/99').send({ review_text: '   ' })).status).toBe(400);

      state.review = undefined;
      expect((await request(app).patch('/api/reviews/9999').send({ overall_rating: 5 })).status).toBe(404);
    });

    it('updates the review and returns 200 for the review author', async () => {
      state.currentUser = regularUser;

      const res = await request(app).patch('/api/reviews/99').send({
        overall_rating: 5,
        semester: 'spring 2026',
        review_text: 'Updated review text',
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        review_id: 99,
        overall_rating: 5,
        semester: 'Spring 2026',
        review_text: 'Updated review text',
      });
    });
  });

  describe('DELETE /api/reviews/:id', () => {
    it('rejects unauthenticated and non-owner non-admin users', async () => {
      const unauth = await request(app).delete('/api/reviews/99');
      expect(unauth.status).toBe(401);

      state.currentUser = { ...regularUser, user_id: 999 };
      const otherUser = await request(app).delete('/api/reviews/99');
      expect(otherUser.status).toBe(403);
    });

    it('validates review ID and returns 404 when review does not exist', async () => {
      state.currentUser = adminUser;

      expect((await request(app).delete('/api/reviews/not-a-number')).status).toBe(400);

      state.review = undefined;
      state.deletedReview = undefined;
      expect((await request(app).delete('/api/reviews/9999')).status).toBe(404);
    });

    it('deletes the review and returns 200 for admins', async () => {
      state.currentUser = adminUser;

      const res = await request(app).delete('/api/reviews/99');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        message: 'Review deleted successfully',
        review: { review_id: 99, course_id: 10, professor_id: 5 },
      });
    });

    it('deletes the review and returns 200 for the review author', async () => {
      state.currentUser = regularUser;

      const res = await request(app).delete('/api/reviews/99');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        message: 'Review deleted successfully',
        review: { review_id: 99, course_id: 10, professor_id: 5 },
      });
    });
  });

  describe('POST /api/professors', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      expect((await request(app).post('/api/professors').send({ name: 'Dr. Ada', department_id: 1 })).status).toBe(401);

      state.currentUser = regularUser;
      expect((await request(app).post('/api/professors').send({ name: 'Dr. Ada', department_id: 1 })).status).toBe(403);
    });

    it('validates fields and prevents duplicates', async () => {
      state.currentUser = adminUser;

      expect((await request(app).post('/api/professors').send({ name: 'A', department_id: 1 })).status).toBe(400);
      expect((await request(app).post('/api/professors').send({ name: 'Dr. Ada', department_id: 'bad' })).status).toBe(400);

      // Existing professor in state triggers 409
      const conflict = await request(app).post('/api/professors').send({ name: 'Alice Moreno', department_id: 1 });
      expect(conflict.status).toBe(409);
    });

    it('creates a professor for admins', async () => {
      state.currentUser = adminUser;
      state.professor = undefined;

      const res = await request(app)
        .post('/api/professors')
        .send({ name: '  Dr. Ada Lovelace  ', department_id: 1 });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        professor_id: 21,
        name: 'Dr. Ada Lovelace',
        department_id: 1,
        department_name: 'Computer Science',
      });
    });
  });

  describe('POST /api/departments', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      expect((await request(app).post('/api/departments').send({ department_name: 'Biology' })).status).toBe(401);

      state.currentUser = regularUser;
      expect((await request(app).post('/api/departments').send({ department_name: 'Biology' })).status).toBe(403);
    });

    it('validates department_name and prevents duplicates', async () => {
      state.currentUser = adminUser;

      expect((await request(app).post('/api/departments').send({ department_name: 'A' })).status).toBe(400);
      expect((await request(app).post('/api/departments').send({ department_name: 'Computer Science' })).status).toBe(409);
    });

    it('creates a department for admins', async () => {
      state.currentUser = adminUser;
      state.department = undefined;

      const res = await request(app)
        .post('/api/departments')
        .send({ department_name: '  Data Science  ' });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        department_id: 12,
        department_name: 'Data Science',
      });
    });
  });

  describe('DELETE /api/courses/:id', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      expect((await request(app).delete('/api/courses/10')).status).toBe(401);

      state.currentUser = regularUser;
      expect((await request(app).delete('/api/courses/10')).status).toBe(403);
    });

    it('validates course ID and returns 404 when missing', async () => {
      state.currentUser = adminUser;
      expect((await request(app).delete('/api/courses/abc')).status).toBe(400);

      state.course = undefined;
      expect((await request(app).delete('/api/courses/999')).status).toBe(404);
    });

    it('deletes an existing course for admins', async () => {
      state.currentUser = adminUser;

      const res = await request(app).delete('/api/courses/10');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        message: 'Course deleted successfully',
        course: {
          course_id: 10,
          course_code: 'ITSC 3155',
        },
      });
    });
  });

  describe('DELETE /api/professors/:id', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      expect((await request(app).delete('/api/professors/5')).status).toBe(401);

      state.currentUser = regularUser;
      expect((await request(app).delete('/api/professors/5')).status).toBe(403);
    });

    it('validates professor ID and returns 404 when missing', async () => {
      state.currentUser = adminUser;
      expect((await request(app).delete('/api/professors/abc')).status).toBe(400);

      state.professor = undefined;
      expect((await request(app).delete('/api/professors/999')).status).toBe(404);
    });

    it('deletes an existing professor for admins', async () => {
      state.currentUser = adminUser;

      const res = await request(app).delete('/api/professors/5');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        message: 'Professor deleted successfully',
        professor: {
          professor_id: 5,
          name: 'Alice Moreno',
        },
      });
    });
  });

  describe('DELETE /api/departments/:id', () => {
    it('rejects unauthenticated and non-admin users', async () => {
      expect((await request(app).delete('/api/departments/1')).status).toBe(401);

      state.currentUser = regularUser;
      expect((await request(app).delete('/api/departments/1')).status).toBe(403);
    });

    it('validates department ID and returns 404 when missing', async () => {
      state.currentUser = adminUser;
      expect((await request(app).delete('/api/departments/abc')).status).toBe(400);

      state.department = undefined;
      expect((await request(app).delete('/api/departments/999')).status).toBe(404);
    });

    it('returns 409 when department still has courses or professors', async () => {
      state.currentUser = adminUser;

      const res = await request(app).delete('/api/departments/1');
      expect(res.status).toBe(409);
      expect(res.body.error).toMatch(/courses or professors/i);
    });

    it('deletes an empty department for admins', async () => {
      state.currentUser = adminUser;
      state.course = undefined;
      state.professor = undefined;

      const res = await request(app).delete('/api/departments/1');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        message: 'Department deleted successfully',
        department: {
          department_id: 1,
          department_name: 'Computer Science',
        },
      });
    });
  });
});
