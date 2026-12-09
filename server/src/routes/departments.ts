import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { requireAdmin } from '../auth/session.js';
import { parseId } from './helpers.js';

const router = Router();
const DEPARTMENT_NAME_MIN = 2;
const DEPARTMENT_NAME_MAX = 100;

// GET /api/departments
// For department filter dropdowns.
router.get('/', async (_req, res) => {
  try {
    const departments = await db
      .selectFrom('departments')
      .selectAll()
      .orderBy('department_name')
      .execute();

    res.json(departments);
  } catch (error) {
    console.error('Failed to fetch departments:', error);
    res.status(500).json({
      error: 'Failed to fetch departments',
    });
  }
});

// POST /api/departments
// Admin-only: create a new department.
router.post('/', requireAdmin, async (req, res) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawName =
    typeof body.department_name === 'string'
      ? body.department_name.replace(/\0/g, '').trim()
      : '';

  if (rawName.length < DEPARTMENT_NAME_MIN || rawName.length > DEPARTMENT_NAME_MAX) {
    res.status(400).json({
      error: `Department name must be between ${DEPARTMENT_NAME_MIN} and ${DEPARTMENT_NAME_MAX} characters`,
    });
    return;
  }

  try {
    const existing = await db
      .selectFrom('departments')
      .select('department_id')
      .where(sql`lower(trim(department_name))`, '=', rawName.toLowerCase())
      .executeTakeFirst();

    if (existing) {
      res.status(409).json({ error: 'A department with this name already exists' });
      return;
    }

    const created = await db
      .insertInto('departments')
      .values({ department_name: rawName })
      .returning(['department_id', 'department_name'])
      .executeTakeFirstOrThrow();

    res.status(201).json(created);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      res.status(409).json({ error: 'A department with this name already exists' });
      return;
    }
    console.error('Failed to add department:', error);
    res.status(500).json({ error: 'Failed to add department' });
  }
});

// DELETE /api/departments/:id
// Admin-only: delete an empty department (no courses or professors).
router.delete('/:id', requireAdmin, async (req, res) => {
  const departmentId = parseId(req.params.id);
  if (!departmentId) {
    res.status(400).json({ error: 'Department ID must be a positive integer' });
    return;
  }

  try {
    const result = await db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom('departments')
        .select(['department_id', 'department_name'])
        .where('department_id', '=', departmentId)
        .executeTakeFirst();

      if (!existing) {
        return { status: 404 as const, error: 'Department not found' };
      }

      const [courseInDept, professorInDept] = await Promise.all([
        trx
          .selectFrom('courses')
          .select('course_id')
          .where('department_id', '=', departmentId)
          .executeTakeFirst(),
        trx
          .selectFrom('professors')
          .select('professor_id')
          .where('department_id', '=', departmentId)
          .executeTakeFirst(),
      ]);

      if (courseInDept || professorInDept) {
        return {
          status: 409 as const,
          error: 'Cannot delete a department that still has courses or professors. Delete them first.',
        };
      }

      await trx
        .deleteFrom('course_requests')
        .where('department_id', '=', departmentId)
        .execute();

      await trx
        .deleteFrom('professor_requests')
        .where('department_id', '=', departmentId)
        .execute();

      const deleted = await trx
        .deleteFrom('departments')
        .where('department_id', '=', departmentId)
        .returning(['department_id', 'department_name'])
        .executeTakeFirstOrThrow();

      return { status: 200 as const, department: deleted };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      message: 'Department deleted successfully',
      department: result.department,
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23503'
    ) {
      res.status(409).json({
        error: 'Cannot delete a department that is still referenced by other records.',
      });
      return;
    }
    console.error('Failed to delete department:', error);
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

export default router;
