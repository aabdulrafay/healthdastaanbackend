import { plainToInstance, Transform } from 'class-transformer';
import { validate } from 'class-validator';
import {
  IsCnicNumber,
  IsDateOfBirth,
  IsQualificationYearAfterDob,
  IsEmailOrPakistaniPhone,
  IsEmailPhoneOrCnic,
  IsIsoCountryCode,
  IsLoginIdentifier,
  IsNormalizedEmail,
  IsPakistaniMobileNumber,
  IsPassportNumber,
  IsPersonName,
  IsPmdcRegistrationNumber,
  IsWholePkrFee,
  normalizeCnic,
  normalizeEmail,
  normalizeEmailOrPakistaniPhone,
  normalizeLoginIdentifier,
  normalizePakistaniPhone,
  normalizePassportNumber,
  normalizePersonName,
  normalizePmdcNumber,
  getPkrFeePairErrors,
} from './domain-validators';
import { createValidationException } from './validation-error.util';

class ValidationSample {
  @Transform(({ value }) => normalizePakistaniPhone(value))
  @IsPakistaniMobileNumber()
  phone: string;

  @Transform(({ value }) => normalizeEmail(value))
  @IsNormalizedEmail()
  email: string;

  @Transform(({ value }) => normalizePersonName(value))
  @IsPersonName()
  name: string;

  @Transform(({ value }) => normalizeCnic(value))
  @IsCnicNumber()
  cnic: string;

  @Transform(({ value }) => normalizePassportNumber(value))
  @IsPassportNumber()
  passport: string;

  @Transform(({ value }) => normalizePmdcNumber(value))
  @IsPmdcRegistrationNumber()
  registrationNumber: string;

  @IsDateOfBirth()
  dateOfBirth: string;

  @IsIsoCountryCode()
  issuingCountry: string;

  @IsWholePkrFee()
  fee: number;
}

function validSample(overrides: Partial<ValidationSample> = {}) {
  return plainToInstance(ValidationSample, {
    phone: '0300-1234567',
    email: '  Patient@Example.COM ',
    name: ' عائشہ خان ',
    cnic: '42101-1234567-1',
    passport: 'ab123456',
    registrationNumber: ' 12345-p ',
    dateOfBirth: '2000-01-01',
    issuingCountry: 'PK',
    fee: 50000,
    ...overrides,
  });
}

describe('shared domain validators', () => {
  it('rejects future qualification years and awards before age 16', async () => {
    class QualificationYearSample {
      dateOfBirth: string;

      @IsQualificationYearAfterDob()
      qualificationYear: number;
    }

    for (const [dateOfBirth, qualificationYear, expectedErrors] of [
      ['2000-12-01', 2016, 0],
      ['2000-12-01', 2015, 1],
      ['2000-12-01', new Date().getUTCFullYear() + 1, 1],
      [undefined, 2020, 1],
    ] as Array<[string | undefined, number, number]>) {
      const sample = plainToInstance(QualificationYearSample, {
        dateOfBirth,
        qualificationYear,
      });
      expect((await validate(sample)).length).toBe(expectedErrors);
    }
  });

  it('normalizes and validates only supported email, Pakistani mobile, and CNIC login identifiers', async () => {
    class IdentifierSample {
      @Transform(({ value }) => normalizeLoginIdentifier(value))
      @IsLoginIdentifier()
      login: string;

      @Transform(({ value }) => normalizeEmailOrPakistaniPhone(value))
      @IsEmailOrPakistaniPhone()
      contact: string;

      @Transform(({ value }) => normalizeLoginIdentifier(value))
      @IsEmailPhoneOrCnic()
      resend: string;
    }

    for (const [input, expected, expectedErrorCount] of [
      ['0300-1234567', '+923001234567', 0],
      ['03001234567', '+923001234567', 0],
      ['+923001234567', '+923001234567', 0],
      ['  Patient@Example.COM ', 'patient@example.com', 0],
      ['42101-1234567-1', '4210112345671', 1],
    ]) {
      const sample = plainToInstance(IdentifierSample, {
        login: input,
        contact: input,
        resend: input,
      });
      expect(sample.login).toBe(expected);
      expect((await validate(sample)).length).toBe(expectedErrorCount);
    }

    const invalid = plainToInstance(IdentifierSample, {
      login: '+14155550100',
      contact: '+14155550100',
      resend: '+14155550100',
    });
    const errors = await validate(invalid);
    expect(errors.map((error) => error.property)).toEqual(['login', 'contact', 'resend']);
  });

  it('normalizes accepted Pakistani phone forms to E.164 and rejects unsupported phone forms', async () => {
    for (const phone of ['0300-1234567', '03001234567', '+923001234567']) {
      const sample = validSample({ phone });
      expect(sample.phone).toBe('+923001234567');
      expect((await validate(sample)).some((error) => error.property === 'phone')).toBe(false);
    }

    const errors = await validate(validSample({ phone: '+92518463000' }));
    expect(errors.some((error) => error.property === 'phone')).toBe(true);
  });

  it('normalizes email and enforces the 254-character limit', async () => {
    const sample = validSample();
    expect(sample.email).toBe('patient@example.com');
    expect((await validate(sample)).some((error) => error.property === 'email')).toBe(false);

    const errors = await validate(
      validSample({ email: `${'a'.repeat(243)}@example.com` }),
    );
    expect(errors.some((error) => error.property === 'email')).toBe(true);
  });

  it('accepts English and Urdu names while rejecting digits and unsupported punctuation', async () => {
    for (const name of ['Fatima Khan', 'عائشہ خان', "O'Neil"]) {
      expect((await validate(validSample({ name }))).some((error) => error.property === 'name')).toBe(
        false,
      );
    }
    for (const name of ['Ali2', 'عائشہ٢ خان', 'A', 'Mary_Jane']) {
      expect((await validate(validSample({ name }))).some((error) => error.property === 'name')).toBe(
        true,
      );
    }
  });

  it('normalizes CNIC and passport numbers and enforces their distinct formats', async () => {
    const sample = validSample();
    expect(sample.cnic).toBe('4210112345671');
    expect(sample.passport).toBe('AB123456');
    expect((await validate(sample)).length).toBe(0);

    const invalidCnic = await validate(validSample({ cnic: '12345-123456-1' }));
    expect(invalidCnic.some((error) => error.property === 'cnic')).toBe(true);
    const invalidPassport = await validate(validSample({ passport: 'ABC-12' }));
    expect(invalidPassport.some((error) => error.property === 'passport')).toBe(true);
  });

  it('accepts PMDC format case-insensitively and rejects out-of-range digits', async () => {
    const sample = validSample();
    expect(sample.registrationNumber).toBe('12345-P');
    expect((await validate(sample)).length).toBe(0);

    const errors = await validate(validSample({ registrationNumber: '12345678-P' }));
    expect(errors.some((error) => error.property === 'registrationNumber')).toBe(true);
  });

  it('rejects future, malformed, and older-than-120-year birth dates', async () => {
    const today = new Date();
    const tooOld = new Date(
      Date.UTC(today.getUTCFullYear() - 121, today.getUTCMonth(), today.getUTCDate()),
    )
      .toISOString()
      .slice(0, 10);
    for (const dateOfBirth of ['2099-01-01', '2001-02-29', tooOld]) {
      const errors = await validate(validSample({ dateOfBirth }));
      expect(errors.some((error) => error.property === 'dateOfBirth')).toBe(true);
    }
  });

  it('rejects non-ISO countries and non-whole or out-of-range PKR fees', async () => {
    expect((await validate(validSample({ issuingCountry: 'PK' }))).length).toBe(0);
    for (const value of ['ZZ', 'pk']) {
      expect(
        (await validate(validSample({ issuingCountry: value }))).some(
          (error) => error.property === 'issuingCountry',
        ),
      ).toBe(true);
    }
    for (const fee of [-1, 50001, 12.5]) {
      expect(
        (await validate(validSample({ fee }))).some((error) => error.property === 'fee'),
      ).toBe(true);
    }
  });

  it('validates day/night fee values and currency as one pair', () => {
    expect(getPkrFeePairErrors(0, 50000, 'PKR')).toEqual([]);
    expect(getPkrFeePairErrors(10.5, 50001, 'USD')).toEqual([
      expect.objectContaining({ field: 'feeAmount', errorCode: 'FEE_INVALID' }),
      expect.objectContaining({ field: 'feeNightAmount', errorCode: 'FEE_INVALID' }),
      expect.objectContaining({ field: 'feeCurrency', errorCode: 'FEE_CURRENCY_INVALID' }),
    ]);
  });

  it('returns field, errorCode, and message for each validation failure', async () => {
    const errors = await validate(validSample({ phone: '+92518463000' }));
    const response = createValidationException(errors).getResponse() as {
      errors: Array<{ field: string; errorCode: string; message: string }>;
    };
    expect(response.errors).toContainEqual(
      expect.objectContaining({
        field: 'phone',
        errorCode: 'PHONE_NUMBER_INVALID',
        message: expect.any(String),
      }),
    );
  });
});
