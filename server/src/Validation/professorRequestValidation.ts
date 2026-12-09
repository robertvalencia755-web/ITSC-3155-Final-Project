import { isValidID } from './reviewValidation.js';
import { REASON_MAX, parseDepartmentId } from './courseRequestValidation.js';

export const PROFESSOR_NAME_MIN = 2;
export const PROFESSOR_NAME_MAX = 150;

export interface ProfessorRequestInput {
  professor_name: string;
  department_id: number | null;
  course_id: number | null;
  reason: string | null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  return value.replace(/\0/g, '').trim();
}

export function validateProfessorRequestInput(
  body: unknown
): { value: ProfessorRequestInput } | { error: string } {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const professorName = cleanText(data.professor_name);
  if (!professorName) {
    return { error: 'Professor name is required' };
  }
  if (professorName.length < PROFESSOR_NAME_MIN || professorName.length > PROFESSOR_NAME_MAX) {
    return {
      error: `Professor name must be between ${PROFESSOR_NAME_MIN} and ${PROFESSOR_NAME_MAX} characters`,
    };
  }

  let courseId: number | null = null;
  if (data.course_id !== undefined && data.course_id !== null && data.course_id !== '') {
    const parsed = parseDepartmentId(data.course_id);
    if (!parsed || !isValidID(parsed)) {
      return { error: 'Course ID must be a positive integer' };
    }
    courseId = parsed;
  }

  let departmentId: number | null = null;
  if (data.department_id !== undefined && data.department_id !== null && data.department_id !== '') {
    const parsed = parseDepartmentId(data.department_id);
    if (!parsed) {
      return { error: 'A valid department is required' };
    }
    departmentId = parsed;
  }

  if (!departmentId && !courseId) {
    return { error: 'A valid department is required' };
  }

  let reason: string | null = null;
  if (data.reason !== undefined && data.reason !== null) {
    if (typeof data.reason !== 'string') {
      return { error: 'Reason for request must be a string' };
    }
    const trimmedReason = cleanText(data.reason) ?? '';
    if (trimmedReason.length > REASON_MAX) {
      return { error: `Reason for request must be at most ${REASON_MAX} characters` };
    }
    reason = trimmedReason.length > 0 ? trimmedReason : null;
  }

  return {
    value: {
      professor_name: professorName,
      department_id: departmentId,
      course_id: courseId,
      reason,
    },
  };
}
