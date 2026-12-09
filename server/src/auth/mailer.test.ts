import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSend = vi.fn();

vi.mock('resend', () => ({
  Resend: vi.fn(function MockResend() {
    return {
      emails: {
        send: mockSend,
      },
    };
  }),
}));

import { mailIsConsoleOnly, sendMail } from './mailer.js';

describe('mailer', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('mailIsConsoleOnly', () => {
    it('returns true in test environment even when RESEND_API_KEY is set', () => {
      process.env.NODE_ENV = 'test';
      process.env.RESEND_API_KEY = 're_test_123';
      expect(mailIsConsoleOnly()).toBe(true);
    });

    it('returns false in development when RESEND_API_KEY is set', () => {
      process.env.NODE_ENV = 'development';
      process.env.RESEND_API_KEY = 're_test_123';
      expect(mailIsConsoleOnly()).toBe(false);
    });

    it('returns true in development when RESEND_API_KEY is missing', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.RESEND_API_KEY;
      expect(mailIsConsoleOnly()).toBe(true);
    });

    it('returns false in production', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.RESEND_API_KEY;
      expect(mailIsConsoleOnly()).toBe(false);
    });
  });

  describe('sendMail', () => {
    it('sends via Resend when RESEND_API_KEY is set outside test env', async () => {
      process.env.NODE_ENV = 'development';
      process.env.RESEND_API_KEY = 're_live_123';
      mockSend.mockResolvedValue({ data: { id: 'msg_1' }, error: null });

      await sendMail({
        to: 'norm@charlotte.edu',
        subject: 'Your CourseLens verification code',
        text: 'Code: 123456',
        html: '<p>Code: 123456</p>',
      });

      expect(mockSend).toHaveBeenCalledWith({
        from: 'CourseLens <noreply@courselens.shop>',
        to: 'norm@charlotte.edu',
        subject: 'Your CourseLens verification code',
        text: 'Code: 123456',
        html: '<p>Code: 123456</p>',
      });
    });

    it('throws when Resend returns an error', async () => {
      process.env.NODE_ENV = 'production';
      process.env.RESEND_API_KEY = 're_live_123';
      mockSend.mockResolvedValue({ data: null, error: { message: 'Invalid API key' } });

      await expect(
        sendMail({
          to: 'norm@charlotte.edu',
          subject: 'Test',
          text: 'Test',
        }),
      ).rejects.toThrow('Failed to send email: Invalid API key');
    });

    it('throws in production when RESEND_API_KEY is missing', async () => {
      process.env.NODE_ENV = 'production';
      delete process.env.RESEND_API_KEY;

      await expect(
        sendMail({
          to: 'norm@charlotte.edu',
          subject: 'Test',
          text: 'Test',
        }),
      ).rejects.toThrow('RESEND_API_KEY is not configured');
    });

    it('logs to console in test env without calling Resend', async () => {
      process.env.NODE_ENV = 'test';
      process.env.RESEND_API_KEY = 're_live_123';
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      await sendMail({
        to: 'norm@charlotte.edu',
        subject: 'Test',
        text: 'Code: 123456',
      });

      expect(mockSend).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('[mail] to=norm@charlotte.edu subject="Test"\nCode: 123456');
      logSpy.mockRestore();
    });
  });
});
