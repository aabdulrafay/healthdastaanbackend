import { ConfigService } from '@nestjs/config';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is either a real calendar YYYY-MM-DD date
 * or a valid ISO-8601 timestamp containing a date component.
 */
export function isValidIsoDateInput(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;

  if (ISO_DATE_ONLY_REGEX.test(trimmed)) {
    const [yearStr, monthStr, dayStr] = trimmed.split('-');
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    );
  }

  if (/^\d{4}-\d{2}-\d{2}T.+/.test(trimmed)) {
    return !Number.isNaN(Date.parse(trimmed));
  }

  return false;
}

/**
 * Reads an optional string value from ConfigService using primary and fallback keys.
 */
export function getConfigString(
  configService: ConfigService | undefined,
  ...keys: string[]
): string | undefined {
  if (!configService) return undefined;
  for (const key of keys) {
    const value = configService.get<string | boolean | undefined>(key);
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return undefined;
}

/**
 * Reads the configured OTP_CONSOLE_UNTIL date string from ConfigService.
 */
export function getOtpConsoleUntil(configService: ConfigService | undefined): string | undefined {
  return getConfigString(configService, 'app.otpConsole.until', 'OTP_CONSOLE_UNTIL');
}

/**
 * Returns true only when OTP_CONSOLE_ENABLED is "true" AND
 * (OTP_CONSOLE_UNTIL is empty OR `now` is on or before that date).
 * Fails closed on invalid or expired dates.
 */
export function isConsoleOtpActive(
  configService: ConfigService | undefined,
  now: Date = new Date(),
): boolean {
  if (!configService) return false;

  const appEnabled = configService.get<boolean | string | undefined>('app.otpConsole.enabled');
  const rawEnabled = configService.get<string | boolean | undefined>('OTP_CONSOLE_ENABLED');
  const enabledValue = appEnabled !== undefined ? appEnabled : rawEnabled;
  const isEnabled = enabledValue === true || enabledValue === 'true';

  if (!isEnabled) {
    return false;
  }

  const until = getOtpConsoleUntil(configService);
  if (!until) {
    return true;
  }

  if (!isValidIsoDateInput(until)) {
    return false;
  }

  if (ISO_DATE_ONLY_REGEX.test(until)) {
    const todayUtc = now.toISOString().slice(0, 10);
    return todayUtc <= until;
  }

  return now.getTime() <= Date.parse(until);
}
