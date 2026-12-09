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
    department: { department_id: 1, department_name: 'Computer Science' } as
      | { department_id: number; department_name: string }
      | undefined,
    course: {
      course_id: 10,
      department_id: 1,
      course_code: 'ITSC 3155',
      course_name: 'Software Engineering',
    } as
      | {
          course_id: number;
          department_id: number;
          course_code: string;
          course_name: string;
        }
      | undefined,
    existingPendingProfRequest: undefined as { request_id: number } | undefined,
    insertError: null as (Error & { code?: string }) | null,
    insertedValues: [] as Array<{ table: string; values: Record<string, unknown> }>,
  };

  function makeSelectChain(table: string) {
    const chain = {
      select: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      execute: async () => [],
      executeTakeFirst: async () => {
        if (table === 'departments') return state.department;
        if (table === 'courses') return state.course;
        if (table === 'professor_requests') return state.existingPendingProfRequest;
        return undefined;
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
      executeTakeFirstOrThrow: async () => {
        if (state.insertError) {
          throw state.insertError;
        }
        state.insertedValues.push({ table, values: valuesObj });
        return {
          request_id: 42,
          ...valuesObj,
          created_at: new Date('2026-12-09T12:00:00Z'),
        };
      },
    };
    return chain;
  }

  const mockDb = {
    selectFrom: (table: string) => makeSelectChain(table),
    insertInto: (table: string) => makeInsertChain(table),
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

const studentUser = {
  user_id: 7,
  username: 'student_user',
  email: 'student@charlotte.edu',
  created_at: new Date('2026-01-01T00:00:00Z'),
  is_admin: false,
  uncc_verified: true,
};

describe('Course and Professor Request Routes', () => {
  beforeEach(() => {
    state.currentUser = undefined;
    state.department = { department_id: 1, department_name: 'Computer Science' };
    state.course = {
      course_id: 10,
      department_id: 1,
      course_code: 'ITSC 3155',
      course_name: 'Software Engineering',
    };
    state.existingPendingProfRequest = undefined;
    state.insertError = null;
    state.insertedValues = [];
  });

  it('requires authentication for submitting or listing requests', async () => {
    const coursePost = await request(app).post('/api/course-requests').send({
      course_name: 'Distributed Systems',
      department_id: 1,
      course_description: 'Consensus and replication.',
    });
    expect(coursePost.status).toBe(401);

    const profPost = await request(app).post('/api/professor-requests').send({
      professor_name: 'Dr. Ada Lovelace',
      department_id: 1,
    });
    expect(profPost.status).toBe(401);

    expect(state.insertedValues).toHaveLength(0);
  });

  it('submits course requests as Pending and never inserts directly into courses', async () => {
    state.currentUser = studentUser;

    const res = await request(app).post('/api/course-requests').send({
      course_name: 'Cloud Native Systems',
      course_code: 'itsc 4901',
      department_id: 1,
      course_description: 'Containers and orchestration.',
      status: 'Approved',
      user_id: 999,
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('Pending');
    expect(res.body.user_id).toBe(studentUser.user_id);
    expect(state.insertedValues).toHaveLength(1);
    expect(state.insertedValues[0].table).toBe('course_requests');
    expect(state.insertedValues[0].values.status).toBe('Pending');
  });

  it('returns 409 instead of 500 when a duplicate pending course request is submitted', async () => {
    state.currentUser = studentUser;
    const dupErr = new Error('duplicate key value violates unique constraint') as Error & {
      code?: string;
    };
    dupErr.code = '23505';
    state.insertError = dupErr;

    const res = await request(app).post('/api/course-requests').send({
      course_name: 'Cloud Native Systems',
      course_code: 'ITSC 4901',
      department_id: 1,
      course_description: 'Containers and orchestration.',
    });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/pending course request/i);
  });

  it('submits professor requests as Pending and never inserts directly into professors', async () => {
    state.currentUser = studentUser;

    const res = await request(app).post('/api/professor-requests').send({
      professor_name: 'Dr. Grace Hopper',
      department_id: 1,
      course_id: 10,
      status: 'Approved',
      user_id: 999,
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('Pending');
    expect(res.body.user_id).toBe(studentUser.user_id);
    expect(state.insertedValues).toHaveLength(1);
    expect(state.insertedValues[0].table).toBe('professor_requests');
    expect(state.insertedValues[0].values.status).toBe('Pending');
  });

  it('returns 409 instead of creating duplicates when a pending professor request already exists', async () => {
    state.currentUser = studentUser;
    state.existingPendingProfRequest = { request_id: 12 };

    const res = await request(app).post('/api/professor-requests').send({
      professor_name: 'Dr. Grace Hopper',
      department_id: 1,
    });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/pending request/i);
    expect(state.insertedValues).toHaveLength(0);
  });

  it('prevents non-admin users from bypassing admin approval', async () => {
    state.currentUser = studentUser;

    const directCourse = await request(app).post('/api/courses').send({
      course_code: 'ITSC 4999',
      course_name: 'Bypass Attempt',
      department_id: 1,
    });
    expect(directCourse.status).toBe(403);

    const approveCourse = await request(app).post('/api/admin/course-requests/1/approve').send({});
    expect(approveCourse.status).toBe(403);

    const approveProf = await request(app).post('/api/admin/professor-requests/1/approve').send({});
    expect(approveProf.status).toBe(403);
  });
});
