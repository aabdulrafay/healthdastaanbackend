import { SetMetadata } from '@nestjs/common';

export const ALLOW_APPLICATION_SESSION_KEY = 'allowApplicationSession';

/**
 * Marks a route handler as accessible to limited-scope `practitioner_application` tokens.
 */
export const AllowApplicationSession = () => SetMetadata(ALLOW_APPLICATION_SESSION_KEY, true);
