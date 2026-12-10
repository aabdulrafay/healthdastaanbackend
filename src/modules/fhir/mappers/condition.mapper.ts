import { ConditionClinicalStatus, ConditionVerificationStatus } from '@prisma/client';
import { FhirCondition } from '../types/fhir-r4.types';

export interface InternalConditionInput {
  id: string;
  patientId: string;
  organizationId: string;
  encounterId?: string | null;
  codeSystem?: string | null;
  code: string;
  codeDisplay?: string | null;
  clinicalStatus: ConditionClinicalStatus | string;
  verificationStatus: ConditionVerificationStatus | string;
  onsetDate?: Date | null;
  abatementDate?: Date | null;
  recordedByUserId?: string | null;
  createdAt: Date;
}

export class ConditionMapper {
  static readonly ICD10_SYSTEM = 'http://hl7.org/fhir/sid/icd-10';
  static readonly CLINICAL_STATUS_SYSTEM =
    'http://terminology.hl7.org/CodeSystem/condition-clinical';
  static readonly VERIFICATION_STATUS_SYSTEM =
    'http://terminology.hl7.org/CodeSystem/condition-ver-status';

  static toFhir(cond: InternalConditionInput): FhirCondition {
    const clinicalStatusCode = cond.clinicalStatus.toLowerCase().replace(/_/g, '-');
    const verificationStatusCode = cond.verificationStatus.toLowerCase().replace(/_/g, '-');

    const fhirResource: FhirCondition = {
      resourceType: 'Condition',
      id: cond.id,
      identifier: [
        {
          use: 'official',
          system: 'urn:ietf:rfc:3986',
          value: `urn:uuid:${cond.id}`,
        },
      ],
      clinicalStatus: verificationStatusCode === 'entered-in-error' ? undefined : {
        coding: [
          {
            system: ConditionMapper.CLINICAL_STATUS_SYSTEM,
            code: clinicalStatusCode,
            display: clinicalStatusCode,
          },
        ],
        text: clinicalStatusCode,
      },
      verificationStatus: {
        coding: [
          {
            system: ConditionMapper.VERIFICATION_STATUS_SYSTEM,
            code: verificationStatusCode,
            display: verificationStatusCode,
          },
        ],
        text: verificationStatusCode,
      },
      code: {
        coding: [
          {
            ...(cond.codeSystem ? { system: cond.codeSystem } : {}),
            code: cond.code,
            display: cond.codeDisplay || cond.code,
          },
        ],
        text: cond.codeDisplay || cond.code,
      },
      subject: {
        reference: `Patient/${cond.patientId}`,
        type: 'Patient',
      },
      recordedDate: cond.createdAt.toISOString(),
    };

    if (cond.encounterId) {
      fhirResource.encounter = {
        reference: `Encounter/${cond.encounterId}`,
        type: 'Encounter',
      };
    }

    if (cond.onsetDate) {
      fhirResource.onsetDateTime = cond.onsetDate.toISOString().split('T')[0];
    }

    if (cond.abatementDate && verificationStatusCode !== 'entered-in-error') {
      fhirResource.abatementDateTime = cond.abatementDate.toISOString().split('T')[0];
    }

    return fhirResource;
  }

  static fromFhir(fhir: FhirCondition): {
    code: string;
    codeDisplay?: string;
    clinicalStatus: ConditionClinicalStatus;
    verificationStatus: ConditionVerificationStatus;
    onsetDate?: Date;
    abatementDate?: Date;
  } {
    const primaryCoding = fhir.code?.coding?.[0];
    const code = primaryCoding?.code || fhir.code?.text || 'unknown';
    const codeDisplay = primaryCoding?.display || fhir.code?.text;

    const clinCode = fhir.clinicalStatus?.coding?.[0]?.code?.toLowerCase();
    let clinicalStatus: ConditionClinicalStatus = ConditionClinicalStatus.active;
    if (clinCode === 'resolved') clinicalStatus = ConditionClinicalStatus.resolved;
    else if (clinCode === 'remission') clinicalStatus = ConditionClinicalStatus.remission;
    else if (clinCode === 'inactive') clinicalStatus = ConditionClinicalStatus.inactive;
    else if (clinCode === 'relapse') clinicalStatus = ConditionClinicalStatus.relapse;
    else if (clinCode === 'recurrence') clinicalStatus = ConditionClinicalStatus.recurrence;

    const verCode = fhir.verificationStatus?.coding?.[0]?.code?.toLowerCase();
    let verificationStatus: ConditionVerificationStatus = ConditionVerificationStatus.confirmed;
    if (verCode === 'unconfirmed') verificationStatus = ConditionVerificationStatus.unconfirmed;
    else if (verCode === 'provisional')
      verificationStatus = ConditionVerificationStatus.provisional;
    else if (verCode === 'differential')
      verificationStatus = ConditionVerificationStatus.differential;
    else if (verCode === 'refuted') verificationStatus = ConditionVerificationStatus.refuted;
    else if (verCode === 'entered-in-error')
      verificationStatus = ConditionVerificationStatus.entered_in_error;

    return {
      code,
      codeDisplay,
      clinicalStatus,
      verificationStatus,
      onsetDate: fhir.onsetDateTime ? new Date(fhir.onsetDateTime) : undefined,
      abatementDate: fhir.abatementDateTime ? new Date(fhir.abatementDateTime) : undefined,
    };
  }
}
