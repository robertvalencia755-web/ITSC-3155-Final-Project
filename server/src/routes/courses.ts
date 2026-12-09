import { Router } from 'express';
import { sql } from 'kysely';
import { db } from '../db/database.js';
import { parseId, reviewStats, sanitizeReviewForViewer, searchPattern } from './helpers.js';
import { CourseServiceError, createCourseRecord } from '../services/courseService.js';
import { requireAdmin } from '../auth/session.js';
import {
  COURSE_CODE_MAX,
  COURSE_NAME_MAX,
  COURSE_NAME_MIN,
  normalizeCourseCode,
  parseDepartmentId,
} from '../Validation/courseRequestValidation.js';

const router = Router();

// GET /api/courses
// Optional filters: ?q= matches course code, course name, a professor who teaches it,
// or a skill listed in one of its reviews. ?department_id= and ?professor_id= narrow further.
router.get('/', async (req, res) => {
  const pattern = searchPattern(req.query.q);
  const departmentId = parseId(req.query.department_id);
  const professorId = parseId(req.query.professor_id);

  try {
    let query = db
      .selectFrom('courses as c')
      .innerJoin('departments as d', 'd.department_id', 'c.department_id')
      .leftJoin('reviews as r', 'r.course_id', 'c.course_id')
      .select([
        'c.course_id',
        'c.course_code',
        'c.course_name',
        'c.department_id',
        'd.department_name',
        ...reviewStats,
      ])
      .groupBy(['c.course_id', 'd.department_name'])
      .orderBy('c.course_code');

    if (pattern) {
      query = query.where((eb) =>
        eb.or([
          eb('c.course_code', 'ilike', pattern),
          eb('c.course_name', 'ilike', pattern),
          eb.exists(
            eb
              .selectFrom('professor_courses as pc')
              .innerJoin('professors as p', 'p.professor_id', 'pc.professor_id')
              .select(sql`1`.as('one'))
              .whereRef('pc.course_id', '=', 'c.course_id')
              .where('p.name', 'ilike', pattern)
          ),
          sql<boolean>`exists (
            select 1 from reviews r2, unnest(r2.skills) as skill
            where r2.course_id = c.course_id and skill ilike ${pattern}
          )`,
        ])
      );
    }

    if (departmentId) {
      query = query.where('c.department_id', '=', departmentId);
    }

    if (professorId) {
      query = query.where((eb) =>
        eb.exists(
          eb
            .selectFrom('professor_courses as pc')
            .select(sql`1`.as('one'))
            .whereRef('pc.course_id', '=', 'c.course_id')
            .where('pc.professor_id', '=', professorId)
        )
      );
    }

    res.json(await query.execute());
  } catch (error) {
    console.error('Failed to fetch courses:', error);
    res.status(500).json({ error: 'Failed to fetch courses' });
  }
});


// POST /api/courses
// Submit a course for administrator approval.
router.post('/', requireAdmin, async (req, res) => {
  const { course_code, course_name } = req.body ?? {};
  const rawDepartmentId = req.body?.department_id;

  const departmentId = parseId(
    typeof rawDepartmentId === 'number'
      ? String(rawDepartmentId)
      : rawDepartmentId
  );

  if (
    typeof course_code !== 'string' ||
    !course_code.trim() ||
    typeof course_name !== 'string' ||
    !course_name.trim() ||
    !departmentId
  ) {
    res.status(400).json({
      error: 'Course code, course name, and a valid department ID are required',
    });
    return;
  }

  try {
    const newCourse = await createCourseRecord(db, {
      department_id: departmentId,
      course_code,
      course_name,
    });

    res.status(201).json(newCourse);
  } catch (error) {
    if (error instanceof CourseServiceError) {
      res.status(error.status).json({ error: error.message });
      return;
    }

    console.error('Failed to add course:', error);
    res.status(500).json({ error: 'Failed to add course' });
  }
});

// GET /api/courses/:id
// One course with its department, review averages, and professors.
router.get('/:id', async (req, res) => {
  const courseId = parseId(req.params.id);

  if (!courseId) {
    res.status(400).json({ error: 'Course ID must be a positive integer' });
    return;
  }

  try {
    const course = await db
      .selectFrom('courses as c')
      .innerJoin('departments as d', 'd.department_id', 'c.department_id')
      .leftJoin('reviews as r', 'r.course_id', 'c.course_id')
      .select([
        'c.course_id',
        'c.course_code',
        'c.course_name',
        'c.department_id',
        'd.department_name',
        ...reviewStats,
      ])
      .where('c.course_id', '=', courseId)
      .groupBy(['c.course_id', 'd.department_name'])
      .executeTakeFirst();

    if (!course) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }

    const professors = await db
      .selectFrom('professor_courses as pc')
      .innerJoin('professors as p', 'p.professor_id', 'pc.professor_id')
      .leftJoin('reviews as r', (join) =>
        join
          .onRef('r.professor_id', '=', 'pc.professor_id')
          .onRef('r.course_id', '=', 'pc.course_id')
      )
      .select(['p.professor_id', 'p.name', ...reviewStats])
      .where('pc.course_id', '=', courseId)
      .groupBy('p.professor_id')
      .orderBy('p.name')
      .execute();

    res.json({ ...course, professors });
  } catch (error) {
    console.error('Failed to fetch course:', error);
    res.status(500).json({ error: 'Failed to fetch course' });
  }
});

// PATCH /api/courses/:id
// Admin-only: update a course's name, code, and/or department.
router.patch('/:id', requireAdmin, async (req, res) => {
  const courseId = parseId(req.params.id);
  if (!courseId) {
    res.status(400).json({ error: 'Course ID must be a positive integer' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const updates: { course_name?: string; course_code?: string; department_id?: number } = {};

  if (body.course_name !== undefined) {
    if (typeof body.course_name !== 'string') {
      res.status(400).json({ error: 'Course name must be a string' });
      return;
    }
    const trimmedName = body.course_name.replace(/\0/g, '').trim();
    if (trimmedName.length < COURSE_NAME_MIN || trimmedName.length > COURSE_NAME_MAX) {
      res.status(400).json({
        error: `Course name must be between ${COURSE_NAME_MIN} and ${COURSE_NAME_MAX} characters`,
      });
      return;
    }
    updates.course_name = trimmedName;
  }

  if (body.course_code !== undefined) {
    if (typeof body.course_code !== 'string') {
      res.status(400).json({ error: 'Course code must be a string' });
      return;
    }
    const normalizedCode = normalizeCourseCode(body.course_code);
    if (!normalizedCode || normalizedCode.length > COURSE_CODE_MAX) {
      res.status(400).json({
        error: `Course code must be between 1 and ${COURSE_CODE_MAX} characters`,
      });
      return;
    }
    updates.course_code = normalizedCode;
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
      .selectFrom('courses')
      .select(['course_id', 'department_id', 'course_code', 'course_name'])
      .where('course_id', '=', courseId)
      .executeTakeFirst();

    if (!existing) {
      res.status(404).json({ error: 'Course not found' });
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

    const nextDepartmentId = updates.department_id ?? existing.department_id;
    const nextCourseCode = updates.course_code ?? existing.course_code;

    if (updates.department_id !== undefined || updates.course_code !== undefined) {
      const duplicate = await db
        .selectFrom('courses')
        .select('course_id')
        .where('department_id', '=', nextDepartmentId)
        .where(sql`upper(trim(course_code))`, '=', nextCourseCode)
        .where('course_id', '!=', courseId)
        .executeTakeFirst();

      if (duplicate) {
        res.status(409).json({
          error: 'A course with this code already exists in this department',
        });
        return;
      }
    }

    await db
      .updateTable('courses')
      .set(updates)
      .where('course_id', '=', courseId)
      .execute();

    const updated = await db
      .selectFrom('courses as c')
      .innerJoin('departments as d', 'd.department_id', 'c.department_id')
      .select([
        'c.course_id',
        'c.course_code',
        'c.course_name',
        'c.department_id',
        'd.department_name',
      ])
      .where('c.course_id', '=', courseId)
      .executeTakeFirstOrThrow();

    res.json(updated);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      res.status(409).json({
        error: 'A course with this code already exists in this department',
      });
      return;
    }
    console.error('Failed to update course:', error);
    res.status(500).json({ error: 'Failed to update course' });
  }
});

// DELETE /api/courses/:id
// Admin-only: permanently delete a course and its cascaded professor links/reviews.
router.delete('/:id', requireAdmin, async (req, res) => {
  const courseId = parseId(req.params.id);
  if (!courseId) {
    res.status(400).json({ error: 'Course ID must be a positive integer' });
    return;
  }

  try {
    const deleted = await db
      .deleteFrom('courses')
      .where('course_id', '=', courseId)
      .returning(['course_id', 'course_code', 'course_name'])
      .executeTakeFirst();

    if (!deleted) {
      res.status(404).json({ error: 'Course not found' });
      return;
    }

    res.json({
      message: 'Course deleted successfully',
      course: deleted,
    });
  } catch (error) {
    console.error('Failed to delete course:', error);
    res.status(500).json({ error: 'Failed to delete course' });
  }
});

// GET /api/courses/:id/reviews
// Newest first. Optional ?professor_id= to show one professor's section.
router.get('/:id/reviews', async (req, res) => {
  const courseId = parseId(req.params.id);

  if (!courseId) {
    res.status(400).json({ error: 'Course ID must be a positive integer' });
    return;
  }

  const professorId = parseId(req.query.professor_id);

  try {
    let query = db
      .selectFrom('reviews as r')
      .innerJoin('users as u', 'u.user_id', 'r.user_id')
      .innerJoin('professors as p', 'p.professor_id', 'r.professor_id')
      .selectAll('r')
      .select(['u.username', 'p.name as professor_name', sql<boolean>`u.uncc_verified_at is not null`.as('uncc_verified')])
      .where('r.course_id', '=', courseId)
      .orderBy('r.date_written', 'desc')
      .orderBy('r.review_id', 'desc');

    if (professorId) {
      query = query.where('r.professor_id', '=', professorId);
    }

    const reviews = await query.execute();
    res.json(reviews.map((review) => sanitizeReviewForViewer(review, req.user)));
  } catch (error) {
    console.error('Failed to fetch course reviews:', error);
    res.status(500).json({ error: 'Failed to fetch course reviews' });
  }
});

export default router;
