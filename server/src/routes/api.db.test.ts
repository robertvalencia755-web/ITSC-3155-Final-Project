// Runs against the local database with the sample data loaded.
// Start it first: docker compose up -d, npm run db:migrate, npm run db:seed, then npm run test:db.
import { afterAll, describe, expect, it } from 'vitest';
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

describe('POST /api/courses', () => {
  const createdCourseIds: number[] = [];

  afterAll(async () => {
    if (createdCourseIds.length > 0) {
      await db
        .deleteFrom('courses')
        .where('course_id', 'in', createdCourseIds)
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

  it('successfully adds a new course', async () => {
    const departmentId = await getDepartmentId('Computer Science');

    const response = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'ITSC 4998',
        course_name: 'Test Course Addition',
        department_id: departmentId,
      });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      course_code: 'ITSC 4998',
      course_name: 'Test Course Addition',
      department_id: departmentId,
    });

    createdCourseIds.push(response.body.course_id);
  });

  it('rejects missing course information', async () => {
    const response = await request(app)
      .post('/api/courses')
      .send({
        course_code: '',
        course_name: 'Incomplete Course',
      });

    expect(response.status).toBe(400);
  });

  it('rejects an invalid department ID', async () => {
    const response = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'ITSC 4997',
        course_name: 'Invalid Department Course',
        department_id: -1,
      });

    expect(response.status).toBe(400);
  });

  it('rejects a department that does not exist', async () => {
    const response = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'ITSC 4996',
        course_name: 'Nonexistent Department Course',
        department_id: 99999,
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('Department not found');
  });

  it('rejects duplicate courses in the same department', async () => {
    const departmentId = await getDepartmentId('Computer Science');

    const first = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'ITSC 4995',
        course_name: 'Duplicate Test Course',
        department_id: departmentId,
      });

    expect(first.status).toBe(201);
    createdCourseIds.push(first.body.course_id);

    const duplicate = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'itsc 4995',
        course_name: 'Another Duplicate Test Course',
        department_id: departmentId,
      });

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toBe(
      'A course with this code already exists in this department'
    );
  });

  it('allows the same course code in a different department', async () => {
    const computerScienceId = await getDepartmentId('Computer Science');
    const mathId = await getDepartmentId('Mathematics and Statistics');

    const first = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'TEST 4994',
        course_name: 'Computer Science Test Course',
        department_id: computerScienceId,
      });

    expect(first.status).toBe(201);
    createdCourseIds.push(first.body.course_id);

    const second = await request(app)
      .post('/api/courses')
      .send({
        course_code: 'TEST 4994',
        course_name: 'Mathematics Test Course',
        department_id: mathId,
      });

    expect(second.status).toBe(201);
    createdCourseIds.push(second.body.course_id);
  });
});
