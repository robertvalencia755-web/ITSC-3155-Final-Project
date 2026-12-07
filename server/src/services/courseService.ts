import { Kysely, sql } from 'kysely';
import type { Database } from '../db/types.js';
import { normalizeCourseCode } from '../Validation/courseRequestValidation.js';

export class CourseServiceError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface CreateCourseInput {
  department_id: number;
  course_code: string;
  course_name: string;
}

export interface CreatedCourse {
  course_id: number;
  course_code: string;
  course_name: string;
  department_id: number;
}

export interface DuplicateCourseMatch {
  course_id: number;
  course_code: string;
  course_name: string;
  department_id: number;
  department_name: string;
  match_reason: 'same_code_and_name' | 'same_code' | 'same_name';
}

/**
 * Creates a course after verifying department existence and preventing duplicate
 * (department_id, course_code) entries. Accepts a Kysely instance or transaction.
 */
export async function createCourseRecord(
  executor: Kysely<Database>,
  input: CreateCourseInput
): Promise<CreatedCourse> {
  const normalizedCode = normalizeCourseCode(input.course_code);
  const normalizedName = input.course_name.trim();

  if (!normalizedCode || !normalizedName || !Number.isSafeInteger(input.department_id) || input.department_id <= 0) {
    throw new CourseServiceError(
      400,
      'Course code, course name, and a valid department ID are required'
    );
  }

  const department = await executor
    .selectFrom('departments')
    .select('department_id')
    .where('department_id', '=', input.department_id)
    .executeTakeFirst();

  if (!department) {
    throw new CourseServiceError(400, 'Department not found');
  }

  const existingCourse = await executor
    .selectFrom('courses')
    .select('course_id')
    .where('department_id', '=', input.department_id)
    .where(sql`upper(trim(course_code))`, '=', normalizedCode)
    .executeTakeFirst();

  if (existingCourse) {
    throw new CourseServiceError(
      409,
      'A course with this code already exists in this department'
    );
  }

  try {
    return await executor
      .insertInto('courses')
      .values({
        department_id: input.department_id,
        course_code: normalizedCode,
        course_name: normalizedName,
      })
      .returning(['course_id', 'course_code', 'course_name', 'department_id'])
      .executeTakeFirstOrThrow();
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      throw new CourseServiceError(
        409,
        'A course with this code already exists in this department'
      );
    }
    throw error;
  }
}

/**
 * Finds existing catalogue courses that match the requested code or name (case-insensitive)
 * so administrators can be warned about potential duplicates before approving.
 */
export async function findDuplicateCourses(
  executor: Kysely<Database>,
  input: { course_code: string | null; course_name: string }
): Promise<DuplicateCourseMatch[]> {
  const normalizedCode = input.course_code ? normalizeCourseCode(input.course_code) : null;
  const normalizedName = input.course_name.trim().toLowerCase();

  const candidates = await executor
    .selectFrom('courses as c')
    .innerJoin('departments as d', 'd.department_id', 'c.department_id')
    .select([
      'c.course_id',
      'c.course_code',
      'c.course_name',
      'c.department_id',
      'd.department_name',
    ])
    .where((eb) => {
      const conditions = [eb(sql`lower(trim(c.course_name))`, '=', normalizedName)];
      if (normalizedCode) {
        conditions.push(eb(sql`upper(trim(c.course_code))`, '=', normalizedCode));
      }
      return eb.or(conditions);
    })
    .execute();

  return candidates.map((course) => {
    const codeMatches =
      normalizedCode !== null &&
      normalizeCourseCode(course.course_code) === normalizedCode;
    const nameMatches = course.course_name.trim().toLowerCase() === normalizedName;

    let match_reason: DuplicateCourseMatch['match_reason'] = 'same_name';
    if (codeMatches && nameMatches) {
      match_reason = 'same_code_and_name';
    } else if (codeMatches) {
      match_reason = 'same_code';
    }

    return {
      ...course,
      match_reason,
    };
  });
}
