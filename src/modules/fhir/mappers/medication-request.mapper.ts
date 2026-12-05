import { FhirResourceBase } from '../types/fhir-r4.types';

export interface InternalMedicationRequestInput {
  id: string;
  patientId: string;
  organizationId: string;
  encounterId?: string | null;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay: string;
  dosageText?: string | null;
  status: string;
  authoredOn: Date;
  createdAt: Date;
}

export class MedicationRequestMapper {
  static toFhir(req: InternalMedicationRequestInput): FhirResourceBase & Record<string, any> {
    const resource: FhirResourceBase & Record<string, any> = {
      resourceType: 'MedicationRequest',
      id: req.id,
      meta: {
        lastUpdated: req.createdAt.toISOString(),
      },
      status: req.status.toLowerCase().replace('_', '-'),
      intent: 'order',
      medicationCodeableConcept: {
        ...(req.code
          ? {
              coding: [
                {
                  ...(req.codeSystem ? { system: req.codeSystem } : {}),
                  code: req.code,
                  display: req.codeDisplay,
                },
              ],
            }
          : {}),
        text: req.codeDisplay,
      },
      subject: {
        reference: `Patient/${req.patientId}`,
      },
      authoredOn: req.authoredOn.toISOString(),
      requester: {
        reference: `Organization/${req.organizationId}`,
      },
    };

    if (req.encounterId) {
      resource.encounter = {
        reference: `Encounter/${req.encounterId}`,
      };
    }

    if (req.dosageText) {
      resource.dosageInstruction = [{ text: req.dosageText }];
    }

    return resource;
  }
}
