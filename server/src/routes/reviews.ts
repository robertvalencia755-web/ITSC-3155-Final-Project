import { Router } from 'express';
import { db } from '../db/database.js';
import {
  isValidGrade,
  isValidID,
  isValidIsAnonymous,
  isValidRating,
  isValidReviewText,
  isValidSemester,
  isValidSkills,
  isValidTextbookUsed,
  isValidTimeCommitment,
  validateReview,
} from '../Validation/reviewValidation.js';
import { requireAuth } from '../auth/session.js';
import { parseId } from './helpers.js';

const router = Router();

// "fall 2026" -> "Fall 2026". The validator already accepts any capitalization.
function normalizeSemester(semester: string): string {
  const [season, year] = semester.split(' ');
  return `${season[0].toUpperCase()}${season.slice(1).toLowerCase()} ${year}`;
}

// POST /api/reviews
// Requires a signed-in user. The author is always the session's user; a user_id in the
// body is ignored, so nobody can post a review under someone else's account.
router.post('/', requireAuth, async (req, res) => {
  const body = req.body ?? {};
  const review = {
    user_id: req.user!.user_id,
    professor_id: body.professor_id,
    course_id: body.course_id,
    overall_rating: body.overall_rating,
    difficulty: body.difficulty,
    usefulness: body.usefulness,
    grade: body.grade ?? null,
    semester: body.semester,
    textbook_used: body.textbook_used,
    workload: body.workload ?? null,
    skills: body.skills ?? null,
    time_commitment: body.time_commitment ?? null,
    review_text: body.review_text ?? null,
    is_anonymous: body.is_anonymous,
  };

  if (
    !validateReview(review) ||
    !isValidID(review.professor_id) ||
    (review.workload !== null && typeof review.workload !== 'string')
  ) {
    res.status(400).json({ error: 'Invalid review' });
    return;
  }

  try {
    const [professor, course] = await Promise.all([
      db
        .selectFrom('professors')
        .select('professor_id')
        .where('professor_id', '=', review.professor_id as number)
        .executeTakeFirst(),
      db
        .selectFrom('courses')
        .select('course_id')
        .where('course_id', '=', review.course_id as number)
        .executeTakeFirst(),
    ]);

    if (!professor) {
      res.status(400).json({ error: 'Professor not found' });
      return;
    }

    if (!course) {
      res.status(400).json({ error: 'Course not found' });
      return;
    }

    const created = await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('professor_courses')
        .values({
          professor_id: review.professor_id as number,
          course_id: review.course_id as number,
        })
        .onConflict((oc) => oc.columns(['professor_id', 'course_id']).doNothing())
        .execute();

      return trx
        .insertInto('reviews')
        .values({
          ...review,
          course_id: review.course_id as number,
          overall_rating: review.overall_rating as number,
          difficulty: review.difficulty as number,
          usefulness: review.usefulness as number,
          grade: review.grade as string | null,
          semester: normalizeSemester(review.semester as string),
          textbook_used: review.textbook_used as boolean,
          workload: review.workload as string | null,
          skills: review.skills as string[] | null,
          time_commitment: review.time_commitment as number | null,
          review_text: review.review_text as string | null,
          is_anonymous: Boolean(review.is_anonymous),
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Failed to create review:', error);
    res.status(500).json({
      error: 'Failed to create review',
    });
  }
});

// PATCH /api/reviews/:id
// Author-only: edit an existing review by ID.
router.patch('/:id', requireAuth, async (req, res) => {
  const reviewId = parseId(req.params.id);
  if (!reviewId) {
    res.status(400).json({ error: 'Review ID must be a positive integer' });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const updates: {
    professor_id?: number;
    overall_rating?: number;
    difficulty?: number;
    usefulness?: number;
    grade?: string | null;
    semester?: string;
    textbook_used?: boolean;
    workload?: string | null;
    skills?: string[] | null;
    time_commitment?: number | null;
    review_text?: string | null;
    is_anonymous?: boolean;
  } = {};

  if (body.professor_id !== undefined) {
    if (!isValidID(body.professor_id)) {
      res.status(400).json({ error: 'Professor ID must be a positive integer' });
      return;
    }
    updates.professor_id = body.professor_id;
  }

  if (body.overall_rating !== undefined) {
    if (!isValidRating(body.overall_rating)) {
      res.status(400).json({ error: 'Overall rating must be an integer between 1 and 5' });
      return;
    }
    updates.overall_rating = body.overall_rating;
  }

  if (body.difficulty !== undefined) {
    if (!isValidRating(body.difficulty)) {
      res.status(400).json({ error: 'Difficulty must be an integer between 1 and 5' });
      return;
    }
    updates.difficulty = body.difficulty;
  }

  if (body.usefulness !== undefined) {
    if (!isValidRating(body.usefulness)) {
      res.status(400).json({ error: 'Usefulness must be an integer between 1 and 5' });
      return;
    }
    updates.usefulness = body.usefulness;
  }

  if (body.grade !== undefined) {
    if (!isValidGrade(body.grade)) {
      res.status(400).json({ error: 'Grade must be A, B, C, D, F, or null' });
      return;
    }
    updates.grade = body.grade;
  }

  if (body.semester !== undefined) {
    if (!isValidSemester(body.semester)) {
      res.status(400).json({ error: 'Semester must be Spring, Fall, or Summer followed by a 4-digit year' });
      return;
    }
    updates.semester = normalizeSemester(body.semester);
  }

  if (body.textbook_used !== undefined) {
    if (!isValidTextbookUsed(body.textbook_used)) {
      res.status(400).json({ error: 'textbook_used must be a boolean' });
      return;
    }
    updates.textbook_used = body.textbook_used;
  }

  if (body.workload !== undefined) {
    if (body.workload !== null && typeof body.workload !== 'string') {
      res.status(400).json({ error: 'Workload must be a string or null' });
      return;
    }
    updates.workload = body.workload;
  }

  if (body.skills !== undefined) {
    if (!isValidSkills(body.skills)) {
      res.status(400).json({ error: 'Skills must be an array of non-empty strings or null' });
      return;
    }
    updates.skills = body.skills;
  }

  if (body.time_commitment !== undefined) {
    if (!isValidTimeCommitment(body.time_commitment)) {
      res.status(400).json({ error: 'Time commitment must be a non-negative number or null' });
      return;
    }
    updates.time_commitment = body.time_commitment;
  }

  if (body.review_text !== undefined) {
    if (!isValidReviewText(body.review_text)) {
      res.status(400).json({ error: 'Review text must be a non-empty string or null' });
      return;
    }
    updates.review_text = typeof body.review_text === 'string' ? body.review_text.trim() : null;
  }

  if (body.is_anonymous !== undefined) {
    if (!isValidIsAnonymous(body.is_anonymous)) {
      res.status(400).json({ error: 'is_anonymous must be a boolean' });
      return;
    }
    updates.is_anonymous = body.is_anonymous;
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'At least one field to update is required' });
    return;
  }

  try {
    const existing = await db
      .selectFrom('reviews')
      .select(['review_id', 'user_id', 'course_id', 'professor_id'])
      .where('review_id', '=', reviewId)
      .executeTakeFirst();

    if (!existing) {
      res.status(404).json({ error: 'Review not found' });
      return;
    }

    if (existing.user_id !== req.user!.user_id) {
      res.status(403).json({ error: 'You can only edit your own reviews' });
      return;
    }

    if (updates.professor_id !== undefined) {
      const professor = await db
        .selectFrom('professors')
        .select('professor_id')
        .where('professor_id', '=', updates.professor_id)
        .executeTakeFirst();

      if (!professor) {
        res.status(400).json({ error: 'Professor not found' });
        return;
      }
    }

    const updated = await db.transaction().execute(async (trx) => {
      if (updates.professor_id !== undefined) {
        await trx
          .insertInto('professor_courses')
          .values({
            professor_id: updates.professor_id,
            course_id: existing.course_id,
          })
          .onConflict((oc) => oc.columns(['professor_id', 'course_id']).doNothing())
          .execute();
      }

      return trx
        .updateTable('reviews')
        .set(updates)
        .where('review_id', '=', reviewId)
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    res.json(updated);
  } catch (error) {
    console.error('Failed to update review:', error);
    res.status(500).json({ error: 'Failed to update review' });
  }
});

// DELETE /api/reviews/:id
// Admin or review author: delete a review by ID.
router.delete('/:id', requireAuth, async (req, res) => {
  const reviewId = parseId(req.params.id);
  if (!reviewId) {
    res.status(400).json({ error: 'Review ID must be a positive integer' });
    return;
  }

  try {
    const existing = await db
      .selectFrom('reviews')
      .select(['review_id', 'user_id', 'course_id', 'professor_id'])
      .where('review_id', '=', reviewId)
      .executeTakeFirst();

    if (!existing) {
      res.status(404).json({ error: 'Review not found' });
      return;
    }

    if (!req.user!.is_admin && existing.user_id !== req.user!.user_id) {
      res.status(403).json({ error: 'You can only delete your own reviews' });
      return;
    }

    const deleted = await db
      .deleteFrom('reviews')
      .where('review_id', '=', reviewId)
      .returning(['review_id', 'course_id', 'professor_id'])
      .executeTakeFirst();

    if (!deleted) {
      res.status(404).json({ error: 'Review not found' });
      return;
    }

    res.json({
      message: 'Review deleted successfully',
      review: deleted,
    });
  } catch (error) {
    console.error('Failed to delete review:', error);
    res.status(500).json({ error: 'Failed to delete review' });
  }
});

export default router;
