import { ObservationStatus } from '@prisma/client';
import {
  FhirObservation,
  FhirCodeableConcept,
  FhirObservationComponent,
} from '../types/fhir-r4.types';

export interface InternalObservationInput {
  id: string;
  patientId: string;
  encounterId?: string | null;
  organizationId?: string | null;
  status: ObservationStatus | string;
  category: string;
  codeSystem?: string | null;
  code: string;
  codeDisplay?: string | null;
  valueNumeric?: number | any | null;
  valueString?: string | null;
  unit?: string | null;
  unitCode?: string | null;
  components?: any | null;
  referenceLow?: number | any | null;
  referenceHigh?: number | any | null;
  effectiveTime: Date;
  isActive?: boolean;
}

export class ObservationMapper {
  static readonly LOINC_SYSTEM = 'http://loinc.org';
  static readonly CATEGORY_SYSTEM = 'http://terminology.hl7.org/CodeSystem/observation-category';

  static toFhir(obs: InternalObservationInput): FhirObservation {
    let fhirStatus: FhirObservation['status'] = 'final';
    if (obs.status === ObservationStatus.preliminary) fhirStatus = 'preliminary';
    else if (obs.status === ObservationStatus.amended) fhirStatus = 'amended';
    else if (obs.status === ObservationStatus.cancelled) fhirStatus = 'cancelled';
    else if (obs.status === ObservationStatus.entered_in_error || obs.isActive === false) {
      fhirStatus = 'entered-in-error';
    }

    // Category mapping
    const categoryCode = obs.category.toLowerCase().replace('_', '-');
    const category: FhirCodeableConcept = {
      coding: [
        {
          system: ObservationMapper.CATEGORY_SYSTEM,
          code: categoryCode,
          display: obs.category.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
        },
      ],
      text: obs.category,
    };

    // Primary Code
    const code: FhirCodeableConcept = {
      coding: [
        {
          system: obs.codeSystem || ObservationMapper.LOINC_SYSTEM,
          code: obs.code,
          display: obs.codeDisplay || obs.code,
        },
      ],
      text: obs.codeDisplay || obs.code,
    };

    const fhirResource: FhirObservation = {
      resourceType: 'Observation',
      id: obs.id,
      identifier: [
        {
          use: 'official',
          system: 'urn:ietf:rfc:3986',
          value: `urn:uuid:${obs.id}`,
        },
      ],
      status: fhirStatus,
      category: [category],
      code,
      subject: {
        reference: `Patient/${obs.patientId}`,
        type: 'Patient',
      },
      effectiveDateTime: obs.effectiveTime.toISOString(),
    };

    if (obs.encounterId) {
      fhirResource.encounter = {
        reference: `Encounter/${obs.encounterId}`,
        type: 'Encounter',
      };
    }

    if (obs.organizationId) {
      fhirResource.performer = [
        {
          reference: `Organization/${obs.organizationId}`,
          type: 'Organization',
        },
      ];
    }

    // Values
    if (obs.valueNumeric !== null && obs.valueNumeric !== undefined) {
      const numValue = Number(obs.valueNumeric);
      if (!isNaN(numValue)) {
        fhirResource.valueQuantity = {
          value: numValue,
          unit: obs.unit || undefined,
          system: 'http://unitsofmeasure.org',
          code: obs.unitCode || obs.unit || undefined,
        };
      }
    } else if (obs.valueString) {
      fhirResource.valueString = obs.valueString;
    }

    // Reference Range
    if (
      (obs.referenceLow !== null && obs.referenceLow !== undefined) ||
      (obs.referenceHigh !== null && obs.referenceHigh !== undefined)
    ) {
      fhirResource.referenceRange = [
        {
          low:
            obs.referenceLow !== null && obs.referenceLow !== undefined
              ? {
                  value: Number(obs.referenceLow),
                  unit: obs.unit || undefined,
                  ...(obs.unitCode || obs.unit
                    ? {
                        system: 'http://unitsofmeasure.org',
                        code: obs.unitCode || obs.unit || undefined,
                      }
                    : {}),
                }
              : undefined,
          high:
            obs.referenceHigh !== null && obs.referenceHigh !== undefined
              ? {
                  value: Number(obs.referenceHigh),
                  unit: obs.unit || undefined,
                  ...(obs.unitCode || obs.unit
                    ? {
                        system: 'http://unitsofmeasure.org',
                        code: obs.unitCode || obs.unit || undefined,
                      }
                    : {}),
                }
              : undefined,
        },
      ];
    }

    // Components (e.g., Blood Pressure Systolic / Diastolic)
    if (Array.isArray(obs.components) && obs.components.length > 0) {
      const components: FhirObservationComponent[] = [];
      for (const comp of obs.components) {
        if (!comp.code) continue;
        const compEntry: FhirObservationComponent = {
          code: {
            coding: [
              {
                system: ObservationMapper.LOINC_SYSTEM,
                code: comp.code,
                display: comp.codeDisplay || comp.code,
              },
            ],
            text: comp.codeDisplay || comp.code,
          },
        };
        if (comp.valueNumeric !== undefined && comp.valueNumeric !== null) {
          compEntry.valueQuantity = {
            value: Number(comp.valueNumeric),
            unit: comp.unit || obs.unit || undefined,
            system: 'http://unitsofmeasure.org',
            code: comp.unit || obs.unit || undefined,
          };
        } else if (comp.valueString) {
          compEntry.valueString = comp.valueString;
        }
        components.push(compEntry);
      }
      if (components.length > 0) {
        fhirResource.component = components;
      }
    }

    return fhirResource;
  }

  static fromFhir(fhir: FhirObservation): {
    code: string;
    codeDisplay?: string;
    category: string;
    status: ObservationStatus;
    valueNumeric?: number;
    valueString?: string;
    unit?: string;
    effectiveTime: Date;
  } {
    const primaryCoding = fhir.code.coding?.[0];
    const code = primaryCoding?.code || fhir.code.text || 'unknown';
    const codeDisplay = primaryCoding?.display || fhir.code.text;
    const category = fhir.category?.[0]?.coding?.[0]?.code || 'vital_signs';

    let status: ObservationStatus = ObservationStatus.final;
    if (fhir.status === 'preliminary') status = ObservationStatus.preliminary;
    else if (fhir.status === 'amended') status = ObservationStatus.amended;
    else if (fhir.status === 'cancelled') status = ObservationStatus.cancelled;
    else if (fhir.status === 'entered-in-error') status = ObservationStatus.entered_in_error;

    return {
      code,
      codeDisplay,
      category,
      status,
      valueNumeric: fhir.valueQuantity?.value,
      valueString: fhir.valueString,
      unit: fhir.valueQuantity?.unit,
      effectiveTime: fhir.effectiveDateTime ? new Date(fhir.effectiveDateTime) : new Date(),
    };
  }
}
