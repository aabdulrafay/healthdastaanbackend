import {
  isEmail,
  isISO31661Alpha2,
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

type Rule = (value: unknown, args: ValidationArguments) => boolean;

function domainRule(
  name: string,
  errorCode: string,
  message: string,
  rule: Rule,
  options?: ValidationOptions,
) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name,
      target: object.constructor,
      propertyName,
      options: {
        message: options?.message || message,
        ...options,
        context: {
          ...(options?.context || {}),
          errorCode,
        },
      },
      validator: {
        validate: (value: unknown, args: ValidationArguments) => rule(value, args),
      },
    });
  };
}

export function normalizePakistaniPhone(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const phone = value.trim();

  if (/^03\d{2}-\d{7}$/.test(phone) || /^03\d{9}$/.test(phone)) {
    return `+92${phone.replace(/\D/g, '').slice(1)}`;
  }

  return phone;
}

export function normalizeEmail(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export function normalizeEmailOrPakistaniPhone(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.includes('@') ? normalizeEmail(trimmed) : normalizePakistaniPhone(trimmed);
}

export function normalizeLoginIdentifier(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed.includes('@')) return normalizeEmail(trimmed);
  const cnic = normalizeCnic(trimmed);
  if (typeof cnic === 'string' && /^\d{13}$/.test(cnic)) return cnic;
  return normalizePakistaniPhone(trimmed);
}

export function normalizePersonName(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
}

export function normalizePmdcNumber(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export function normalizeRegistrationNumber(value: unknown, object: Record<string, unknown>) {
  if (typeof value !== 'string') return value;
  const authority =
    object.registrationAuthority ||
    object.registration_authority ||
    object.licensingAuthority ||
    'PMDC';
  return String(authority).trim().toUpperCase() === 'PMDC'
    ? value.trim().toUpperCase()
    : value.trim();
}

export function normalizeRegistrationAuthority(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export function normalizeCountryCode(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export function isValidIsoAlpha2(value: unknown): value is string {
  return typeof value === 'string' && isISO31661Alpha2(value);
}

export function normalizeCnic(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (/^\d{13}$/.test(trimmed)) return trimmed;
  if (/^\d{5}-\d{7}-\d$/.test(trimmed)) return trimmed.replace(/-/g, '');
  return value;
}

export function normalizePassportNumber(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

export function isSupportedName(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const chars = Array.from(value);
  if (chars.length < 2 || chars.length > 100) return false;

  let hasLetter = false;
  let previousWasLetter = false;
  for (const char of chars) {
    if (/^[A-Za-z]$/.test(char) || (/^\p{L}$/u.test(char) && /^\p{Script=Arabic}$/u.test(char))) {
      hasLetter = true;
      previousWasLetter = true;
      continue;
    }
    if (/^\p{M}$/u.test(char) && previousWasLetter) continue;
    if (char === ' ' || char === '.' || char === "'" || char === '-') {
      previousWasLetter = false;
      continue;
    }
    return false;
  }
  return hasLetter;
}

export function isValidBirthDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;

  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (date.getTime() > today) return false;

  let age = now.getUTCFullYear() - date.getUTCFullYear();
  if (
    now.getUTCMonth() < date.getUTCMonth() ||
    (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate())
  ) {
    age--;
  }
  return age <= 120;
}

export function IsPakistaniMobileNumber(options?: ValidationOptions) {
  return domainRule(
    'isPakistaniMobileNumber',
    'PHONE_NUMBER_INVALID',
    'Use a Pakistani mobile number in an accepted format.',
    (value) => typeof value === 'string' && /^\+923\d{9}$/.test(value),
    options,
  );
}

export function IsNormalizedEmail(options?: ValidationOptions) {
  return domainRule(
    'isNormalizedEmail',
    'EMAIL_INVALID',
    'Enter a valid email address with no more than 254 characters.',
    (value) =>
      typeof value === 'string' &&
      value.length <= 254 &&
      value === value.trim().toLowerCase() &&
      isEmail(value),
    options,
  );
}

export function IsEmailOrPakistaniPhone(options?: ValidationOptions) {
  return domainRule(
    'isEmailOrPakistaniPhone',
    'CONTACT_IDENTIFIER_INVALID',
    'Enter a valid email address or Pakistani mobile number.',
    (value) =>
      typeof value === 'string' &&
      ((value.length <= 254 && value === value.trim().toLowerCase() && isEmail(value)) ||
        /^\+923\d{9}$/.test(value)),
    options,
  );
}

export function IsEmailPhoneOrCnic(options?: ValidationOptions) {
  return domainRule(
    'isEmailPhoneOrCnic',
    'CONTACT_IDENTIFIER_INVALID',
    'Enter a valid email address, Pakistani mobile number, or 13-digit CNIC.',
    (value) =>
      typeof value === 'string' &&
      ((value.length <= 254 && value === value.trim().toLowerCase() && isEmail(value)) ||
        /^\+923\d{9}$/.test(value) ||
        /^\d{13}$/.test(value)),
    options,
  );
}

export function IsLoginIdentifier(options?: ValidationOptions) {
  return domainRule(
    'isLoginIdentifier',
    'CONTACT_IDENTIFIER_INVALID',
    'Enter a valid email address, Pakistani mobile number, or 13-digit CNIC.',
    (value) =>
      typeof value === 'string' &&
      ((value.length <= 254 && value === value.trim().toLowerCase() && isEmail(value)) ||
        /^\+923\d{9}$/.test(value) ||
        /^\d{13}$/.test(value)),
    options,
  );
}

export function IsEmailForContactChannel(options?: ValidationOptions) {
  return domainRule(
    'isEmailForContactChannel',
    'EMAIL_INVALID',
    'Enter a valid email address with no more than 254 characters.',
    (value, args) =>
      (args.object as { channel?: string }).channel !== 'email' ||
      (typeof value === 'string' &&
        value.length <= 254 &&
        value === value.trim().toLowerCase() &&
        isEmail(value)),
    options,
  );
}

export function IsPhoneForContactChannel(options?: ValidationOptions) {
  return domainRule(
    'isPhoneForContactChannel',
    'PHONE_NUMBER_INVALID',
    'Use a Pakistani mobile number in an accepted format.',
    (value, args) =>
      (args.object as { channel?: string }).channel !== 'phone' ||
      (typeof value === 'string' && /^\+923\d{9}$/.test(value)),
    options,
  );
}

export function IsPersonName(options?: ValidationOptions) {
  return domainRule(
    'isPersonName',
    'NAME_INVALID',
    'Use 2 to 100 English or Urdu letters, spaces, periods, apostrophes, or hyphens.',
    isSupportedName,
    options,
  );
}

export function IsDateOfBirth(options?: ValidationOptions) {
  return domainRule(
    'isDateOfBirth',
    'DATE_OF_BIRTH_INVALID',
    'Date of birth must be a valid date no more than 120 years ago and not in the future.',
    isValidBirthDate,
    options,
  );
}

export function IsPmdcRegistrationNumber(options?: ValidationOptions) {
  return domainRule(
    'isPmdcRegistrationNumber',
    'PMDC_NUMBER_INVALID',
    'Use the PMDC format: one to seven digits, a hyphen, and one or two letters.',
    (value) => typeof value === 'string' && /^\d{1,7}-[A-Z]{1,2}$/.test(value),
    options,
  );
}

export function IsQualificationYearAfterDob(options?: ValidationOptions) {
  return domainRule(
    'isQualificationYearAfterDob',
    'QUALIFICATION_YEAR_INVALID',
    'Qualification year must be current or earlier and at least 16 years after date of birth.',
    (value, args) => {
      const year = typeof value === 'number' ? value : Number(value);
      const person = args.object as { dateOfBirth?: unknown; dob?: unknown };
      return isValidQualificationYear(year, person.dateOfBirth ?? person.dob);
    },
    options,
  );
}

export function isValidQualificationYear(year: number, dateOfBirth: unknown): boolean {
  if (!Number.isInteger(year) || year > new Date().getUTCFullYear()) return false;
  const date = dateOfBirth instanceof Date
    ? dateOfBirth
    : typeof dateOfBirth === 'string' && isValidDateString(dateOfBirth)
      ? new Date(`${dateOfBirth}T00:00:00.000Z`)
      : null;
  return date !== null && year >= date.getUTCFullYear() + 16;
}

function isValidDateString(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(parsed.getTime());
}

export function IsPmdcNumberForAuthority(options?: ValidationOptions) {
  return domainRule(
    'isPmdcNumberForAuthority',
    'PMDC_NUMBER_INVALID',
    'Use the PMDC format: one to seven digits, a hyphen, and one or two letters.',
    (value, args) => {
      const object = args.object as Record<string, unknown>;
      const authority =
        object.registrationAuthority ||
        object.registration_authority ||
        object.licensingAuthority ||
        'PMDC';
      return String(authority).trim().toUpperCase() !== 'PMDC' ||
        (typeof value === 'string' && /^\d{1,7}-[A-Z]{1,2}$/.test(value));
    },
    options,
  );
}

export function IsIsoCountryCode(options?: ValidationOptions) {
  return domainRule(
    'isIsoCountryCode',
    'COUNTRY_CODE_INVALID',
    'Use a valid ISO 3166 alpha-2 country code.',
    (value) =>
      typeof value === 'string' &&
      value === value.toUpperCase() &&
      isISO31661Alpha2(value),
    options,
  );
}

export function IsCnicNumber(options?: ValidationOptions) {
  return domainRule(
    'isCnicNumber',
    'CNIC_INVALID',
    'Enter exactly 13 CNIC digits, optionally displayed as 12345-1234567-1.',
    (value) => typeof value === 'string' && /^\d{13}$/.test(value),
    options,
  );
}

export function IsPassportNumber(options?: ValidationOptions) {
  return domainRule(
    'isPassportNumber',
    'PASSPORT_NUMBER_INVALID',
    'Enter 6 to 9 letters or digits for the passport or foreign national ID.',
    (value) => typeof value === 'string' && /^[A-Z0-9]{6,9}$/.test(value),
    options,
  );
}

function identifierTypeFromObject(object: Record<string, unknown>): string {
  const explicitType = object.nationalIdType;
  if (typeof explicitType === 'string') return explicitType;
  const nationality = object.nationality_code || object.nationalityCode;
  return typeof nationality === 'string' && nationality.toUpperCase() !== 'PK'
    ? 'foreign_national_id'
    : 'cnic';
}

export function normalizeRegistrationIdentifier(value: unknown, object: Record<string, unknown>) {
  return identifierTypeFromObject(object) === 'cnic'
    ? normalizeCnic(value)
    : normalizePassportNumber(value);
}

export function IsCnicForRegistration(options?: ValidationOptions) {
  return domainRule(
    'isCnicForRegistration',
    'CNIC_INVALID',
    'Enter exactly 13 CNIC digits, optionally displayed as 12345-1234567-1.',
    (value, args) =>
      identifierTypeFromObject(args.object as Record<string, unknown>) !== 'cnic' ||
      typeof value !== 'string' ||
      value.length === 0 ||
      /^\d{13}$/.test(value),
    options,
  );
}

export function IsPassportForRegistration(options?: ValidationOptions) {
  return domainRule(
    'isPassportForRegistration',
    'PASSPORT_NUMBER_INVALID',
    'Enter 6 to 9 letters or digits for the passport or foreign national ID.',
    (value, args) =>
      identifierTypeFromObject(args.object as Record<string, unknown>) === 'cnic' ||
      typeof value !== 'string' ||
      value.length === 0 ||
      /^[A-Z0-9]{6,9}$/.test(value),
    options,
  );
}

export function IsIssuingCountryForRegistration(options?: ValidationOptions) {
  return domainRule(
    'isIssuingCountryForRegistration',
    'COUNTRY_CODE_INVALID',
    'A valid ISO 3166 alpha-2 issuing country is required for passport or foreign national ID.',
    (value, args) => {
      const object = args.object as Record<string, unknown>;
      const identifier = object.nationalId || object.cnic;
      if (!identifier || identifierTypeFromObject(object) === 'cnic') return true;
      return typeof value === 'string' && value === value.toUpperCase() && isISO31661Alpha2(value);
    },
    options,
  );
}

export function IsIssuingCountryForIdentifier(options?: ValidationOptions) {
  return domainRule(
    'isIssuingCountryForIdentifier',
    'COUNTRY_CODE_INVALID',
    'A valid ISO 3166 alpha-2 issuing country is required for passport identifiers.',
    (value, args) => {
      const object = args.object as { idType?: string };
      return !['passport', 'foreign_national_id'].includes(object.idType || '') ||
        (typeof value === 'string' && value === value.toUpperCase() && isISO31661Alpha2(value));
    },
    options,
  );
}

export function normalizeIdentifierValue(value: unknown, object: Record<string, unknown>) {
  const type = object.idType;
  if (type === 'cnic' || type === 'cnic_hash') return normalizeCnic(value);
  if (type === 'passport' || type === 'foreign_national_id') return normalizePassportNumber(value);
  return typeof value === 'string' ? value.trim() : value;
}

export function IsCnicForIdentifierType(options?: ValidationOptions) {
  return domainRule(
    'isCnicForIdentifierType',
    'CNIC_INVALID',
    'Enter exactly 13 CNIC digits, optionally displayed as 12345-1234567-1.',
    (value, args) => {
      const type = (args.object as { idType?: string }).idType;
      return !['cnic', 'cnic_hash'].includes(type || '') ||
        (typeof value === 'string' && /^\d{13}$/.test(value));
    },
    options,
  );
}

export function IsPassportForIdentifierType(options?: ValidationOptions) {
  return domainRule(
    'isPassportForIdentifierType',
    'PASSPORT_NUMBER_INVALID',
    'Enter 6 to 9 letters or digits for the passport or foreign national ID.',
    (value, args) => {
      const type = (args.object as { idType?: string }).idType;
      return !['passport', 'foreign_national_id'].includes(type || '') ||
        (typeof value === 'string' && /^[A-Z0-9]{6,9}$/.test(value));
    },
    options,
  );
}

export function IsWholePkrFee(options?: ValidationOptions) {
  return domainRule(
    'isWholePkrFee',
    'FEE_INVALID',
    'Fee must be a whole PKR amount from 0 to 50,000.',
    (value) =>
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 50_000,
    options,
  );
}

export function IsPkrCurrency(options?: ValidationOptions) {
  return domainRule(
    'isPkrCurrency',
    'FEE_CURRENCY_INVALID',
    'Consultation fees must be denominated in PKR.',
    (value) => typeof value === 'string' && value === 'PKR',
    options,
  );
}

export function getPkrFeePairErrors(
  dayFee: unknown,
  nightFee: unknown,
  currency: unknown,
): Array<{ field: string; errorCode: string; message: string }> {
  const errors: Array<{ field: string; errorCode: string; message: string }> = [];
  for (const [field, value] of [
    ['feeAmount', dayFee],
    ['feeNightAmount', nightFee],
  ] as const) {
    if (
      value !== undefined &&
      value !== null &&
      (typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 50_000)
    ) {
      errors.push({
        field,
        errorCode: 'FEE_INVALID',
        message: 'Fee must be a whole PKR amount from 0 to 50,000.',
      });
    }
  }
  if (currency !== undefined && currency !== null && currency !== 'PKR') {
    errors.push({
      field: 'feeCurrency',
      errorCode: 'FEE_CURRENCY_INVALID',
      message: 'Consultation fees must be denominated in PKR.',
    });
  }
  return errors;
}
