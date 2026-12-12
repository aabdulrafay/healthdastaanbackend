import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

const FIELD_ERROR_CODES: Record<string, string> = {
  identifier: 'CONTACT_IDENTIFIER_INVALID',
  email: 'EMAIL_INVALID',
  official_email: 'EMAIL_INVALID',
  admin_email: 'EMAIL_INVALID',
  phone: 'PHONE_NUMBER_INVALID',
  admin_phone: 'PHONE_NUMBER_INVALID',
  fullName: 'NAME_INVALID',
  givenName: 'NAME_INVALID',
  familyName: 'NAME_INVALID',
  admin_full_name: 'NAME_INVALID',
  name: 'NAME_INVALID',
  dob: 'DATE_OF_BIRTH_INVALID',
  dateOfBirth: 'DATE_OF_BIRTH_INVALID',
  nationalId: 'CNIC_INVALID',
  cnic: 'CNIC_INVALID',
  registrationNumber: 'PMDC_NUMBER_INVALID',
  feeAmount: 'FEE_INVALID',
  feeNightAmount: 'FEE_INVALID',
  feeCurrency: 'FEE_CURRENCY_INVALID',
  qualificationYear: 'QUALIFICATION_YEAR_INVALID',
};

function errorCodeFor(field: string, explicitCode?: string): string {
  if (explicitCode) return explicitCode;
  const leaf = field.split('.').pop() || field;
  return FIELD_ERROR_CODES[leaf] || 'VALIDATION_FAILED';
}

function collectFieldErrors(
  errors: ValidationError[],
  parentPath = '',
): Array<{ field: string; errorCode: string; message: string }> {
  return errors.flatMap((error) => {
    const field = parentPath ? `${parentPath}.${error.property}` : error.property;
    const current = Object.entries(error.constraints || {}).map(([constraint, message]) => ({
      field,
      errorCode: errorCodeFor(field, error.contexts?.[constraint]?.errorCode),
      message,
    }));
    return [...current, ...collectFieldErrors(error.children || [], field)];
  });
}

export function createValidationException(errors: ValidationError[]): BadRequestException {
  return new BadRequestException({
    errorCode: 'VALIDATION_FAILED',
    message: 'Validation failed',
    errors: collectFieldErrors(errors),
  });
}
