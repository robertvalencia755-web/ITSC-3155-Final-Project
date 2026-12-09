import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../auth/session.js';
import { validateCourseRequestInput } from '../Validation/courseRequestValidation.js';

const router = Router();

// Every course-request endpoint requires an authenticated user.
router.use(requireAuth);

// POST /api/course-requests
// Submits a new course request owned by the currently authenticated user.
router.post('/', async (req, res, next) => {
  const result = validateCourseRequestInput(req.body);
  if ('error' in result) {
    res.status(400).json({ error: result.error });
    return;
  }

  const { course_name, course_code, department_id, course_description, reason } = result.value;

  try {
    const department = await db
      .selectFrom('departments')
      .select(['department_id', 'department_name'])
      .where('department_id', '=', department_id)
      .executeTakeFirst();

    if (!department) {
      res.status(400).json({ error: 'Selected department was not found' });
      return;
    }

    const created = await db
      .insertInto('course_requests')
      .values({
        user_id: req.user!.user_id,
        department_id,
        course_name,
        course_code,
        course_description,
        reason,
        status: 'Pending',
      })
      .returning([
        'request_id',
        'user_id',
        'department_id',
        'course_name',
        'course_code',
        'course_description',
        'reason',
        'status',
        'created_at',
      ])
      .executeTakeFirstOrThrow();

    res.status(201).json({
      ...created,
      department_name: department.department_name,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      res.status(409).json({
        error: 'A pending course request with this course code already exists in this department',
      });
      return;
    }
    next(error);
  }
});

// GET /api/course-requests/mine
// Returns only the authenticated student's own course requests, newest first.
router.get('/mine', async (req, res, next) => {
  try {
    const requests = await db
      .selectFrom('course_requests as cr')
      .innerJoin('departments as d', 'd.department_id', 'cr.department_id')
      .select([
        'cr.request_id',
        'cr.course_name',
        'cr.course_code',
        'cr.department_id',
        'd.department_name',
        'cr.course_description',
        'cr.reason',
        'cr.status',
        'cr.rejection_reason',
        'cr.created_course_id',
        'cr.reviewed_at',
        'cr.created_at',
      ])
      .where('cr.user_id', '=', req.user!.user_id)
      .orderBy('cr.created_at', 'desc')
      .orderBy('cr.request_id', 'desc')
      .execute();

    res.json(requests);
  } catch (error) {
    next(error);
  }
});

export default router;
