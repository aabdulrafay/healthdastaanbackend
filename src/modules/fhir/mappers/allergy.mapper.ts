import { FhirResourceBase } from '../types/fhir-r4.types';

export interface InternalAllergyInput {
  id: string;
  patientId: string;
  organizationId: string;
  codeSystem?: string | null;
  code?: string | null;
  substanceCode?: string | null;
  substanceDisplay: string;
  clinicalStatus: string;
  verificationStatus?: string | null;
  category?: string | null;
  type?: string | null;
  criticality?: string | null;
  severity?: string | null;
  reaction?: string | null;
  onsetDate?: Date | null;
  recordedDate?: Date | null;
  createdAt: Date;
}

export class AllergyIntoleranceMapper {
  static readonly CLINICAL_STATUS_SYSTEM =
    'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical';
  static readonly VERIFICATION_STATUS_SYSTEM =
    'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification';

  static toFhir(allergy: InternalAllergyInput): FhirResourceBase & Record<string, any> {
    const resolvedCode = allergy.code || allergy.substanceCode || null;
    const resolvedRecordedDate = allergy.recordedDate || allergy.onsetDate || null;
    const verificationStatus = (allergy.verificationStatus || 'unconfirmed')
      .toLowerCase().replace(/_/g, '-');

    const resource: FhirResourceBase & Record<string, any> = {
      resourceType: 'AllergyIntolerance',
      id: allergy.id,
      meta: {
        lastUpdated: allergy.createdAt.toISOString(),
      },
      clinicalStatus: verificationStatus === 'entered-in-error' ? undefined : {
        coding: [
          {
            system: AllergyIntoleranceMapper.CLINICAL_STATUS_SYSTEM,
            code: allergy.clinicalStatus.toLowerCase(),
          },
        ],
      },
      verificationStatus: {
        coding: [
          {
            system: AllergyIntoleranceMapper.VERIFICATION_STATUS_SYSTEM,
            code: verificationStatus,
          },
        ],
      },
      code: {
        ...(resolvedCode
          ? {
              coding: [
                {
                  ...(allergy.codeSystem ? { system: allergy.codeSystem } : {}),
                  code: resolvedCode,
                  display: allergy.substanceDisplay,
                },
              ],
            }
          : {}),
        text: allergy.substanceDisplay,
      },
      patient: {
        reference: `Patient/${allergy.patientId}`,
      },
    };

    if (allergy.category) {
      resource.category = [allergy.category.toLowerCase()];
    }
    if (allergy.type) {
      resource.type = allergy.type.toLowerCase();
    }
    if (allergy.criticality) {
      resource.criticality = allergy.criticality.toLowerCase().replace(/_/g, '-');
    }
    if (allergy.onsetDate) {
      resource.onsetDateTime = allergy.onsetDate.toISOString();
    }
    if (resolvedRecordedDate) {
      resource.recordedDate = resolvedRecordedDate.toISOString();
    }
    if (allergy.reaction || allergy.severity) {
      resource.reaction = [
        {
          manifestation: [{ text: allergy.reaction || 'Reported reaction' }],
          ...(allergy.severity ? { severity: allergy.severity.toLowerCase() } : {}),
        },
      ];
    }

    return resource;
  }
}
