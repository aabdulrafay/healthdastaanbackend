import {
  registerDecorator,
  ValidationOptions,
  ValidationArguments,
} from 'class-validator';

/**
 * Class-level validator that checks whether at least one of the specified properties is provided and non-empty.
 * Example: @RequireAtLeastOne(['email', 'phone'])
 */
export function RequireAtLeastOne(
  fields: string[],
  validationOptions?: ValidationOptions,
) {
  return function (target: any) {
    registerDecorator({
      name: 'requireAtLeastOne',
      target: target,
      propertyName: fields.join('_or_'),
      options: {
        message:
          validationOptions?.message ||
          `At least one of the following fields must be provided: ${fields.join(', ')}`,
        ...validationOptions,
      },
      validator: {
        validate(_value: any, args: ValidationArguments) {
          const obj = args.object as Record<string, any>;
          return fields.some((field) => {
            const val = obj[field];
            return (
              val !== undefined &&
              val !== null &&
              (typeof val === 'string' ? val.trim().length > 0 : true)
            );
          });
        },
      },
    });
  };
}

