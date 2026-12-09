import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { requireAuth } from '../auth/session.js';
import { validateProfessorRequestInput } from '../Validation/professorRequestValidation.js';

const router = Router();

// Every professor-request endpoint requires an authenticated user.
router.use(requireAuth);

// POST /api/professor-requests
// Submits a new professor request owned by the currently authenticated user.
router.post('/', async (req, res, next) => {
  const result = validateProfessorRequestInput(req.body);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const { professor_name, course_id, reason } = result.value;
  let { department_id } = result.value;

  try {
    let courseCode: string | null = null;
    let courseName: string | null = null;

    if (course_id !== null) {
      const course = await db
        .selectFrom('courses')
        .select(['course_id', 'department_id', 'course_code', 'course_name'])
        .where('course_id', '=', course_id)
        .executeTakeFirst();

      if (!course) {
        res.status(400).json({ error: 'Selected course was not found' });
        return;
      }

      courseCode = course.course_code;
      courseName = course.course_name;
      if (department_id === null) {
        department_id = course.department_id;
      }
    }

    const department = await db
      .selectFrom('departments')
      .select(['department_id', 'department_name'])
      .where('department_id', '=', department_id!)
      .executeTakeFirst();

    if (!department) {
      res.status(400).json({ error: 'Selected department was not found' });
      return;
    }

    let duplicateQuery = db
      .selectFrom('professor_requests')
      .select('request_id')
      .where('department_id', '=', department.department_id)
      .where('status', '=', 'Pending')
      .where(sql`lower(trim(professor_name))`, '=', professor_name.trim().toLowerCase());

    duplicateQuery =
      course_id === null
        ? duplicateQuery.where('course_id', 'is', null)
        : duplicateQuery.where('course_id', '=', course_id);

    const existingPending = await duplicateQuery.executeTakeFirst();
    if (existingPending) {
      res.status(409).json({
        error: 'A pending request for this professor already exists',
      });
      return;
    }

    const created = await db
      .insertInto('professor_requests')
      .values({
        user_id: req.user!.user_id,
        department_id: department.department_id,
        course_id,
        professor_name,
        reason,
        status: 'Pending',
      })
      .returning([
        'request_id',
        'user_id',
        'department_id',
        'course_id',
        'professor_name',
        'reason',
        'status',
        'created_at',
      ])
      .executeTakeFirstOrThrow();

    res.status(201).json({
      ...created,
      department_name: department.department_name,
      course_code: courseCode,
      course_name: courseName,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      res.status(409).json({
        error: 'A pending request for this professor already exists',
      });
      return;
    }
    next(error);
  }
});

// GET /api/professor-requests/mine
// Returns only the authenticated student's own professor requests, newest first.
router.get('/mine', async (req, res, next) => {
  try {
    const requests = await db
      .selectFrom('professor_requests as pr')
      .innerJoin('departments as d', 'd.department_id', 'pr.department_id')
      .leftJoin('courses as c', 'c.course_id', 'pr.course_id')
      .select([
        'pr.request_id',
        'pr.professor_name',
        'pr.department_id',
        'd.department_name',
        'pr.course_id',
        'c.course_code',
        'c.course_name',
        'pr.reason',
        'pr.status',
        'pr.rejection_reason',
        'pr.created_professor_id',
        'pr.reviewed_at',
        'pr.created_at',
      ])
      .where('pr.user_id', '=', req.user!.user_id)
      .orderBy('pr.created_at', 'desc')
      .orderBy('pr.request_id', 'desc')
      .execute();

    res.json(requests);
  } catch (error) {
    next(error);
  }
});

export default router;
