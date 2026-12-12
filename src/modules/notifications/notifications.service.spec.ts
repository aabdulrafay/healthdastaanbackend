import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsRepository } from './notifications.repository';
import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const originalFetch = global.fetch;
  const claimDailyOtpSms = jest.fn();

  const buildService = async (envMap: Record<string, unknown>): Promise<NotificationsService> => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: NotificationsRepository, useValue: { claimDailyOtpSms } },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string, defaultValue?: unknown) =>
              key in envMap ? envMap[key] : defaultValue,
            ),
          },
        },
      ],
    }).compile();

    return module.get<NotificationsService>(NotificationsService);
  };

  beforeEach(() => claimDailyOtpSms.mockReset().mockResolvedValue(true));

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('prints the OTP code and startup warning when console mode is ON without end date', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const service = await buildService({
      OTP_CONSOLE_ENABLED: 'true',
    });
    logSpy.mockClear();
    warnSpy.mockClear();

    service.onModuleInit();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledWith(
      'OTP console mode is ON (until no end date). OTP codes are printed to the server log. Turn OFF before real users.',
    );

    const res = await service.sendSmsOtp('+923001234567', '482913', 'verify_account');

    expect(res).toEqual({ success: true, simulated: true });
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(
      '[DEV SMS OTP] purpose=verify_account to=+923****67 code=482913 expiresIn=10m',
    );
  });

  it('prints "(code redacted)" and logs no startup warning when console mode is OFF', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const service = await buildService({
      OTP_CONSOLE_ENABLED: 'false',
    });
    logSpy.mockClear();
    warnSpy.mockClear();

    service.onModuleInit();
    expect(warnSpy).not.toHaveBeenCalled();

    const res = await service.sendSmsOtp('+923001234567', '482913', 'verify_account');

    expect(res).toEqual({ success: true, simulated: true });
    expect(logSpy).toHaveBeenCalledTimes(1);
    const loggedMessage = logSpy.mock.calls[0][0] as string;
    expect(loggedMessage).toContain('(code redacted)');
    expect(loggedMessage).not.toContain('482913');
  });

  it('treats OTP_CONSOLE_UNTIL in the past as OFF even when OTP_CONSOLE_ENABLED=true', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    const service = await buildService({
      OTP_CONSOLE_ENABLED: 'true',
      OTP_CONSOLE_UNTIL: yesterday,
    });
    logSpy.mockClear();
    warnSpy.mockClear();

    service.onModuleInit();
    expect(warnSpy).not.toHaveBeenCalled();

    const res = await service.sendSmsOtp('+923001234567', '918273', 'reset_password');

    expect(res).toEqual({ success: true, simulated: true });
    expect(logSpy).toHaveBeenCalledTimes(1);
    const loggedMessage = logSpy.mock.calls[0][0] as string;
    expect(loggedMessage).toContain('(code redacted)');
    expect(loggedMessage).not.toContain('918273');
  });

  it('remains ON when OTP_CONSOLE_UNTIL is today and includes the date in startup warning', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const today = new Date().toISOString().slice(0, 10);
    const service = await buildService({
      OTP_CONSOLE_ENABLED: 'true',
      OTP_CONSOLE_UNTIL: today,
    });
    logSpy.mockClear();
    warnSpy.mockClear();

    service.onModuleInit();
    expect(warnSpy).toHaveBeenCalledWith(
      `OTP console mode is ON (until ${today}). OTP codes are printed to the server log. Turn OFF before real users.`,
    );

    await service.sendSmsOtp('+923001234567', '554433', 'reset_password');
    expect(logSpy).toHaveBeenCalledWith(
      '[DEV SMS OTP] purpose=reset_password to=+923****67 code=554433 expiresIn=10m',
    );
  });

  it('keeps webhook dispatch unchanged when SMS_PROVIDER_URL is set even if console mode is ON', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const mockFetch = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = mockFetch;

    const service = await buildService({
      SMS_PROVIDER_URL: 'https://sms-gateway.example.com/otp',
      SMS_PROVIDER_API_KEY: 'sms_secret_token',
      CNIC_HMAC_SECRET: 'synthetic-otp-quota-key',
      OTP_CONSOLE_ENABLED: 'true',
    });
    logSpy.mockClear();

    const res = await service.sendSmsOtp('+923001234567', '776655', 'verify_account');

    expect(res).toEqual({ success: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://sms-gateway.example.com/otp',
      expect.objectContaining({
        method: 'POST',
        redirect: 'error',
        signal: expect.any(AbortSignal),
        headers: expect.objectContaining({
          Authorization: 'Bearer sms_secret_token',
        }),
      }),
    );
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('blocks SMS dispatch after the daily claim limit and shares a quota across local and E.164 numbers', async () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true });
    global.fetch = fetchMock;
    claimDailyOtpSms.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const service = await buildService({
      SMS_PROVIDER_URL: 'https://sms-gateway.example.test/otp',
      CNIC_HMAC_SECRET: 'synthetic-otp-quota-key',
    });
    await expect(service.sendSmsOtp('03001234567', '123456', 'verify_account')).resolves.toEqual({ success: true });
    await expect(service.sendSmsOtp('+923001234567', '654321', 'reset_password')).resolves.toEqual({ success: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(claimDailyOtpSms.mock.calls[0][0]).toBe(claimDailyOtpSms.mock.calls[1][0]);
    expect(claimDailyOtpSms.mock.calls[0]).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/), expect.any(Date), 10]);
  });
});
