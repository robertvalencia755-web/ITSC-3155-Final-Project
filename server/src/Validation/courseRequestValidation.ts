import { isValidID } from './reviewValidation.js';

export const COURSE_NAME_MIN = 2;
export const COURSE_NAME_MAX = 200;
export const COURSE_CODE_MAX = 30;
export const COURSE_DESCRIPTION_MIN = 5;
export const COURSE_DESCRIPTION_MAX = 2000;
export const REASON_MAX = 1000;

export interface CourseRequestInput {
  course_name: string;
  course_code: string | null;
  department_id: number;
  course_description: string;
  reason: string | null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  return value.replace(/\0/g, '').trim();
}

export function normalizeCourseCode(value: string): string {
  return value.replace(/\0/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
}

export function parseDepartmentId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return isValidID(raw) ? raw : null;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const id = Number(raw.trim());
    return isValidID(id) ? id : null;
  }
  return null;
}

export function validateCourseRequestInput(
  body: unknown
): { value: CourseRequestInput } | { error: string } {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  const courseName = cleanText(data.course_name);
  if (!courseName) {
    return { error: 'Course name is required' };
  }
  if (courseName.length < COURSE_NAME_MIN || courseName.length > COURSE_NAME_MAX) {
    return {
      error: `Course name must be between ${COURSE_NAME_MIN} and ${COURSE_NAME_MAX} characters`,
    };
  }

  let courseCode: string | null = null;
  if (data.course_code !== undefined && data.course_code !== null) {
    if (typeof data.course_code !== 'string') {
      return { error: 'Course code must be a string' };
    }
    const normalized = normalizeCourseCode(data.course_code);
    if (normalized.length > COURSE_CODE_MAX) {
      return { error: `Course code must be at most ${COURSE_CODE_MAX} characters` };
    }
    courseCode = normalized.length > 0 ? normalized : null;
  }

  const departmentId = parseDepartmentId(data.department_id);
  if (!departmentId) {
    return { error: 'A valid department is required' };
  }

  const description = cleanText(data.course_description);
  if (!description) {
    return { error: 'Course description is required' };
  }
  if (description.length < COURSE_DESCRIPTION_MIN || description.length > COURSE_DESCRIPTION_MAX) {
    return {
      error: `Course description must be between ${COURSE_DESCRIPTION_MIN} and ${COURSE_DESCRIPTION_MAX} characters`,
    };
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
      course_name: courseName,
      course_code: courseCode,
      department_id: departmentId,
      course_description: description,
      reason,
    },
  };
}

export function validateRejectionReason(
  raw: unknown
): { value: string | null } | { error: string } {
  if (raw === undefined || raw === null) {
    return { value: null };
  }
  if (typeof raw !== 'string') {
    return { error: 'Rejection reason must be a string' };
  }
  const trimmed = raw.replace(/\0/g, '').trim();
  if (trimmed.length > REASON_MAX) {
    return { error: `Rejection reason must be at most ${REASON_MAX} characters` };
  }
  return { value: trimmed.length > 0 ? trimmed : null };
}

export function validateApprovalCourseCode(
  bodyCode: unknown,
  existingRequestCode: string | null
): { value: string } | { error: string } {
  if (bodyCode !== undefined && bodyCode !== null) {
    if (typeof bodyCode !== 'string') {
      return { error: 'Course code must be a string' };
    }
    const normalized = normalizeCourseCode(bodyCode);
    if (normalized.length > COURSE_CODE_MAX) {
      return { error: `Course code must be at most ${COURSE_CODE_MAX} characters` };
    }
    if (normalized.length > 0) {
      return { value: normalized };
    }
  }

  if (existingRequestCode) {
    const normalized = normalizeCourseCode(existingRequestCode);
    if (normalized.length > 0 && normalized.length <= COURSE_CODE_MAX) {
      return { value: normalized };
    }
  }

  return { error: 'A course code is required to approve and add this course to the catalogue' };
}
