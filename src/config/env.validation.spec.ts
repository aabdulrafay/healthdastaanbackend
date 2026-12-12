import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseValidEnv: Record<string, unknown> = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/healthdastaan_test',
    JWT_ACCESS_SECRET: 'dev_jwt_access_secret_change_in_production_min_32_chars',
    JWT_REFRESH_SECRET: 'dev_jwt_refresh_secret_change_in_production_min_32_chars',
    CNIC_HMAC_SECRET: 'dev_cnic_hmac_secret_key_minimum_32_characters_long',
    CNIC_ENCRYPTION_KEY: 'dev_cnic_encryption_key_32bytes!',
    AI_SERVICE_URL: 'http://localhost:8000',
  };

  it('rejects wildcard CORS and fails production validation when a required key is missing', () => {
    expect(() => validateEnv({ ...baseValidEnv, CORS_ALLOWED_ORIGINS: '*' })).toThrow(/CORS_ALLOWED_ORIGINS/);
    for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'CNIC_HMAC_SECRET', 'CNIC_ENCRYPTION_KEY']) {
      expect(() => validateEnv({ ...baseValidEnv, NODE_ENV: 'production', DATABASE_URL_APP: 'synthetic', [key]: undefined }))
        .toThrow(new RegExp(key));
    }
  });

  it('defaults test payments to mock and rejects unsupported providers and invalid settings', () => {
    expect(validateEnv(baseValidEnv)).toMatchObject({ PAYMENT_PROVIDER: 'mock', PAYMENT_HOLD_MINUTES: 10 });
    expect(() => validateEnv({ ...baseValidEnv, PAYMENT_PROVIDER: 'live' })).toThrow(/PAYMENT_PROVIDER/);
    expect(() => validateEnv({ ...baseValidEnv, PAYMENT_HOLD_MINUTES: '0' })).toThrow(/PAYMENT_HOLD_MINUTES/);
    expect(() => validateEnv({ ...baseValidEnv, PAYMENT_WEBHOOK_SECRET: 'short' })).toThrow(/PAYMENT_WEBHOOK_SECRET/);
  });

  it('defaults OTP_CONSOLE_ENABLED to "false" and allows empty OTP_CONSOLE_UNTIL', () => {
    const parsed = validateEnv({ ...baseValidEnv, OTP_CONSOLE_UNTIL: '' });

    expect(parsed.RECORD_EDIT_WINDOW_HOURS).toBe(24);
    expect(parsed.OTP_CONSOLE_ENABLED).toBe('false');
    expect(parsed.OTP_CONSOLE_UNTIL).toBeUndefined();
    expect(parsed.SMS_PROVIDER_URL).toBeUndefined();
    expect(parsed.SMS_PROVIDER_API_KEY).toBeUndefined();
  });

  it('accepts a non-negative whole record edit window and rejects fractional or negative values', () => {
    expect(validateEnv({ ...baseValidEnv, RECORD_EDIT_WINDOW_HOURS: '12' }).RECORD_EDIT_WINDOW_HOURS)
      .toBe(12);
    expect(() =>
      validateEnv({ ...baseValidEnv, RECORD_EDIT_WINDOW_HOURS: '-1' }),
    ).toThrow(/RECORD_EDIT_WINDOW_HOURS/);
    expect(() =>
      validateEnv({ ...baseValidEnv, RECORD_EDIT_WINDOW_HOURS: '1.5' }),
    ).toThrow(/RECORD_EDIT_WINDOW_HOURS/);
  });

  it('accepts OTP_CONSOLE_ENABLED="true", valid ISO date OTP_CONSOLE_UNTIL, and optional SMS settings', () => {
    const parsed = validateEnv({
      ...baseValidEnv,
      OTP_CONSOLE_ENABLED: 'true',
      OTP_CONSOLE_UNTIL: '2026-12-31',
      SMS_PROVIDER_URL: 'https://sms.example.com/send',
      SMS_PROVIDER_API_KEY: 'sms_test_key',
    });

    expect(parsed.OTP_CONSOLE_ENABLED).toBe('true');
    expect(parsed.OTP_CONSOLE_UNTIL).toBe('2026-12-31');
    expect(parsed.SMS_PROVIDER_URL).toBe('https://sms.example.com/send');
    expect(parsed.SMS_PROVIDER_API_KEY).toBe('sms_test_key');
  });

  it('rejects invalid OTP_CONSOLE_ENABLED and invalid calendar dates in OTP_CONSOLE_UNTIL', () => {
    expect(() =>
      validateEnv({ ...baseValidEnv, OTP_CONSOLE_ENABLED: 'yes' }),
    ).toThrow(/OTP_CONSOLE_ENABLED/);

    expect(() =>
      validateEnv({ ...baseValidEnv, OTP_CONSOLE_UNTIL: '2026-02-30' }),
    ).toThrow(/OTP_CONSOLE_UNTIL/);

    expect(() =>
      validateEnv({ ...baseValidEnv, OTP_CONSOLE_UNTIL: 'not-a-date' }),
    ).toThrow(/OTP_CONSOLE_UNTIL/);
  });
});
