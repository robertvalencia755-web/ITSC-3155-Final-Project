// Runs against the local database with the sample data loaded.
// Start it first: docker compose up -d, npm run db:migrate, npm run db:seed, then npm run test:db.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../app.js';
import { db } from '../db/database.js';

const createdReviewIds: number[] = [];

afterAll(async () => {
  if (createdReviewIds.length > 0) {
    await db.deleteFrom('reviews').where('review_id', 'in', createdReviewIds).execute();
  }
  await db.destroy();
});

async function courseIdFor(code: string): Promise<number> {
  const response = await request(app).get('/api/courses').query({ q: code });
  return response.body[0].course_id;
}

describe('GET /api/courses', () => {
  it('lists every seeded course with review averages', async () => {
    const response = await request(app).get('/api/courses');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(9);
    const swe = response.body.find((c: { course_code: string }) => c.course_code === 'ITSC 3155');
    expect(swe).toMatchObject({
      course_name: 'Software Engineering',
      department_name: 'Computer Science',
      review_count: 1,
      avg_rating: 5,
      avg_grade_points: 4,
    });
  });

  it('searches by course name, professor name, and review skill', async () => {
    const byName = await request(app).get('/api/courses').query({ q: 'linear algebra' });
    expect(byName.body.map((c: { course_code: string }) => c.course_code)).toEqual(['MATH 2164']);

    const byProfessor = await request(app).get('/api/courses').query({ q: 'okafor' });
    expect(byProfessor.body.map((c: { course_code: string }) => c.course_code)).toEqual([
      'ITSC 2214',
      'ITSC 3146',
    ]);

    const bySkill = await request(app).get('/api/courses').query({ q: 'sockets' });
    expect(bySkill.body.map((c: { course_code: string }) => c.course_code)).toEqual(['ITSC 3146']);
  });
});

describe('GET /api/courses/:id', () => {
  it('returns the course with each professor who teaches it', async () => {
    const id = await courseIdFor('ITSC 2214');
    const response = await request(app).get(`/api/courses/${id}`);

    expect(response.status).toBe(200);
    expect(response.body.review_count).toBe(2);
    expect(response.body.professors.map((p: { name: string }) => p.name)).toEqual([
      'Alice Moreno',
      'Ben Okafor',
    ]);
  });

  it('returns 404 for a course that does not exist and 400 for a bad ID', async () => {
    expect((await request(app).get('/api/courses/99999')).status).toBe(404);
    expect((await request(app).get('/api/courses/abc')).status).toBe(400);
  });
});

describe('GET /api/courses/:id/reviews', () => {
  it('returns reviews with the author and professor names', async () => {
    const id = await courseIdFor('ITSC 2214');
    const response = await request(app).get(`/api/courses/${id}/reviews`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(2);
    expect(response.body[0]).toMatchObject({ username: 'maya_cs', professor_name: 'Alice Moreno' });
    expect(response.body[0].skills).toEqual(['Java', 'linked lists', 'trees', 'Big-O analysis']);
  });
});

describe('professors, departments and users', () => {
  it('lists professors and returns one with their courses', async () => {
    const list = await request(app).get('/api/professors').query({ q: 'rossi' });
    expect(list.body).toHaveLength(1);

    const detail = await request(app).get(`/api/professors/${list.body[0].professor_id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.courses.map((c: { course_code: string }) => c.course_code)).toEqual([
      'ITIS 3135',
      'ITIS 4166',
    ]);
    // Rossi teaches ITIS 3135 but every seeded review of it is for another professor.
    expect(detail.body.courses[0]).toMatchObject({
      department_name: 'Software and Information Systems',
      review_count: 0,
      avg_rating: null,
    });
    expect(detail.body.courses[1]).toMatchObject({
      department_name: 'Software and Information Systems',
    });

    // Different professor returns only their own courses.
    const morenoList = await request(app).get('/api/professors').query({ q: 'moreno' });
    const morenoDetail = await request(app).get(`/api/professors/${morenoList.body[0].professor_id}`);
    expect(morenoDetail.status).toBe(200);
    expect(morenoDetail.body.courses.map((c: { course_code: string }) => c.course_code)).toEqual([
      'ITSC 1212',
      'ITSC 2214',
    ]);
  });

  it('returns an empty courses array for a professor with no associated courses', async () => {
    const dept = await db
      .selectFrom('departments')
      .select('department_id')
      .where('department_name', '=', 'Computer Science')
      .executeTakeFirstOrThrow();

    const tempProf = await db
      .insertInto('professors')
      .values({ department_id: dept.department_id, name: 'No Courses Temp Prof' })
      .returning('professor_id')
      .executeTakeFirstOrThrow();

    try {
      const detail = await request(app).get(`/api/professors/${tempProf.professor_id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.name).toBe('No Courses Temp Prof');
      expect(detail.body.courses).toEqual([]);
    } finally {
      await db.deleteFrom('professors').where('professor_id', '=', tempProf.professor_id).execute();
    }
  });

  it('lists departments', async () => {
    const response = await request(app).get('/api/departments');
    expect(response.body).toHaveLength(3);
  });

  it('returns a user without email or password hash', async () => {
    const user = await db.selectFrom('users').select('user_id').where('username', '=', 'maya_cs').executeTakeFirstOrThrow();
    const response = await request(app).get(`/api/users/${user.user_id}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      username: 'maya_cs',
      review_count: 3,
      profile_picture: '/assets/images/DefaultProfile.jpeg',
    });
    expect(response.body).not.toHaveProperty('email');
    expect(response.body).not.toHaveProperty('password_hash');

    const reviews = await request(app).get(`/api/users/${user.user_id}/reviews`);
    expect(reviews.body).toHaveLength(3);
  });

  it('updates user profile picture via PATCH /api/users/:id/avatar', async () => {
    const user = await db.selectFrom('users').select('user_id').where('username', '=', 'demo_user').executeTakeFirstOrThrow();
    const testDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

    const patchRes = await request(app)
      .patch(`/api/users/${user.user_id}/avatar`)
      .send({ profile_picture: testDataUrl });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body).toMatchObject({
      user_id: user.user_id,
      profile_picture: testDataUrl,
    });

    const getRes = await request(app).get(`/api/users/${user.user_id}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.profile_picture).toBe(testDataUrl);
  });

  it('rejects invalid profile picture update requests', async () => {
    const user = await db.selectFrom('users').select('user_id').where('username', '=', 'demo_user').executeTakeFirstOrThrow();

    const emptyRes = await request(app)
      .patch(`/api/users/${user.user_id}/avatar`)
      .send({});
    expect(emptyRes.status).toBe(400);

    const invalidRes = await request(app)
      .patch(`/api/users/${user.user_id}/avatar`)
      .send({ profile_picture: 'not-a-valid-image-url' });
    expect(invalidRes.status).toBe(400);
  });

  it('updates username and email via PATCH /api/users/:id', async () => {
    const user = await db.selectFrom('users').select('user_id').where('username', '=', 'demo_user').executeTakeFirstOrThrow();

    // 1. Fetch account (includes email)
    const accountRes = await request(app).get(`/api/users/${user.user_id}/account`);
    expect(accountRes.status).toBe(200);
    expect(accountRes.body.email).toBe('demo@example.com');

    // 2. Update username
    const updateUsernameRes = await request(app)
      .patch(`/api/users/${user.user_id}`)
      .send({ username: 'demo_user_updated' });
    expect(updateUsernameRes.status).toBe(200);
    expect(updateUsernameRes.body.username).toBe('demo_user_updated');

    // 3. Update email
    const updateEmailRes = await request(app)
      .patch(`/api/users/${user.user_id}`)
      .send({ email: 'newdemo@example.com' });
    expect(updateEmailRes.status).toBe(200);
    expect(updateEmailRes.body.email).toBe('newdemo@example.com');

    // 4. Reject duplicate username (maya_cs exists)
    const dupUserRes = await request(app)
      .patch(`/api/users/${user.user_id}`)
      .send({ username: 'maya_cs' });
    expect(dupUserRes.status).toBe(409);

    // 5. Reject invalid email format
    const badEmailRes = await request(app)
      .patch(`/api/users/${user.user_id}`)
      .send({ email: 'not-an-email' });
    expect(badEmailRes.status).toBe(400);

    // 6. Restore original username and email
    const revertRes = await request(app)
      .patch(`/api/users/${user.user_id}`)
      .send({ username: 'demo_user', email: 'demo@example.com' });
    expect(revertRes.status).toBe(200);
  });

  it('manages saved courses (lists, saves, and removes)', async () => {
    const user = await db.selectFrom('users').select('user_id').where('username', '=', 'maya_cs').executeTakeFirstOrThrow();
    const courseId = await courseIdFor('MATH 2164');

    // 1. Initial saved courses for maya_cs
    const initialRes = await request(app).get(`/api/users/${user.user_id}/saved-courses`);
    expect(initialRes.status).toBe(200);
    expect(Array.isArray(initialRes.body)).toBe(true);
    expect(initialRes.body.length).toBeGreaterThan(0);

    // 2. Check is_saved for MATH 2164 (should be false)
    const checkBefore = await request(app).get(`/api/users/${user.user_id}/saved-courses/${courseId}`);
    expect(checkBefore.status).toBe(200);
    expect(checkBefore.body.is_saved).toBe(false);

    // 3. Save MATH 2164
    const saveRes = await request(app).post(`/api/users/${user.user_id}/saved-courses/${courseId}`);
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.saved).toBe(true);

    // 4. Verify it is now saved
    const checkAfter = await request(app).get(`/api/users/${user.user_id}/saved-courses/${courseId}`);
    expect(checkAfter.status).toBe(200);
    expect(checkAfter.body.is_saved).toBe(true);

    // 5. Un-save MATH 2164
    const deleteRes = await request(app).delete(`/api/users/${user.user_id}/saved-courses/${courseId}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.saved).toBe(false);

    // 6. Verify it is no longer saved
    const checkFinal = await request(app).get(`/api/users/${user.user_id}/saved-courses/${courseId}`);
    expect(checkFinal.status).toBe(200);
    expect(checkFinal.body.is_saved).toBe(false);
  });

  it('returns authenticated user account and saved courses via /me and blocks cross-user access', async () => {
    const unauthAccount = await request(app).get('/api/users/me/account');
    expect(unauthAccount.status).toBe(401);

    const unauthSaved = await request(app).get('/api/users/me/saved-courses');
    expect(unauthSaved.status).toBe(401);

    const maya = await db
      .selectFrom('users')
      .select('user_id')
      .where('username', '=', 'maya_cs')
      .executeTakeFirstOrThrow();

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'jordan@example.com', password: 'password123' });
    expect(loginRes.status).toBe(200);
    const jordanCookie = (loginRes.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

    const meAccount = await request(app)
      .get('/api/users/me/account')
      .set('Cookie', jordanCookie);
    expect(meAccount.status).toBe(200);
    expect(meAccount.body).toMatchObject({
      username: 'jordan_transfer',
      email: 'jordan@example.com',
    });

    const meSaved = await request(app)
      .get('/api/users/me/saved-courses')
      .set('Cookie', jordanCookie);
    expect(meSaved.status).toBe(200);
    expect(meSaved.body).toEqual([]);

    // Logged-in student cannot read another student's private account or saved courses
    const otherAccount = await request(app)
      .get(`/api/users/${maya.user_id}/account`)
      .set('Cookie', jordanCookie);
    expect(otherAccount.status).toBe(403);

    const otherSaved = await request(app)
      .get(`/api/users/${maya.user_id}/saved-courses`)
      .set('Cookie', jordanCookie);
    expect(otherSaved.status).toBe(403);
  });

  it('deletes user account when password is confirmed and rejects invalid attempts', async () => {
    // 1. Validation checks
    const badId = await request(app).delete('/api/users/abc').send({ password: 'password123' });
    expect(badId.status).toBe(400);

    const missingPass = await request(app).delete('/api/users/99999').send({});
    expect(missingPass.status).toBe(400);

    const notFound = await request(app).delete('/api/users/99999').send({ password: 'password123' });
    expect(notFound.status).toBe(404);

    // 2. Create a temporary user to delete
    const signupRes = await request(app)
      .post('/api/auth/signup')
      .send({
        email: 'to_delete@example.com',
        username: 'to_delete_user',
        password: 'password123',
      });
    expect(signupRes.status).toBe(201);
    const newUserId = signupRes.body.user_id;

    // 3. Reject wrong password
    const wrongPassRes = await request(app)
      .delete(`/api/users/${newUserId}`)
      .send({ password: 'wrongpassword' });
    expect(wrongPassRes.status).toBe(401);

    // 4. Successful deletion with correct password
    const deleteSuccessRes = await request(app)
      .delete(`/api/users/${newUserId}`)
      .send({ password: 'password123' });
    expect(deleteSuccessRes.status).toBe(200);
    expect(deleteSuccessRes.body.message).toBe('Account deleted successfully');

    // 5. User should no longer exist in database
    const userInDb = await db
      .selectFrom('users')
      .select('user_id')
      .where('user_id', '=', newUserId)
      .executeTakeFirst();
    expect(userInDb).toBeUndefined();

    // 6. GET /api/users/:id should return 404
    const getDeleted = await request(app).get(`/api/users/${newUserId}`);
    expect(getDeleted.status).toBe(404);
  });
});

describe('POST /api/reviews', () => {
  // Posting needs a session, so sign in as the seeded demo_user first.
  async function demoCookie(): Promise<string> {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'demo@example.com', password: 'password123' });
    const cookies = login.headers['set-cookie'] as unknown as string[];
    return cookies[0].split(';')[0];
  }

  async function validBody() {
    const professor = await db.selectFrom('professors').select('professor_id').where('name', '=', 'Carla Nguyen').executeTakeFirstOrThrow();
    return {
      professor_id: professor.professor_id,
      course_id: await courseIdFor('ITSC 3155'),
      overall_rating: 4,
      difficulty: 3,
      usefulness: 5,
      grade: 'A',
      semester: 'fall 2026',
      textbook_used: false,
      skills: ['Git'],
      time_commitment: 5.5,
      review_text: 'Test review from api.db.test.ts',
    };
  }

  it('refuses a review when nobody is signed in', async () => {
    const response = await request(app).post('/api/reviews').send(await validBody());
    expect(response.status).toBe(401);
  });

  it('creates a review as the signed-in user, ignoring any user_id in the body', async () => {
    const maya = await db.selectFrom('users').select('user_id').where('username', '=', 'maya_cs').executeTakeFirstOrThrow();
    const demo = await db.selectFrom('users').select('user_id').where('username', '=', 'demo_user').executeTakeFirstOrThrow();
    const response = await request(app)
      .post('/api/reviews')
      .set('Cookie', await demoCookie())
      .send({ ...(await validBody()), user_id: maya.user_id });

    expect(response.status).toBe(201);
    createdReviewIds.push(response.body.review_id);
    expect(response.body.user_id).toBe(demo.user_id);
    expect(response.body).toMatchObject({ semester: 'Fall 2026', time_commitment: 5.5 });
    expect(response.body.date_written).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('rejects a review that fails validation', async () => {
    const response = await request(app)
      .post('/api/reviews')
      .set('Cookie', await demoCookie())
      .send({ ...(await validBody()), overall_rating: 9 });
    expect(response.status).toBe(400);
  });

  it('rejects a professor who does not teach the course', async () => {
    const body = await validBody();
    const response = await request(app)
      .post('/api/reviews')
      .set('Cookie', await demoCookie())
      .send({ ...body, course_id: await courseIdFor('MATH 2164') });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('That professor does not teach that course');
  });

  it('returns JSON for a malformed body', async () => {
    const response = await request(app)
      .post('/api/reviews')
      .set('Content-Type', 'application/json')
      .send('{"overall_rating": ');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'Bad request' });
  });
});

describe('Course request and approval workflow', () => {
  const student = request.agent(app);
  const admin = request.agent(app);

  const createdUserIds: number[] = [];
  const createdRequestIds: number[] = [];
  const createdCourseIds: number[] = [];

  const suffix = randomUUID().slice(0, 8);
  const courseCode = `TEST ${suffix.toUpperCase()}`;

  let departmentId: number;

  beforeAll(async () => {
    departmentId = await getDepartmentId('Computer Science');

    const studentSignup = await student
      .post('/api/auth/signup')
      .send({
        username: `student_${suffix}`,
        email: `student_${suffix}@example.com`,
        password: 'TestPassword123!',
      });

    expect(studentSignup.status).toBe(201);
    createdUserIds.push(studentSignup.body.user_id);

    const adminSignup = await admin
      .post('/api/auth/signup')
      .send({
        username: `admin_${suffix}`,
        email: `admin_${suffix}@example.com`,
        password: 'TestPassword123!',
      });

    expect(adminSignup.status).toBe(201);
    createdUserIds.push(adminSignup.body.user_id);

    await db
      .updateTable('users')
      .set({ is_admin: true })
      .where('user_id', '=', adminSignup.body.user_id)
      .execute();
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

    if (createdUserIds.length > 0) {
      await db
        .deleteFrom('users')
        .where('user_id', 'in', createdUserIds)
        .execute();
    }
  });

  async function getDepartmentId(name: string): Promise<number> {
    const department = await db
      .selectFrom('departments')
      .select('department_id')
      .where('department_name', '=', name)
      .executeTakeFirstOrThrow();

    return department.department_id;
  }

  async function submitCourse(
    code: string,
    name: string,
    department: number
  ) {
    const response = await student
      .post('/api/courses')
      .send({
        course_code: code,
        course_name: name,
        department_id: department,
      });

    if (response.status === 201) {
      createdRequestIds.push(
        response.body.request.request_id
      );
    }

    return response;
  }

  it('rejects unauthenticated course submissions', async () => {
    const response = await request(app)
      .post('/api/courses')
      .send({
        course_code: courseCode,
        course_name: 'Guest Course',
        department_id: departmentId,
      });

    expect(response.status).toBe(401);
  });

  it('rejects missing course information', async () => {
    const response = await student
      .post('/api/courses')
      .send({
        course_code: '',
        course_name: 'Incomplete Course',
      });

    expect(response.status).toBe(400);
  });

  it('rejects an invalid department ID', async () => {
    const response = await submitCourse(
      courseCode,
      'Invalid Department Course',
      -1
    );

    expect(response.status).toBe(400);
  });

  it('rejects a department that does not exist', async () => {
    const response = await submitCourse(
      courseCode,
      'Nonexistent Department Course',
      99999
    );

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Department not found');
  });

  it('rejects requests for existing courses', async () => {
    const response = await submitCourse(
      'ITSC 3155',
      'Software Engineering',
      departmentId
    );

    expect(response.status).toBe(409);
    expect(response.body.error).toBe(
      'A course with this code already exists in this department'
    );
  });

  it('rejects duplicate pending requests', async () => {
    const code = `${courseCode} DUP`;

    const first = await submitCourse(
      code,
      'Duplicate Test Course',
      departmentId
    );

    expect(first.status).toBe(201);

    const duplicate = await submitCourse(
      code.toLowerCase(),
      'Another Duplicate Test Course',
      departmentId
    );

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe(
      'A pending request for this course already exists'
    );
  });
  it('handles concurrent course approval and duplicate submission', async () => {
    const code = `RACE ${randomUUID().slice(0, 8).toUpperCase()}`;

    const submission = await submitCourse(
        code,
        'Concurrent Test Course',
        departmentId
    );

    expect(submission.status).toBe(201);

    const requestId = submission.body.request.request_id;

    const [approval, duplicate] = await Promise.all([
        admin.patch(`/api/admin/course-requests/${requestId}/approve`),
        submitCourse(
            code.toLowerCase(),
            'Concurrent Duplicate Course',
            departmentId
        ),
    ]);

    if (approval.status === 200) {
        createdCourseIds.push(approval.body.course.course_id);
    }

    expect(approval.status).toBe(200);
    expect(duplicate.status).toBe(409);

    const matchingCourses = await db
        .selectFrom('courses')
        .selectAll()
        .where('department_id', '=', departmentId)
        .where('course_code', '=', code)
        .execute();

    expect(matchingCourses).toHaveLength(1);

    const matchingRequests = await db
        .selectFrom('course_requests')
        .selectAll()
        .where('department_id', '=', departmentId)
        .where('course_code', '=', code)
        .execute();

    expect(matchingRequests).toHaveLength(1);
    expect(matchingRequests[0].status).toBe('approved');
});

  it('allows the same course code in different departments', async () => {
    const mathId = await getDepartmentId(
      'Mathematics and Statistics'
    );

    const code = `${courseCode} DEPT`;

    const first = await submitCourse(
      code,
      'Computer Science Test Course',
      departmentId
    );

    const second = await submitCourse(
      code,
      'Mathematics Test Course',
      mathId
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
  });

  it('requires administrator approval before publishing a course', async () => {
    const submission = await submitCourse(
      courseCode,
      'Test Course Approval',
      departmentId
    );

    expect(submission.status).toBe(201);

    expect(submission.body.request).toMatchObject({
      course_code: courseCode,
      course_name: 'Test Course Approval',
      department_id: departmentId,
      status: 'pending',
    });

    const requestId = submission.body.request.request_id;

    // Pending courses must not appear in the catalogue.
    const beforeApproval = await request(app)
      .get('/api/courses')
      .query({ q: courseCode });

    expect(beforeApproval.status).toBe(200);
    expect(beforeApproval.body).toEqual([]);

    // Guests cannot view pending requests.
    const guestList = await request(app)
      .get('/api/admin/course-requests');

    expect(guestList.status).toBe(401);

    // Regular users cannot view pending requests.
    const studentList = await student
      .get('/api/admin/course-requests');

    expect(studentList.status).toBe(403);

    // Administrators can view pending requests.
    const adminList = await admin
      .get('/api/admin/course-requests');

    expect(adminList.status).toBe(200);
    expect(adminList.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          request_id: requestId,
          status: 'pending',
        }),
      ])
    );

    // Regular users cannot approve requests.
    const unauthorized = await student
      .patch(`/api/admin/course-requests/${requestId}/approve`);

    expect(unauthorized.status).toBe(403);

    // Administrators can approve requests.
    const approval = await admin
      .patch(`/api/admin/course-requests/${requestId}/approve`);

    expect(approval.status).toBe(200);

    createdCourseIds.push(approval.body.course.course_id);

    expect(approval.body.course).toMatchObject({
      course_code: courseCode,
      course_name: 'Test Course Approval',
      department_id: departmentId,
    });

    // Confirm the request was updated.
    const approvedRequest = await db
      .selectFrom('course_requests')
      .selectAll()
      .where('request_id', '=', requestId)
      .executeTakeFirstOrThrow();

    expect(approvedRequest.status).toBe('approved');
    expect(approvedRequest.reviewed_at).not.toBeNull();

    // Approved courses must appear in the catalogue.
    const afterApproval = await request(app)
      .get('/api/courses')
      .query({ q: courseCode });

    expect(afterApproval.status).toBe(200);
    expect(afterApproval.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          course_code: courseCode,
        }),
      ])
    );

    // Approved requests cannot be approved twice.
    const repeatedApproval = await admin
      .patch(`/api/admin/course-requests/${requestId}/approve`);

    expect(repeatedApproval.status).toBe(409);
  });
});

describe('Administrator user management', () => {
  const admin = request.agent(app);
  const student = request.agent(app);
  const target = request.agent(app);

  const createdUserIds: number[] = [];
  const suffix = randomUUID().slice(0, 8);

  let adminId: number;
  let studentId: number;
  let targetId: number;

  beforeAll(async () => {
    const accounts = [
      { agent: admin, role: 'admin' },
      { agent: student, role: 'student' },
      { agent: target, role: 'target' },
    ];

    for (const account of accounts) {
      const signup = await account.agent
        .post('/api/auth/signup')
        .send({
          username: `mgmt_${account.role}_${suffix}`,
          email: `mgmt_${account.role}_${suffix}@example.com`,
          password: 'TestPassword123!',
        });

      expect(signup.status).toBe(201);
      createdUserIds.push(signup.body.user_id);
    }

    [adminId, studentId, targetId] = createdUserIds;

    await db
      .updateTable('users')
      .set({ is_admin: true })
      .where('user_id', '=', adminId)
      .execute();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await db
        .deleteFrom('users')
        .where('user_id', 'in', createdUserIds)
        .execute();
    }
  });

  it('rejects unauthenticated administrator access', async () => {
    const response = await request(app)
      .get('/api/admin/users');

    expect(response.status).toBe(401);
  });

  it('rejects regular users accessing the administrator user list', async () => {
    const response = await student
      .get('/api/admin/users');

    expect(response.status).toBe(403);
  });

  it('lists users without exposing password hashes', async () => {
    const response = await admin
      .get('/api/admin/users');

    expect(response.status).toBe(200);

    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          user_id: adminId,
          is_admin: true,
        }),
        expect.objectContaining({
          user_id: studentId,
          is_admin: false,
        }),
      ])
    );

    for (const user of response.body) {
      expect(user).not.toHaveProperty('password_hash');
      expect(user).not.toHaveProperty('token_hash');
    }
  });

  it('prevents regular users from promoting or deleting accounts', async () => {
    const promotion = await student
      .patch(`/api/admin/users/${studentId}/promote`);

    expect(promotion.status).toBe(403);

    const deletion = await student
      .delete(`/api/admin/users/${targetId}`);

    expect(deletion.status).toBe(403);
  });

  it('rejects invalid administrator user IDs', async () => {
    const promotion = await admin
      .patch('/api/admin/users/abc/promote');

    expect(promotion.status).toBe(400);

    const deletion = await admin
      .delete('/api/admin/users/abc');

    expect(deletion.status).toBe(400);
  });

  it('prevents administrators from deleting their own accounts', async () => {
    const response = await admin
      .delete(`/api/admin/users/${adminId}`);

    expect(response.status).toBe(403);
  });

  it('promotes regular users and protects administrator accounts', async () => {
    const promotion = await admin
      .patch(`/api/admin/users/${studentId}/promote`);

    expect(promotion.status).toBe(200);

    expect(promotion.body.user).toMatchObject({
      user_id: studentId,
      is_admin: true,
    });

    const access = await student
      .get('/api/admin/users');

    expect(access.status).toBe(200);

    const deletion = await admin
      .delete(`/api/admin/users/${studentId}`);

    expect(deletion.status).toBe(403);
  });

  it('deletes regular accounts and invalidates their sessions', async () => {
    const deletion = await admin
      .delete(`/api/admin/users/${targetId}`);

    expect(deletion.status).toBe(200);

    const deletedUser = await db
      .selectFrom('users')
      .select('user_id')
      .where('user_id', '=', targetId)
      .executeTakeFirst();

    expect(deletedUser).toBeUndefined();

    const sessions = await db
      .selectFrom('sessions')
      .select('user_id')
      .where('user_id', '=', targetId)
      .execute();

    expect(sessions).toHaveLength(0);

    const session = await target.get('/api/auth/me');

    expect(session.status).toBe(401);

    const repeatedDeletion = await admin
      .delete(`/api/admin/users/${targetId}`);

    expect(repeatedDeletion.status).toBe(404);
  });
});
