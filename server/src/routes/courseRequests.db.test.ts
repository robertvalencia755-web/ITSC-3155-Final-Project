import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { db } from '../db/database.js';

const createdRequestIds: number[] = [];
const createdCourseIds: number[] = [];
let wasDemoAdminBeforeTest = false;
let demoUserId = 0;

async function loginAs(email: string): Promise<string> {
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email, password: 'password123' });
  expect(login.status).toBe(200);
  const cookies = login.headers['set-cookie'] as unknown as string[];
  return cookies[0].split(';')[0];
}

async function getDepartmentId(name: string): Promise<number> {
  const dept = await db
    .selectFrom('departments')
    .select('department_id')
    .where('department_name', '=', name)
    .executeTakeFirstOrThrow();
  return dept.department_id;
}

beforeAll(async () => {
  const demo = await db
    .selectFrom('users')
    .select(['user_id', 'is_admin'])
    .where('username', '=', 'demo_user')
    .executeTakeFirstOrThrow();

  demoUserId = demo.user_id;
  wasDemoAdminBeforeTest = demo.is_admin;

  if (!wasDemoAdminBeforeTest) {
    await db
      .updateTable('users')
      .set({ is_admin: true })
      .where('user_id', '=', demoUserId)
      .execute();
  }
});

afterAll(async () => {
  if (createdRequestIds.length > 0) {
    await db
      .deleteFrom('course_requests')
      .where('request_id', 'in', createdRequestIds)
      .execute();
  }
  if (createdCourseIds.length > 0) {
    await db
      .deleteFrom('courses')
      .where('course_id', 'in', createdCourseIds)
      .execute();
  }
  if (!wasDemoAdminBeforeTest && demoUserId) {
    await db
      .updateTable('users')
      .set({ is_admin: false })
      .where('user_id', '=', demoUserId)
      .execute();
  }
  await db.destroy();
});

describe('Course Requests workflow & security', () => {
  it('blocks unauthenticated users from submitting or viewing requests', async () => {
    const deptId = await getDepartmentId('Computer Science');

    const postRes = await request(app).post('/api/course-requests').send({
      course_name: 'Unauthenticated Course',
      department_id: deptId,
      course_description: 'Should be rejected with 401',
    });
    expect(postRes.status).toBe(401);

    const mineRes = await request(app).get('/api/course-requests/mine');
    expect(mineRes.status).toBe(401);

    const adminListRes = await request(app).get('/api/admin/course-requests');
    expect(adminListRes.status).toBe(401);
  });

  it('rejects empty or invalid course requests from authenticated students', async () => {
    const studentCookie = await loginAs('maya@example.com');
    const deptId = await getDepartmentId('Computer Science');

    const emptyRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', studentCookie)
      .send({
        course_name: '  ',
        department_id: deptId,
        course_description: 'Valid description',
      });
    expect(emptyRes.status).toBe(400);

    const missingDescRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', studentCookie)
      .send({
        course_name: 'Distributed Systems',
        department_id: deptId,
        course_description: '',
      });
    expect(missingDescRes.status).toBe(400);

    const badDeptRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', studentCookie)
      .send({
        course_name: 'Distributed Systems',
        department_id: 999999,
        course_description: 'Covers consensus and replication.',
      });
    expect(badDeptRes.status).toBe(400);
  });

  it('creates a Pending request under the authenticated student and isolates requests per student', async () => {
    const mayaCookie = await loginAs('maya@example.com');
    const jordanCookie = await loginAs('jordan@example.com');
    const deptId = await getDepartmentId('Computer Science');

    const maya = await db
      .selectFrom('users')
      .select('user_id')
      .where('username', '=', 'maya_cs')
      .executeTakeFirstOrThrow();

    const createRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', mayaCookie)
      .send({
        user_id: demoUserId, // spoofed user_id must be ignored
        status: 'Approved', // spoofed status must be ignored
        course_name: 'Cloud Native Systems',
        course_code: 'itsc 4901',
        department_id: deptId,
        course_description: 'Containers, orchestration, and distributed telemetry.',
        reason: 'New elective offered this semester.',
      });

    expect(createRes.status).toBe(201);
    createdRequestIds.push(createRes.body.request_id);

    expect(createRes.body).toMatchObject({
      user_id: maya.user_id,
      course_name: 'Cloud Native Systems',
      course_code: 'ITSC 4901',
      department_id: deptId,
      department_name: 'Computer Science',
      status: 'Pending',
    });

    const mayaMine = await request(app)
      .get('/api/course-requests/mine')
      .set('Cookie', mayaCookie);
    expect(mayaMine.status).toBe(200);
    expect(mayaMine.body.some((r: { request_id: number }) => r.request_id === createRes.body.request_id)).toBe(true);

    // Another student must never see maya's request
    const jordanMine = await request(app)
      .get('/api/course-requests/mine')
      .set('Cookie', jordanCookie);
    expect(jordanMine.status).toBe(200);
    expect(jordanMine.body.some((r: { request_id: number }) => r.request_id === createRes.body.request_id)).toBe(false);

    // Non-admin student cannot access admin listing or approve/reject endpoints
    const nonAdminList = await request(app)
      .get('/api/admin/course-requests')
      .set('Cookie', jordanCookie);
    expect(nonAdminList.status).toBe(403);

    const studentSelfApprove = await request(app)
      .post(`/api/admin/course-requests/${createRes.body.request_id}/approve`)
      .set('Cookie', mayaCookie)
      .send({});
    expect(studentSelfApprove.status).toBe(403);

    const studentSelfReject = await request(app)
      .post(`/api/admin/course-requests/${createRes.body.request_id}/reject`)
      .set('Cookie', mayaCookie)
      .send({ rejection_reason: 'hack' });
    expect(studentSelfReject.status).toBe(403);
  });

  it('allows admin to approve a request once, creates the course, and prevents duplicate course creation', async () => {
    const mayaCookie = await loginAs('maya@example.com');
    const adminCookie = await loginAs('demo@example.com');
    const deptId = await getDepartmentId('Computer Science');

    const submitRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', mayaCookie)
      .send({
        course_name: 'Applied Cryptography Test',
        course_code: 'ITSC 4902',
        department_id: deptId,
        course_description: 'Symmetric, asymmetric cryptography and TLS protocols.',
      });
    expect(submitRes.status).toBe(201);
    const requestId = submitRes.body.request_id;
    createdRequestIds.push(requestId);

    const pendingList = await request(app)
      .get('/api/admin/course-requests')
      .query({ status: 'pending' })
      .set('Cookie', adminCookie);
    expect(pendingList.status).toBe(200);
    expect(pendingList.body.some((r: { request_id: number }) => r.request_id === requestId)).toBe(true);

    const approveRes = await request(app)
      .post(`/api/admin/course-requests/${requestId}/approve`)
      .set('Cookie', adminCookie)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.request.status).toBe('Approved');
    expect(approveRes.body.request.reviewed_by).toBe(demoUserId);
    expect(approveRes.body.request.reviewed_at).toBeTruthy();
    expect(approveRes.body.course).toMatchObject({
      course_code: 'ITSC 4902',
      course_name: 'Applied Cryptography Test',
      department_id: deptId,
    });
    createdCourseIds.push(approveRes.body.course.course_id);

    // Course now exists in GET /api/courses
    const catalogueRes = await request(app).get('/api/courses').query({ q: 'ITSC 4902' });
    expect(catalogueRes.status).toBe(200);
    expect(catalogueRes.body).toHaveLength(1);
    expect(catalogueRes.body[0].course_name).toBe('Applied Cryptography Test');

    // Repeated approval attempt is rejected with 409 and creates no duplicate course
    const secondApproveRes = await request(app)
      .post(`/api/admin/course-requests/${requestId}/approve`)
      .set('Cookie', adminCookie)
      .send({});
    expect(secondApproveRes.status).toBe(409);

    const coursesWithCode = await db
      .selectFrom('courses')
      .select('course_id')
      .where('course_code', '=', 'ITSC 4902')
      .execute();
    expect(coursesWithCode).toHaveLength(1);
  });

  it('allows admin to reject a request with a reason without creating a course, and flags potential duplicates', async () => {
    const priyaCookie = await loginAs('priya@example.com');
    const adminCookie = await loginAs('demo@example.com');
    const deptId = await getDepartmentId('Computer Science');

    // Request matching existing seeded ITSC 3155 Software Engineering
    const submitRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', priyaCookie)
      .send({
        course_name: 'Software Engineering',
        course_code: 'ITSC 3155',
        department_id: deptId,
        course_description: 'Duplicate check test course description.',
      });
    expect(submitRes.status).toBe(201);
    const requestId = submitRes.body.request_id;
    createdRequestIds.push(requestId);

    const adminList = await request(app)
      .get('/api/admin/course-requests')
      .query({ status: 'pending' })
      .set('Cookie', adminCookie);
    expect(adminList.status).toBe(200);
    const found = adminList.body.find((r: { request_id: number }) => r.request_id === requestId);
    expect(found).toBeTruthy();
    expect(found.duplicate_matches.length).toBeGreaterThan(0);

    const rejectRes = await request(app)
      .post(`/api/admin/course-requests/${requestId}/reject`)
      .set('Cookie', adminCookie)
      .send({ rejection_reason: 'This course already exists in the catalogue.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.request).toMatchObject({
      status: 'Rejected',
      reviewed_by: demoUserId,
      rejection_reason: 'This course already exists in the catalogue.',
      created_course_id: null,
    });

    // Student sees the rejected status and rejection reason on their own requests
    const priyaMine = await request(app)
      .get('/api/course-requests/mine')
      .set('Cookie', priyaCookie);
    expect(priyaMine.status).toBe(200);
    const myRejected = priyaMine.body.find((r: { request_id: number }) => r.request_id === requestId);
    expect(myRejected).toMatchObject({
      status: 'Rejected',
      rejection_reason: 'This course already exists in the catalogue.',
    });
  });

  it('requires a course code on approval when student omitted it, and creates course once supplied', async () => {
    const mayaCookie = await loginAs('maya@example.com');
    const adminCookie = await loginAs('demo@example.com');
    const deptId = await getDepartmentId('Mathematics and Statistics');

    const submitRes = await request(app)
      .post('/api/course-requests')
      .set('Cookie', mayaCookie)
      .send({
        course_name: 'Stochastic Processes Seminar',
        department_id: deptId,
        course_description: 'Markov chains, Poisson processes, and applications.',
      });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.course_code).toBeNull();
    const requestId = submitRes.body.request_id;
    createdRequestIds.push(requestId);

    // Approving without supplying a course code fails with 400 and leaves request Pending
    const missingCodeApprove = await request(app)
      .post(`/api/admin/course-requests/${requestId}/approve`)
      .set('Cookie', adminCookie)
      .send({});
    expect(missingCodeApprove.status).toBe(400);

    // Approving with an admin-supplied course code succeeds
    const approveWithCode = await request(app)
      .post(`/api/admin/course-requests/${requestId}/approve`)
      .set('Cookie', adminCookie)
      .send({ course_code: 'stat 4903' });
    expect(approveWithCode.status).toBe(200);
    expect(approveWithCode.body.course).toMatchObject({
      course_code: 'STAT 4903',
      course_name: 'Stochastic Processes Seminar',
      department_id: deptId,
    });
    createdCourseIds.push(approveWithCode.body.course.course_id);
  });
});
