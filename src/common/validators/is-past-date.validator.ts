import { registerDecorator, ValidationOptions, ValidationArguments } from 'class-validator';

/**
 * Validates that a string is a valid ISO date in the past (e.g., date of birth)
 * and optionally not older than maxYears (default: 125 years).
 */
export function IsPastDate(maxYears: number = 125, validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isPastDate',
      target: object.constructor,
      propertyName: propertyName,
      options: {
        message:
          validationOptions?.message ||
          `${propertyName} must be a valid date in the past within the last ${maxYears} years`,
        ...validationOptions,
        context: {
          ...(validationOptions?.context || {}),
          errorCode: 'DATE_OF_BIRTH_INVALID',
        },
      },
      validator: {
        validate(value: any, _args: ValidationArguments) {
          if (value === undefined || value === null) return true; // use @IsNotEmpty() separately if required
          if (typeof value !== 'string') return false;

          const date = new Date(value);
          if (isNaN(date.getTime())) return false;

          const now = new Date();
          // Must not be in the future
          if (date.getTime() > now.getTime()) return false;

          // Must not be older than maxYears
          const minDate = new Date();
          minDate.setFullYear(now.getFullYear() - maxYears);
          if (date.getTime() < minDate.getTime()) return false;

          return true;
        },
      },
    });
  };
}
