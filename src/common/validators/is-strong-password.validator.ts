import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';

/**
 * Validates that a password satisfies strong security standards:
 * - Minimum 8 characters
 * - At least one uppercase letter (A-Z)
 * - At least one lowercase letter (a-z)
 * - At least one numeric digit (0-9)
 * - At least one special symbol (@$!%*?&#^()_+-=[]{}|;:,.<>)
 */
export function IsStrongPassword(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isStrongPassword',
      target: object.constructor,
      propertyName: propertyName,
      options: {
        message:
          validationOptions?.message ||
          'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character',
        ...validationOptions,
      },
      validator: {
        validate(value: any, _args: ValidationArguments) {
          if (typeof value !== 'string') return false;
          // Length >= 8
          if (value.length < 8) return false;
          // Contains uppercase
          if (!/[A-Z]/.test(value)) return false;
          // Contains lowercase
          if (!/[a-z]/.test(value)) return false;
          // Contains number
          if (!/\d/.test(value)) return false;
          // Contains special character
          if (!/[@$!%*?&#^()_+\-=[\]{}|;:,.<>]/.test(value)) return false;
          return true;
        },
      },
    });
  };
}

