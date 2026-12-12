/**
 * Tenant and Identity Database Context for Row-Level Security (RLS).
 * Passed to PrismaService.withContext() to scope queries within an interactive transaction.
 */
export interface DbContext {
  userId?: string;
  organizationId?: string;
  patientId?: string;
  practitionerId?: string;
  authorizedPatientIds?: string[];
  recordCorrectionRequestId?: string;
  identityCorrection?: boolean;
  isAdmin?: boolean;
  systemContext?: boolean;
}
