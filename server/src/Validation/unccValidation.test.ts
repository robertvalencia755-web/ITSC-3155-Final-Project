import { describe, expect, it } from 'vitest';
import { normalizeCode, validateUnccEmail } from './unccValidation.js';

describe('validateUnccEmail', () => {
  it('accepts charlotte.edu and uncc.edu addresses and lowercases them', () => {
    expect(validateUnccEmail(' Niner.Norm@Charlotte.edu ')).toEqual({ value: 'niner.norm@charlotte.edu' });
    expect(validateUnccEmail('nnorm1@uncc.edu')).toEqual({ value: 'nnorm1@uncc.edu' });
  });

  it('rejects other domains, including look-alikes', () => {
    for (const email of [
      'someone@gmail.com',
      'someone@charlotte.edu.evil.com',
      'someone@notcharlotte.edu',
      'someone@mail.charlotte.edu',
    ]) {
      expect(validateUnccEmail(email)).toEqual({ error: 'Use your @charlotte.edu or @uncc.edu address' });
    }
  });

  it('rejects malformed or missing input', () => {
    expect(validateUnccEmail('')).toHaveProperty('error');
    expect(validateUnccEmail(undefined)).toHaveProperty('error');
    expect(validateUnccEmail('@charlotte.edu')).toHaveProperty('error');
    expect(validateUnccEmail('two words@charlotte.edu')).toHaveProperty('error');
  });
});

describe('normalizeCode', () => {
  it('accepts six digits, ignoring spaces', () => {
    expect(normalizeCode('123456')).toBe('123456');
    expect(normalizeCode(' 123 456 ')).toBe('123456');
    expect(normalizeCode('012345')).toBe('012345');
  });

  it('rejects anything else', () => {
    expect(normalizeCode('12345')).toBeNull();
    expect(normalizeCode('1234567')).toBeNull();
    expect(normalizeCode('12a456')).toBeNull();
    expect(normalizeCode(null)).toBeNull();
  });
});
