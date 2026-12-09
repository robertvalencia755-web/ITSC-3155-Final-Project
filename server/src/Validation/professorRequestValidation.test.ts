import { describe, expect, it } from 'vitest';
import { validateProfessorRequestInput } from './professorRequestValidation.js';

describe('validateProfessorRequestInput', () => {
  it('accepts a valid professor request with department_id', () => {
    const result = validateProfessorRequestInput({
      professor_name: '  Dr. Ada Lovelace  ',
      department_id: 2,
      reason: 'Teaches COMP 101',
    });

    expect(result).toEqual({
      value: {
        professor_name: 'Dr. Ada Lovelace',
        department_id: 2,
        course_id: null,
        reason: 'Teaches COMP 101',
      },
    });
  });

  it('accepts a valid professor request with course_id and omitted department_id', () => {
    const result = validateProfessorRequestInput({
      professor_name: 'Alan Turing',
      course_id: 5,
    });

    expect(result).toEqual({
      value: {
        professor_name: 'Alan Turing',
        department_id: null,
        course_id: 5,
        reason: null,
      },
    });
  });

  it('rejects missing or too-short professor name', () => {
    expect(validateProfessorRequestInput({ department_id: 1 })).toEqual({
      error: 'Professor name is required',
    });
    expect(validateProfessorRequestInput({ professor_name: 'A', department_id: 1 })).toEqual({
      error: 'Professor name must be between 2 and 150 characters',
    });
  });

  it('rejects when neither department_id nor course_id is provided', () => {
    expect(validateProfessorRequestInput({ professor_name: 'Grace Hopper' })).toEqual({
      error: 'A valid department is required',
    });
  });

  it('rejects invalid course_id or overly long reason', () => {
    expect(
      validateProfessorRequestInput({
        professor_name: 'Grace Hopper',
        department_id: 1,
        course_id: -3,
      })
    ).toEqual({
      error: 'Course ID must be a positive integer',
    });

    expect(
      validateProfessorRequestInput({
        professor_name: 'Grace Hopper',
        department_id: 1,
        reason: 'x'.repeat(1001),
      })
    ).toEqual({
      error: 'Reason for request must be at most 1000 characters',
    });
  });
});
