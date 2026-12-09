import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { parseId, reviewStats, sanitizeReviewForViewer, searchPattern } from './helpers.js';
import { requireAdmin } from '../auth/session.js';
import { parseDepartmentId } from '../Validation/courseRequestValidation.js';
import { PROFESSOR_NAME_MAX, PROFESSOR_NAME_MIN } from '../Validation/professorRequestValidation.js';

const router = Router();

// GET /api/professors
// Optional filters: ?q= matches the professor's name, ?department_id= narrows to one department.
router.get('/', async (req, res) => {
  const pattern = searchPattern(req.query.q);
  const departmentId = parseId(req.query.department_id);

  try {
    let query = db
      .selectFrom('professors as p')
      .innerJoin('departments as d', 'd.department_id', 'p.department_id')
      .leftJoin('reviews as r', 'r.professor_id', 'p.professor_id')
      .select([
        'p.professor_id',
        'p.name',
        'p.department_id',
        'd.department_name',
        ...reviewStats,
      ])
      .groupBy(['p.professor_id', 'd.department_name'])
      .orderBy('p.name');

    if (pattern) {
      query = query.where('p.name', 'ilike', pattern);
    }
    if (departmentId) {
      query = query.where('p.department_id', '=', departmentId);
    }

    res.json(await query.execute());
  } catch (error) {
    console.error('Failed to fetch professors:', error);
    res.status(500).json({
      error: 'Failed to fetch professors',
    });
  }
});

// POST /api/professors
// Admin-only: create a new professor in a department.
router.post('/', requireAdmin, async (req, res) => {
  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const rawName = typeof body.name === 'string' ? body.name.replace(/\0/g, '').trim() : '';
  const departmentId = parseDepartmentId(body.department_id);

  if (rawName.length < PROFESSOR_NAME_MIN || rawName.length > PROFESSOR_NAME_MAX) {
    res.status(400).json({
      error: `Professor name must be between ${PROFESSOR_NAME_MIN} and ${PROFESSOR_NAME_MAX} characters`,
    });
    return;
  }

  if (!departmentId) {
    res.status(400).json({ error: 'A valid department ID is required' });
    return;
  }

  try {
    const department = await db
      .selectFrom('departments')
      .select(['department_id', 'department_name'])
      .where('department_id', '=', departmentId)
      .executeTakeFirst();

    if (!department) {
      res.status(400).json({ error: 'Department not found' });
      return;
    }

    const existing = await db
      .selectFrom('professors')
      .select('professor_id')
      .where('department_id', '=', departmentId)
      .where(sql`lower(trim(name))`, '=', rawName.toLowerCase())
      .executeTakeFirst();

    if (existing) {
      res.status(409).json({
        error: 'A professor with this name already exists in this department',
      });
      return;
    }

    const created = await db
      .insertInto('professors')
      .values({
        department_id: departmentId,
        name: rawName,
      })
      .returning(['professor_id', 'name', 'department_id'])
      .executeTakeFirstOrThrow();

    res.status(201).json({
      ...created,
      department_name: department.department_name,
    });
  } catch (error) {
    console.error('Failed to add professor:', error);
    res.status(500).json({ error: 'Failed to add professor' });
  }
});

// GET /api/professors/:id
// One professor with review averages and the courses they teach
// (each with averages from this professor's reviews only).
router.get('/:id', async (req, res) => {
  const professorId = parseId(req.params.id);
  if (!professorId) {
    res.status(400).json({ error: 'Professor ID must be a positive integer' });
    return;
  }

  try {
    const professor = await db
      .selectFrom('professors as p')
      .innerJoin('departments as d', 'd.department_id', 'p.department_id')
      .leftJoin('reviews as r', 'r.professor_id', 'p.professor_id')
      .select([
        'p.professor_id',
        'p.name',
        'p.department_id',
        'd.department_name',
        ...reviewStats,
      ])
      .where('p.professor_id', '=', professorId)
      .groupBy(['p.professor_id', 'd.department_name'])
      .executeTakeFirst();

    if (!professor) {
      res.status(404).json({ error: 'Professor not found' });
      return;
    }

    const courses = await db
      .selectFrom('professor_courses as pc')
      .innerJoin('courses as c', 'c.course_id', 'pc.course_id')
      .innerJoin('departments as d', 'd.department_id', 'c.department_id')
      .leftJoin('reviews as r', (join) =>
        join
          .onRef('r.professor_id', '=', 'pc.professor_id')
          .onRef('r.course_id', '=', 'pc.course_id')
      )
      .select([
        'c.course_id',
        'c.course_code',
        'c.course_name',
        'c.department_id',
        'd.department_name',
        ...reviewStats,
      ])
      .where('pc.professor_id', '=', professorId)
      .groupBy(['c.course_id', 'd.department_name'])
      .orderBy('c.course_code')
      .execute();

    res.json({ ...professor, courses });
  } catch (error) {
    console.error('Failed to fetch professor:', error);
    res.status(500).json({
      error: 'Failed to fetch professor',
    });
  }
});

// PATCH /api/professors/:id
// Admin-only: update a professor's name and/or department.
router.patch('/:id', requireAdmin, async (req, res) => {
  const professorId = parseId(req.params.id);
  if (!professorId) {
    res.status(400).json({ error: 'Professor ID must be a positive integer' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const updates: { name?: string; department_id?: number } = {};

  if (body.name !== undefined) {
    if (typeof body.name !== 'string') {
      res.status(400).json({ error: 'Professor name must be a string' });
      return;
    }
    const trimmedName = body.name.replace(/\0/g, '').trim();
    if (trimmedName.length < PROFESSOR_NAME_MIN || trimmedName.length > PROFESSOR_NAME_MAX) {
      res.status(400).json({
        error: `Professor name must be between ${PROFESSOR_NAME_MIN} and ${PROFESSOR_NAME_MAX} characters`,
      });
      return;
    }
    updates.name = trimmedName;
  }

  if (body.department_id !== undefined) {
    const deptId = parseDepartmentId(body.department_id);
    if (!deptId) {
      res.status(400).json({ error: 'A valid department ID is required' });
      return;
    }
    updates.department_id = deptId;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'At least one field to update is required' });
    return;
  }

  try {
    const existing = await db
      .selectFrom('professors')
      .select('professor_id')
      .where('professor_id', '=', professorId)
      .executeTakeFirst();

    if (!existing) {
      res.status(404).json({ error: 'Professor not found' });
      return;
    }

    if (updates.department_id !== undefined) {
      const dept = await db
        .selectFrom('departments')
        .select('department_id')
        .where('department_id', '=', updates.department_id)
        .executeTakeFirst();

      if (!dept) {
        res.status(400).json({ error: 'Department not found' });
        return;
      }
    }

    await db
      .updateTable('professors')
      .set(updates)
      .where('professor_id', '=', professorId)
      .execute();

    const updated = await db
      .selectFrom('professors as p')
      .innerJoin('departments as d', 'd.department_id', 'p.department_id')
      .select([
        'p.professor_id',
        'p.name',
        'p.department_id',
        'd.department_name',
      ])
      .where('p.professor_id', '=', professorId)
      .executeTakeFirstOrThrow();

    res.json(updated);
  } catch (error) {
    console.error('Failed to update professor:', error);
    res.status(500).json({ error: 'Failed to update professor' });
  }
});

// DELETE /api/professors/:id
// Admin-only: permanently delete a professor and their cascaded course links/reviews.
router.delete('/:id', requireAdmin, async (req, res) => {
  const professorId = parseId(req.params.id);
  if (!professorId) {
    res.status(400).json({ error: 'Professor ID must be a positive integer' });
    return;
  }

  try {
    const deleted = await db
      .deleteFrom('professors')
      .where('professor_id', '=', professorId)
      .returning(['professor_id', 'name'])
      .executeTakeFirst();

    if (!deleted) {
      res.status(404).json({ error: 'Professor not found' });
      return;
    }

    res.json({
      message: 'Professor deleted successfully',
      professor: deleted,
    });
  } catch (error) {
    console.error('Failed to delete professor:', error);
    res.status(500).json({ error: 'Failed to delete professor' });
  }
});

// GET /api/professors/:id/reviews
// Newest first, across every course this professor teaches.
router.get('/:id/reviews', async (req, res) => {
  const professorId = parseId(req.params.id);
  if (!professorId) {
    res.status(400).json({ error: 'Professor ID must be a positive integer' });
    return;
  }

  try {
    const reviews = await db
      .selectFrom('reviews as r')
      .innerJoin('users as u', 'u.user_id', 'r.user_id')
      .innerJoin('courses as c', 'c.course_id', 'r.course_id')
      .selectAll('r')
      .select(['u.username', 'c.course_code', 'c.course_name', sql<boolean>`u.uncc_verified_at is not null`.as('uncc_verified')])
      .where('r.professor_id', '=', professorId)
      .orderBy('r.date_written', 'desc')
      .orderBy('r.review_id', 'desc')
      .execute();

    res.json(reviews.map((review) => sanitizeReviewForViewer(review, req.user)));
  } catch (error) {
    console.error('Failed to fetch professor reviews:', error);
    res.status(500).json({
      error: 'Failed to fetch professor reviews',
    });
  }
});

export default router;
