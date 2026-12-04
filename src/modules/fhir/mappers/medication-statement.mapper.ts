import { FhirResourceBase } from '../types/fhir-r4.types';

export interface InternalMedicationStatementInput {
  id: string;
  patientId: string;
  organizationId: string;
  codeSystem?: string | null;
  code?: string | null;
  codeDisplay: string;
  dosageText?: string | null;
  status: string;
  informationSource?: string | null;
  effectiveStart?: Date | null;
  effectiveEnd?: Date | null;
  createdAt: Date;
}

export class MedicationStatementMapper {
  static toFhir(stmt: InternalMedicationStatementInput): FhirResourceBase & Record<string, any> {
    const resource: FhirResourceBase & Record<string, any> = {
      resourceType: 'MedicationStatement',
      id: stmt.id,
      meta: {
        lastUpdated: stmt.createdAt.toISOString(),
      },
      status: stmt.status.toLowerCase().replace('_', '-'),
      medicationCodeableConcept: {
        ...(stmt.code
          ? {
              coding: [
                {
                  ...(stmt.codeSystem ? { system: stmt.codeSystem } : {}),
                  code: stmt.code,
                  display: stmt.codeDisplay,
                },
              ],
            }
          : {}),
        text: stmt.codeDisplay,
      },
      subject: {
        reference: `Patient/${stmt.patientId}`,
      },
    };

    if (stmt.effectiveStart || stmt.effectiveEnd) {
      resource.effectivePeriod = {
        ...(stmt.effectiveStart ? { start: stmt.effectiveStart.toISOString() } : {}),
        ...(stmt.effectiveEnd ? { end: stmt.effectiveEnd.toISOString() } : {}),
      };
    }

    if (stmt.dosageText) {
      resource.dosage = [{ text: stmt.dosageText }];
    }

    if (stmt.informationSource) {
      resource.informationSource = {
        display: stmt.informationSource,
      };
    }

    return resource;
  }
}
