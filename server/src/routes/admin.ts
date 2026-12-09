
import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import type { CourseRequestStatus } from '../db/types.js';
import { requireAdmin } from '../auth/session.js';
import { parseId } from './helpers.js';
import {
  normalizeCourseCode,
  validateApprovalCourseCode,
  validateRejectionReason,
} from '../Validation/courseRequestValidation.js';
import {
  CourseServiceError,
  createCourseRecord,
  type DuplicateCourseMatch,
} from '../services/courseService.js';

const router = Router();

class RouteHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const STATUS_FILTER_MAP: Record<string, CourseRequestStatus> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
};

// Protect every administrative endpoint.
router.use(requireAdmin);

// GET /api/admin/status
router.get('/status', (req, res) => {
  res.status(200).json({
    message: 'Administrator access granted',
    user: req.user,
  });
});

// GET /api/admin/users
// Return registered users without sensitive credentials.
router.get('/users', async (req, res, next) => {
  try {
    const users = await db
      .selectFrom('users')
      .select([
        'user_id',
        'username',
        'email',
        'is_admin',
        'created_at',
        'uncc_verified_at',
      ])
      .orderBy('user_id', 'asc')
      .execute();

    res.json(users);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/users/:id/promote
// Promote a regular user to administrator.
router.patch('/users/:id/promote', async (req, res, next) => {
  const userId = parseId(req.params.id);

  if (!userId) {
    res.status(400).json({ error: 'Invalid user ID' });
    return;
  }

  try {
    const user = await db
      .updateTable('users')
      .set({ is_admin: true })
      .where('user_id', '=', userId)
      .returning(['user_id', 'username', 'is_admin'])
      .executeTakeFirst();

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      message: 'User promoted to administrator',
      user,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/admin/users/:id
// Permanently delete a regular user account.
router.delete('/users/:id', async (req, res, next) => {
  const userId = parseId(req.params.id);

  if (!userId) {
    res.status(400).json({ error: 'Invalid user ID' });
    return;
  }

  if (userId === req.user?.user_id) {
    res.status(403).json({
      error: 'You cannot delete your own account',
    });
    return;
  }

  try {
    const deleted = await db
      .deleteFrom('users')
      .where('user_id', '=', userId)
      .where('is_admin', '=', false)
      .returning(['user_id', 'username'])
      .executeTakeFirst();

    if (!deleted) {
      const user = await db
        .selectFrom('users')
        .select('is_admin')
        .where('user_id', '=', userId)
        .executeTakeFirst();

      if (user?.is_admin) {
        res.status(403).json({
          error: 'Administrator accounts cannot be deleted',
        });
        return;
      }

      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      message: 'User account deleted successfully',
      user: deleted,
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/course-requests?status=all|pending|approved|rejected
router.get('/course-requests', async (req, res, next) => {
  const rawStatus =
  typeof req.query.status === 'string' ?
    req.query.status.trim().toLowerCase() : 'all';

  if (rawStatus !== 'all' && !(rawStatus in STATUS_FILTER_MAP)) {
    res.status(400).json({
      error: 'Invalid status filter. Use all, pending, approved, or rejected.',
    });
    return;
  }

  try {
    let query = db
      .selectFrom('course_requests as cr')
      .innerJoin('departments as d', 'd.department_id',
      'cr.department_id')
      .innerJoin('users as student', 'student.user_id', 'cr.user_id')
      .leftJoin('users as reviewer', 'reviewer.user_id',
      'cr.reviewed_by')
      .select([
        'cr.request_id',
        'cr.user_id',
        'student.username as student_username',
        'student.email as student_email',
        'cr.department_id',
        'd.department_name',
        'cr.course_name',
        'cr.course_code',
        'cr.course_description',
        'cr.reason',
        'cr.status',
        'cr.reviewed_by',
        'reviewer.username as reviewed_by_username',
        'cr.reviewed_at',
        'cr.rejection_reason',
        'cr.created_course_id',
        'cr.created_at',
      ])
      .orderBy(sql`CASE WHEN cr.status = 'Pending' THEN 0 ELSE 1 END`)
      .orderBy('cr.created_at', 'desc')
      .orderBy('cr.request_id', 'desc');

    if (rawStatus !== 'all') {
      query = query.where('cr.status', '=',
      STATUS_FILTER_MAP[rawStatus]);
    }

    const [requests, existingCourses] = await Promise.all([
      query.execute(),
      db
        .selectFrom('courses as c')
        .innerJoin('departments as d', 'd.department_id',
        'c.department_id')
        .select([
          'c.course_id',
          'c.course_code',
          'c.course_name',
          'c.department_id',
          'd.department_name',
        ])
        .execute(),
    ]);

    const enriched = requests.map((reqItem) => {
      const reqCode = reqItem.course_code ?
      normalizeCourseCode(reqItem.course_code) : null;
      const reqName = reqItem.course_name.trim().toLowerCase();

      const duplicate_matches: DuplicateCourseMatch[] = [];
      for (const course of existingCourses) {
        if (reqItem.created_course_id && course.course_id ===
        reqItem.created_course_id) {
          continue;
        }
        const codeMatch = reqCode !== null &&
        normalizeCourseCode(course.course_code) === reqCode;
        const nameMatch = course.course_name.trim().toLowerCase() ===
        reqName;
        if (codeMatch || nameMatch) {
          duplicate_matches.push({
            ...course,
            match_reason:
              codeMatch && nameMatch
                ? 'same_code_and_name'
                : codeMatch
                ? 'same_code'
                : 'same_name',
          });
        }
      }

      return {
        ...reqItem,
        duplicate_matches,
      };
    });

    res.json(enriched);
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/course-requests/:id/approve
// Approves a pending course request and creates the course in the catalogue atomically.
router.post('/course-requests/:id/approve', async (req, res, next) => {
  const requestId = parseId(req.params.id);
  if (!requestId) {
    res.status(400).json({ error: 'Request ID must be a positive integer'
    });
    return;
  }

  try {
    const result = await db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom('course_requests')
        .selectAll()
        .where('request_id', '=', requestId)
        .forUpdate()
        .executeTakeFirst();

      if (!existing) {
        throw new RouteHttpError(404, 'Course request not found');
      }

      if (existing.status !== 'Pending' || existing.created_course_id !==
      null) {
        throw new RouteHttpError(
          409,
          `This course request has already been ${existing.status.toLowerCase()}`
        );
      }

      const codeCheck = validateApprovalCourseCode(req.body?.course_code,
      existing.course_code);
      if ('error' in codeCheck) {
        throw new RouteHttpError(400, codeCheck.error);
      }

      const createdCourse = await createCourseRecord(trx, {
        department_id: existing.department_id,
        course_code: codeCheck.value,
        course_name: existing.course_name,
      });

      const updatedRequest = await trx
        .updateTable('course_requests')
        .set({
          status: 'Approved',
          course_code: createdCourse.course_code,
          reviewed_by: req.user!.user_id,
          reviewed_at: new Date(),
          rejection_reason: null,
          created_course_id: createdCourse.course_id,
        })
        .where('request_id', '=', requestId)
        .where('status', '=', 'Pending')
        .returningAll()
        .executeTakeFirstOrThrow();

      return { request: updatedRequest, course: createdCourse };
    });

    res.status(200).json(result);
  } catch (error) {
    if (error instanceof RouteHttpError || error instanceof
    CourseServiceError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
});

// POST /api/admin/course-requests/:id/reject
// Rejects a pending course request with an optional rejection reason.
router.post('/course-requests/:id/reject', async (req, res, next) => {
  const requestId = parseId(req.params.id);
  if (!requestId) {
    res.status(400).json({ error: 'Request ID must be a positive integer'
    });
    return;
  }

  const reasonCheck =
  validateRejectionReason(req.body?.rejection_reason);
  if ('error' in reasonCheck) {
    res.status(400).json({ error: reasonCheck.error });
    return;
  }

  try {
    const updatedRequest = await db
      .updateTable('course_requests')
      .set({
        status: 'Rejected',
        reviewed_by: req.user!.user_id,
        reviewed_at: new Date(),
        rejection_reason: reasonCheck.value,
      })
      .where('request_id', '=', requestId)
      .where('status', '=', 'Pending')
      .returningAll()
      .executeTakeFirst();

    if (!updatedRequest) {
      const existing = await db
        .selectFrom('course_requests')
        .select(['request_id', 'status'])
        .where('request_id', '=', requestId)
        .executeTakeFirst();

      if (!existing) {
        res.status(404).json({ error: 'Course request not found' });
        return;
      }

      res.status(409).json({
        error: `This course request has already been ${existing.status.toLowerCase()}`,
      });
      return;
    }

    res.status(200).json({ request: updatedRequest });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/professor-requests?status=all|pending|approved|rejected
router.get('/professor-requests', async (req, res, next) => {
  const rawStatus =
    typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';

  if (rawStatus !== 'all' && !(rawStatus in STATUS_FILTER_MAP)) {
    res.status(400).json({ error: 'Invalid status filter' });
    return;
  }

  try {
    let query = db
      .selectFrom('professor_requests as pr')
      .innerJoin('departments as d', 'd.department_id', 'pr.department_id')
      .innerJoin('users as u', 'u.user_id', 'pr.user_id')
      .leftJoin('courses as c', 'c.course_id', 'pr.course_id')
      .leftJoin('users as rev', 'rev.user_id', 'pr.reviewed_by')
      .select([
        'pr.request_id',
        'pr.user_id',
        'u.username as requester_username',
        'pr.department_id',
        'd.department_name',
        'pr.course_id',
        'c.course_code',
        'c.course_name',
        'pr.professor_name',
        'pr.reason',
        'pr.status',
        'pr.reviewed_by',
        'rev.username as reviewer_username',
        'pr.reviewed_at',
        'pr.rejection_reason',
        'pr.created_professor_id',
        'pr.created_at',
      ])
      .orderBy('pr.created_at', 'desc')
      .orderBy('pr.request_id', 'desc');

    if (rawStatus !== 'all') {
      query = query.where('pr.status', '=', STATUS_FILTER_MAP[rawStatus]);
    }

    res.json(await query.execute());
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/professor-requests/:id/approve
// Approves a pending professor request, creates the professor if needed, and links to course_id if specified.
router.post('/professor-requests/:id/approve', async (req, res, next) => {
  const requestId = parseId(req.params.id);
  if (!requestId) {
    res.status(400).json({ error: 'Request ID must be a positive integer' });
    return;
  }

  try {
    const result = await db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom('professor_requests')
        .selectAll()
        .where('request_id', '=', requestId)
        .forUpdate()
        .executeTakeFirst();

      if (!existing) {
        throw new RouteHttpError(404, 'Professor request not found');
      }

      if (existing.status !== 'Pending' || existing.created_professor_id !== null) {
        throw new RouteHttpError(
          409,
          `This professor request has already been ${existing.status.toLowerCase()}`
        );
      }

      let professor = await trx
        .selectFrom('professors')
        .selectAll()
        .where('department_id', '=', existing.department_id)
        .where(sql`lower(trim(name))`, '=', existing.professor_name.trim().toLowerCase())
        .executeTakeFirst();

      if (!professor) {
        professor = await trx
          .insertInto('professors')
          .values({
            department_id: existing.department_id,
            name: existing.professor_name.trim(),
          })
          .returningAll()
          .executeTakeFirstOrThrow();
      }

      if (existing.course_id !== null) {
        await trx
          .insertInto('professor_courses')
          .values({
            professor_id: professor.professor_id,
            course_id: existing.course_id,
          })
          .onConflict((oc) => oc.columns(['professor_id', 'course_id']).doNothing())
          .execute();
      }

      const updatedRequest = await trx
        .updateTable('professor_requests')
        .set({
          status: 'Approved',
          reviewed_by: req.user!.user_id,
          reviewed_at: new Date(),
          rejection_reason: null,
          created_professor_id: professor.professor_id,
        })
        .where('request_id', '=', requestId)
        .where('status', '=', 'Pending')
        .returningAll()
        .executeTakeFirstOrThrow();

      return { request: updatedRequest, professor };
    });

    res.status(200).json(result);
  } catch (error) {
    if (error instanceof RouteHttpError) {
      res.status(error.status).json({ error: error.message });
      return;
    }
    next(error);
  }
});

// POST /api/admin/professor-requests/:id/reject
router.post('/professor-requests/:id/reject', async (req, res, next) => {
  const requestId = parseId(req.params.id);
  if (!requestId) {
    res.status(400).json({ error: 'Request ID must be a positive integer' });
    return;
  }

  const reasonCheck = validateRejectionReason(req.body?.rejection_reason);
  if ('error' in reasonCheck) {
    res.status(400).json({ error: reasonCheck.error });
    return;
  }

  try {
    const updatedRequest = await db
      .updateTable('professor_requests')
      .set({
        status: 'Rejected',
        reviewed_by: req.user!.user_id,
        reviewed_at: new Date(),
        rejection_reason: reasonCheck.value,
      })
      .where('request_id', '=', requestId)
      .where('status', '=', 'Pending')
      .returningAll()
      .executeTakeFirst();

    if (!updatedRequest) {
      const existing = await db
        .selectFrom('professor_requests')
        .select(['request_id', 'status'])
        .where('request_id', '=', requestId)
        .executeTakeFirst();

      if (!existing) {
        res.status(404).json({ error: 'Professor request not found' });
        return;
      }

      res.status(409).json({
        error: `This professor request has already been ${existing.status.toLowerCase()}`,
      });
      return;
    }

    res.status(200).json({ request: updatedRequest });
  } catch (error) {
    next(error);
  }
});

export default router;