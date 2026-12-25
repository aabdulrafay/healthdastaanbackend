import { SetMetadata } from '@nestjs/common';

export const REQUIRED_SCOPES_KEY = 'required_scopes';

/**
 * Requires OAuth2 client_credentials tokens (role === 'api_client') to carry all specified scopes.
 * Interactive user tokens (practitioner, org_staff, patient) are governed by @Roles and ConsentService.
 */
export const RequireScopes = (...scopes: string[]) => SetMetadata(REQUIRED_SCOPES_KEY, scopes);
