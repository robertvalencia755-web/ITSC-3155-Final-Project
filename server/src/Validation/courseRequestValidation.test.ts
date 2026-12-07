import { describe, expect, it } from 'vitest';
import {
  normalizeCourseCode,
  validateApprovalCourseCode,
  validateCourseRequestInput,
  validateRejectionReason,
} from './courseRequestValidation.js';

describe('validateCourseRequestInput', () => {
  it('accepts valid input and trims/normalizes fields', () => {
    const result = validateCourseRequestInput({
      course_name: '  Applied Machine Learning  ',
      course_code: '  itsc   4155 ',
      department_id: '1',
      course_description: '  Covers supervised and unsupervised learning models. ',
      reason: '  Requested by CS majors  ',
    });

    expect(result).toEqual({
      value: {
        course_name: 'Applied Machine Learning',
        course_code: 'ITSC 4155',
        department_id: 1,
        course_description: 'Covers supervised and unsupervised learning models.',
        reason: 'Requested by CS majors',
      },
    });
  });

  it('allows optional course_code and reason to be omitted or blank', () => {
    const result = validateCourseRequestInput({
      course_name: 'Quantum Computing Seminar',
      course_code: '   ',
      department_id: 2,
      course_description: 'Introduction to qubits, gates, and quantum algorithms.',
      reason: '',
    });

    expect(result).toEqual({
      value: {
        course_name: 'Quantum Computing Seminar',
        course_code: null,
        department_id: 2,
        course_description: 'Introduction to qubits, gates, and quantum algorithms.',
        reason: null,
      },
    });
  });

  it('rejects missing, empty, or invalid fields', () => {
    expect(validateCourseRequestInput(null)).toHaveProperty('error');
    expect(
      validateCourseRequestInput({
        course_name: '   ',
        department_id: 1,
        course_description: 'Valid description here',
      })
    ).toHaveProperty('error');
    expect(
      validateCourseRequestInput({
        course_name: 'Valid Course Name',
        department_id: -3,
        course_description: 'Valid description here',
      })
    ).toHaveProperty('error');
    expect(
      validateCourseRequestInput({
        course_name: 'Valid Course Name',
        department_id: 1,
        course_description: 'abc',
      })
    ).toHaveProperty('error');
    expect(
      validateCourseRequestInput({
        course_name: 'Valid Course Name',
        course_code: 'A'.repeat(31),
        department_id: 1,
        course_description: 'Valid description here',
      })
    ).toHaveProperty('error');
  });
});

describe('validateApprovalCourseCode', () => {
  it('uses admin-supplied course code or falls back to request code', () => {
    expect(validateApprovalCourseCode(' itsc 4155 ', null)).toEqual({ value: 'ITSC 4155' });
    expect(validateApprovalCourseCode(undefined, 'math 3100')).toEqual({ value: 'MATH 3100' });
    expect(validateApprovalCourseCode('', 'math 3100')).toEqual({ value: 'MATH 3100' });
  });

  it('rejects when neither body nor request has a course code', () => {
    expect(validateApprovalCourseCode('', null)).toHaveProperty('error');
    expect(validateApprovalCourseCode(undefined, null)).toHaveProperty('error');
  });
});

describe('validateRejectionReason & normalizeCourseCode', () => {
  it('normalizes whitespace and case in course codes', () => {
    expect(normalizeCourseCode('  itcs   3160  ')).toBe('ITCS 3160');
  });

  it('handles optional rejection reasons', () => {
    expect(validateRejectionReason(undefined)).toEqual({ value: null });
    expect(validateRejectionReason('   ')).toEqual({ value: null });
    expect(validateRejectionReason('  Duplicate of existing course  ')).toEqual({
      value: 'Duplicate of existing course',
    });
    expect(validateRejectionReason(123)).toHaveProperty('error');
  });
});
