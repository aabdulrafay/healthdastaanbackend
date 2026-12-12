import { SetMetadata } from '@nestjs/common';

export type PractitionerCapability = 'prescribe' | 'order_labs' | 'diagnose' | 'clinical_notes';
export const PRACTITIONER_CAPABILITY_KEY = 'practitioner-capability';

export const RequireCapability = (capability: PractitionerCapability) =>
  SetMetadata(PRACTITIONER_CAPABILITY_KEY, capability);
