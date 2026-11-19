import { EncounterClass, EncounterStatus } from '@prisma/client';
import { FhirEncounter, FhirCoding } from '../types/fhir-r4.types';

export interface InternalEncounterInput {
  id: string;
  patientId: string;
  organizationId: string;
  status: EncounterStatus | string;
  encounterClass: EncounterClass | string;
  reason?: string | null;
  periodStart: Date;
  periodEnd?: Date | null;
  practitionerRoleId?: string | null;
}

export class EncounterMapper {
  static readonly ACT_CODE_SYSTEM = 'http://terminology.hl7.org/CodeSystem/v3-ActCode';

  static toFhir(encounter: InternalEncounterInput): FhirEncounter {
    // Map status
    let fhirStatus: FhirEncounter['status'] = 'finished';
    if (encounter.status === EncounterStatus.planned) fhirStatus = 'planned';
    else if (encounter.status === EncounterStatus.in_progress) fhirStatus = 'in-progress';
    else if (encounter.status === EncounterStatus.finished) fhirStatus = 'finished';
    else if (encounter.status === EncounterStatus.cancelled) fhirStatus = 'cancelled';
    else if (encounter.status === EncounterStatus.entered_in_error) fhirStatus = 'entered-in-error';

    // Map class
    let classCoding: FhirCoding = {
      system: EncounterMapper.ACT_CODE_SYSTEM,
      code: 'AMB',
      display: 'ambulatory',
    };

    if (encounter.encounterClass === EncounterClass.inpatient) {
      classCoding = {
        system: EncounterMapper.ACT_CODE_SYSTEM,
        code: 'IMP',
        display: 'inpatient encounter',
      };
    } else if (encounter.encounterClass === EncounterClass.emergency) {
      classCoding = {
        system: EncounterMapper.ACT_CODE_SYSTEM,
        code: 'EMER',
        display: 'emergency',
      };
    } else if (encounter.encounterClass === EncounterClass.virtual) {
      classCoding = {
        system: EncounterMapper.ACT_CODE_SYSTEM,
        code: 'VR',
        display: 'virtual',
      };
    }

    const fhirResource: FhirEncounter = {
      resourceType: 'Encounter',
      id: encounter.id,
      identifier: [
        {
          use: 'official',
          system: 'urn:ietf:rfc:3986',
          value: `urn:uuid:${encounter.id}`,
        },
      ],
      status: fhirStatus,
      class: classCoding,
      subject: {
        reference: `Patient/${encounter.patientId}`,
        type: 'Patient',
      },
      serviceProvider: {
        reference: `Organization/${encounter.organizationId}`,
        type: 'Organization',
      },
      period: {
        start: encounter.periodStart.toISOString(),
        end: encounter.periodEnd ? encounter.periodEnd.toISOString() : undefined,
      },
    };

    if (encounter.reason) {
      fhirResource.reasonCode = [
        {
          text: encounter.reason,
        },
      ];
    }

    return fhirResource;
  }

  static fromFhir(fhir: FhirEncounter): {
    status: EncounterStatus;
    encounterClass: EncounterClass;
    reason?: string;
    periodStart: Date;
    periodEnd?: Date;
  } {
    let status: EncounterStatus = EncounterStatus.finished;
    if (fhir.status === 'planned') status = EncounterStatus.planned;
    else if (
      fhir.status === 'in-progress' ||
      fhir.status === 'arrived' ||
      fhir.status === 'triaged'
    ) {
      status = EncounterStatus.in_progress;
    } else if (fhir.status === 'cancelled') {
      status = EncounterStatus.cancelled;
    } else if (fhir.status === 'entered-in-error') {
      status = EncounterStatus.entered_in_error;
    }

    let encounterClass: EncounterClass = EncounterClass.ambulatory;
    const classCode = fhir.class?.code?.toUpperCase();
    if (classCode === 'IMP') encounterClass = EncounterClass.inpatient;
    else if (classCode === 'EMER') encounterClass = EncounterClass.emergency;
    else if (classCode === 'VR') encounterClass = EncounterClass.virtual;

    return {
      status,
      encounterClass,
      reason: fhir.reasonCode?.[0]?.text,
      periodStart: fhir.period?.start ? new Date(fhir.period.start) : new Date(),
      periodEnd: fhir.period?.end ? new Date(fhir.period.end) : undefined,
    };
  }
}
