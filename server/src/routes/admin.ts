
import { Router } from 'express';
import { requireAdmin } from '../auth/session.js';
import { db } from '../db/database.js';
import { parseId } from './helpers.js';
import { sql } from 'kysely';

const router = Router();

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

// GET /api/admin/course-requests
// Retrieve pending course requests.
router.get('/course-requests', async (req, res, next) => {
  try {
    const requests = await db
      .selectFrom('course_requests as cr')
      .innerJoin(
        'departments as d',
        'd.department_id',
        'cr.department_id'
      )
      .leftJoin('users as u', 'u.user_id', 'cr.user_id')
      .selectAll('cr')
      .select(['d.department_name', 'u.username'])
      .where('cr.status', '=', 'pending')
      .orderBy('cr.created_at', 'asc')
      .execute();

    res.json(requests);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/course-requests/:id/approve
// Approve a request and add the course to the catalogue.
router.patch(
  '/course-requests/:id/approve',
  async (req, res, next) => {
    const requestId = parseId(req.params.id);

    if (!requestId) {
      res.status(400).json({
        error: 'Invalid course request ID',
      });
      return;
    }

    try {
      const result = await db.transaction().execute(async (trx) => {
    // Identify the department before acquiring locks.
    const initialRequest = await trx
        .selectFrom('course_requests')
        .select('department_id')
        .where('request_id', '=', requestId)
        .executeTakeFirst();

    if (!initialRequest) {
        return { outcome: 'not_found' } as const;
    }

    // Always lock the department first.
    await trx
        .selectFrom('departments')
        .select('department_id')
        .where('department_id', '=', initialRequest.department_id)
        .forUpdate()
        .executeTakeFirstOrThrow();

    // Lock and re-read the request after acquiring the department lock.
    const request = await trx
        .selectFrom('course_requests')
        .selectAll()
        .where('request_id', '=', requestId)
        .forUpdate()
        .executeTakeFirst();

    if (!request) {
        return { outcome: 'not_found' } as const;
    }

    if (request.status !== 'pending') {
        return { outcome: 'already_approved' } as const;
    }

        const existingCourse = await trx
          .selectFrom('courses')
          .select('course_id')
          .where('department_id', '=', request.department_id)
          .where(
            sql`upper(trim(course_code))`,
            '=',
            request.course_code.trim().toUpperCase()
          )
          .executeTakeFirst();

        if (existingCourse) {
          return { outcome: 'duplicate' } as const;
        }

        const course = await trx
          .insertInto('courses')
          .values({
            department_id: request.department_id,
            course_code: request.course_code.trim().toUpperCase(),
            course_name: request.course_name,
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await trx
          .updateTable('course_requests')
          .set({
            status: 'approved',
            reviewed_at: new Date(),
          })
          .where('request_id', '=', requestId)
          .execute();

        return { outcome: 'approved', course } as const;
      });

      if (result.outcome === 'not_found') {
        res.status(404).json({
          error: 'Course request not found',
        });
        return;
      }

      if (result.outcome === 'already_approved') {
        res.status(409).json({
          error: 'This request has already been approved',
        });
        return;
      }

      if (result.outcome === 'duplicate') {
        res.status(409).json({
          error: 'This course already exists in the catalogue',
        });
        return;
      }

      res.json({
        message: 'Course approved successfully',
        course: result.course,
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === '23505'
      ) {
        res.status(409).json({
          error: 'This course already exists in the catalogue',
        });
        return;
      }

      next(error);
    }
  }
);

export default router;