import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { requireAdmin } from '../auth/session.js';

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

export default router;
