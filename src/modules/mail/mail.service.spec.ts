import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

describe('MailService', () => {
  let service: MailService;
  let configService: ConfigService;
  const originalFetch = global.fetch;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MailService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: any) => {
              if (key === 'app.email.apiKey' || key === 'EMAIL_API_KEY') {
                return 're_test_mock_api_key_12345';
              }
              if (key === 'app.email.from' || key === 'EMAIL_FROM') {
                return 'HealthDastaan <noreply@healthdastaan.com>';
              }
              if (key === 'app.email.frontendUrl' || key === 'FRONTEND_URL') {
                return 'https://healthdastaan.com';
              }
              return defaultValue;
            }),
          },
        },
      ],
    }).compile();

    service = module.get<MailService>(MailService);
    configService = module.get<ConfigService>(ConfigService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Simulation & Console OTP Mode (No API Key)', () => {
    it('should print OTP code with masked email when EMAIL_API_KEY is empty and console mode is ON', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const mockConfigConsoleOn = {
        get: jest.fn((key: string) => {
          if (key === 'OTP_CONSOLE_ENABLED') return 'true';
          return undefined;
        }),
      };
      const consoleService = new MailService(mockConfigConsoleOn as any);

      const result = await consoleService.sendOtpEmail(
        'ali.khan@example.com',
        'Ali Khan',
        '847291',
        'verify_account',
      );

      expect(result.success).toBe(true);
      expect(result.simulated).toBe(true);
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith(
        '[DEV EMAIL OTP] purpose=verify_account to=a***@example.com code=847291 expiresIn=10m',
      );
    });

    it('should simulate email dispatch WITHOUT logging the OTP code when console mode is OFF', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const mockConfigNoKey = {
        get: jest.fn((key: string) => {
          if (key === 'OTP_CONSOLE_ENABLED') return 'false';
          return undefined;
        }),
      };
      const unconfiguredService = new MailService(mockConfigNoKey as any);

      const result = await unconfiguredService.sendOtpEmail(
        'test@example.com',
        'Ali Khan',
        '847291',
        'verify_account',
      );

      expect(result.success).toBe(true);
      expect(result.simulated).toBe(true);
      expect(logSpy).toHaveBeenCalledTimes(1);
      const loggedLine = logSpy.mock.calls[0][0] as string;
      expect(loggedLine).not.toContain('847291');
      expect(loggedLine).toContain('t***@example.com');
    });

    it('should NOT log the OTP code when OTP_CONSOLE_UNTIL is in the past even if OTP_CONSOLE_ENABLED=true', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      const mockConfigExpired = {
        get: jest.fn((key: string) => {
          if (key === 'OTP_CONSOLE_ENABLED') return 'true';
          if (key === 'OTP_CONSOLE_UNTIL') return yesterday;
          return undefined;
        }),
      };
      const expiredService = new MailService(mockConfigExpired as any);

      const result = await expiredService.sendOtpEmail(
        'doctor@healthdastaan.com',
        'Dr. Sara',
        '654321',
        'reset_password',
      );

      expect(result.success).toBe(true);
      expect(result.simulated).toBe(true);
      expect(logSpy).toHaveBeenCalledTimes(1);
      const loggedLine = logSpy.mock.calls[0][0] as string;
      expect(loggedLine).not.toContain('654321');
    });

    it('should send through Resend without logging the OTP code when EMAIL_API_KEY is set', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'resend_otp_no_log_1' }),
      });
      global.fetch = mockFetch;

      const mockConfigWithKey = {
        get: jest.fn((key: string) => {
          if (key === 'app.email.apiKey' || key === 'EMAIL_API_KEY') return 're_live_key';
          if (key === 'OTP_CONSOLE_ENABLED') return 'true';
          return undefined;
        }),
      };
      const resendService = new MailService(mockConfigWithKey as any);

      const result = await resendService.sendOtpEmail(
        'patient@example.com',
        'Zoya',
        '445566',
        'verify_account',
      );

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('resend_otp_no_log_1');
      expect(mockFetch).toHaveBeenCalledTimes(1);
      for (const call of logSpy.mock.calls) {
        expect(String(call[0])).not.toContain('445566');
      }
    });
  });

  describe('Validation & Edge Cases', () => {
    it('should safely reject dispatch when no valid recipient is provided', async () => {
      const result = await service.sendEmail({
        to: 'invalid-email-string',
        subject: 'Test',
        html: '<p>Test</p>',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No valid recipient');
    });

    it('should filter multiple recipients and trim spaces', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'email_id_123' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendEmail({
        to: ['  patient@example.com ', 'doctor@example.com'],
        subject: 'Test Subject',
        html: '<p>Test Body</p>',
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('email_id_123');
      expect(mockFetch).toHaveBeenCalledTimes(1);

      const calledBody = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledBody.to).toEqual(['patient@example.com', 'doctor@example.com']);
    });
  });

  describe('sendOtpEmail', () => {
    it('should format and dispatch account verification OTP email with 6 digits', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'otp_msg_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendOtpEmail(
        'patient@healthdastaan.com',
        'Fatima',
        '938472',
        'verify_account',
        10,
      );

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('otp_msg_001');

      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('938472');
      expect(calledPayload.subject).toContain('verification code');
      expect(calledPayload.html).toContain('938472');
      expect(calledPayload.html).toContain('Fatima');
      expect(calledPayload.html).toContain('Valid for <strong>10 minutes</strong>');
    });

    it('should format and dispatch password reset OTP email', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'pwd_reset_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendOtpEmail(
        'user@healthdastaan.com',
        'Ahmed',
        '112233',
        'reset_password',
        15,
      );

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('password reset code');
      expect(calledPayload.html).toContain('Password Reset Verification');
      expect(calledPayload.html).toContain('112233');
    });
  });

  describe('sendWelcomeEmail', () => {
    it('should dispatch welcome email with login CTA', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'welcome_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendWelcomeEmail('welcome@example.com', 'Dr. Sarah', 'practitioner');

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Welcome to HealthDastaan');
      expect(calledPayload.html).toContain('Go to Your Dashboard');
      expect(calledPayload.html).toContain('Dr. Sarah');
    });
  });

  describe('sendConsentNotification', () => {
    it('should dispatch consent granted notification', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'consent_granted_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendConsentNotification('patient@example.com', 'Ayesha', {
        event: 'granted',
        granteeName: 'Dr. Zafar Hospital',
        granteeType: 'organization',
        dataTypes: ['encounters', 'observations'],
        periodEnd: '2026-12-31',
      });

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Clinical Data Access Granted');
      expect(calledPayload.html).toContain('Dr. Zafar Hospital');
      expect(calledPayload.html).toContain('encounters, observations');
    });

    it('should dispatch consent revoked notification', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'consent_withdrawn_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendConsentNotification('patient@example.com', 'Ayesha', {
        event: 'withdrawn',
        granteeName: 'Dr. Tariq',
        granteeType: 'practitioner',
        withdrawnReason: 'Treatment cycle completed',
      });

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Clinical Data Access Revoked');
      expect(calledPayload.html).toContain('Treatment cycle completed');
    });
  });

  describe('sendOrganizationStatusEmail & sendSecurityAlertEmail', () => {
    it('should dispatch facility approved email', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'org_status_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendOrganizationStatusEmail(
        'admin@shifa.com',
        'Director',
        'Shifa International Clinic',
        'verified',
      );

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Approved & Verified');
      expect(calledPayload.html).toContain('Shifa International Clinic');
    });

    it('should dispatch security alert email for account suspension', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'security_alert_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendSecurityAlertEmail(
        'user@example.com',
        'Hamza',
        'Account Suspended',
        'Your account was suspended due to multiple failed credential attempts.',
      );

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Security Notice');
      expect(calledPayload.html).toContain('Account Suspended');
    });

    it('should dispatch password changed confirmation email', async () => {
      const mockFetch = jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ id: 'password_changed_001' }),
      });
      global.fetch = mockFetch;

      const result = await service.sendPasswordChangedEmail(
        'user@example.com',
        'Hamza',
      );

      expect(result.success).toBe(true);
      const calledPayload = JSON.parse(mockFetch.mock.calls[0][1].body);
      expect(calledPayload.subject).toContain('Password Was Changed');
      expect(calledPayload.html).toContain('Password Successfully Changed');
      expect(calledPayload.html).toContain('HealthDastaan');
      expect(calledPayload.html).not.toContain('🏥');
    });
  });

  describe('Resilience & Fail-Safe Execution', () => {
    it('should retry on HTTP 500 error and succeed if second attempt succeeds', async () => {
      const mockFetch = jest
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: async () => 'Internal Server Error at Resend',
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({ id: 'resend_retry_success' }),
        });
      global.fetch = mockFetch;

      const result = await service.sendEmail({
        to: 'retry@example.com',
        subject: 'Retry Test',
        html: '<p>Testing retry</p>',
      });

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('resend_retry_success');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('should fail gracefully without throwing if network throws an error', async () => {
      const mockFetch = jest.fn().mockRejectedValue(new Error('Network connection timeout for synthetic@example.test'));
      global.fetch = mockFetch;

      const result = await service.sendEmail({
        to: 'fail@example.com',
        subject: 'Failure Test',
        html: '<p>Testing network failure</p>',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });
  });
});
