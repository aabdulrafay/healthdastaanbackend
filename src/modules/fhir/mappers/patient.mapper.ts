import { Gender, IdentifierType } from '@prisma/client';
import {
  FhirPatient,
  FhirIdentifier,
  FhirContactPoint,
  FhirPatientContact,
} from '../types/fhir-r4.types';

export interface InternalPatientInput {
  id: string;
  givenName: string;
  familyName: string;
  dob?: Date | null;
  gender?: Gender | string | null;
  bloodType?: string | null;
  user?: {
    email?: string | null;
    phone?: string | null;
  } | null;
  identifiers?: Array<{
    idType: IdentifierType | string;
    system?: string | null;
    value?: string | null;
    valueHmac?: string | null;
    lookupHash?: string | null;
    organizationId?: string | null;
  }> | null;
  contacts?: Array<{
    name: string;
    relationship: string;
    phone: string;
    isEmergency?: boolean;
  }> | null;
  createdByOrganizationId?: string | null;
}

export class PatientMapper {
  static readonly CNIC_SYSTEM = 'https://healthdastaan.com/fhir/sid/pk-cnic';
  static readonly PASSPORT_SYSTEM = 'https://healthdastaan.com/fhir/sid/passport';
  static readonly PHONE_SYSTEM = 'https://healthdastaan.com/fhir/sid/phone';
  static readonly MRN_SYSTEM = 'https://healthdastaan.com/fhir/sid/mrn';
  static mrnSystemForOrg(organizationId: string): string {
    return `https://healthdastaan.com/fhir/sid/org/${organizationId}/mrn`;
  }

  static toFhir(patient: InternalPatientInput): FhirPatient {
    const identifiers: FhirIdentifier[] = [];

    // Primary internal UUID identifier
    identifiers.push({
      use: 'official',
      system: 'urn:ietf:rfc:3986',
      value: `urn:uuid:${patient.id}`,
    });

    // Map National Identifiers (CNIC, MRN)
    if (patient.identifiers && patient.identifiers.length > 0) {
      for (const id of patient.identifiers) {
        const isCnic =
          id.idType === IdentifierType.cnic ||
          id.idType === IdentifierType.cnic_hash ||
          id.idType === 'cnic' ||
          id.idType === 'cnic_hash';

        if (isCnic) {
          identifiers.push({
            use: 'official',
            system: PatientMapper.CNIC_SYSTEM,
            value: id.lookupHash || id.valueHmac || undefined,
            type: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
                  code: 'NNxxx',
                  display: 'National Person Identifier (CNIC)',
                },
              ],
              text: 'CNIC (HMAC-SHA256)',
            },
          });
        } else if (id.idType === IdentifierType.hospital_mrn || id.idType === 'hospital_mrn') {
          identifiers.push({
            use: 'usual',
            system:
              id.system ||
              (id.organizationId
                ? PatientMapper.mrnSystemForOrg(id.organizationId)
                : PatientMapper.MRN_SYSTEM),
            value: id.value || id.valueHmac || undefined,
            type: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
                  code: 'MR',
                  display: 'Medical Record Number',
                },
              ],
            },
          });
        } else if (id.idType === IdentifierType.passport || id.idType === 'passport') {
          identifiers.push({
            use: 'official',
            system: id.system || PatientMapper.PASSPORT_SYSTEM,
            value: id.value || undefined,
            type: {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v2-0203',
                  code: 'PPN',
                  display: 'Passport Number',
                },
              ],
            },
          });
        } else if (id.idType === IdentifierType.phone || id.idType === 'phone') {
          identifiers.push({
            use: 'secondary',
            system: id.system || PatientMapper.PHONE_SYSTEM,
            value: id.value || undefined,
          });
        }
      }
    }

    const telecom: FhirContactPoint[] = [];
    if (patient.user?.phone) {
      telecom.push({
        system: 'phone',
        value: patient.user.phone,
        use: 'mobile',
      });
    }
    if (patient.user?.email) {
      telecom.push({
        system: 'email',
        value: patient.user.email,
        use: 'home',
      });
    }

    let fhirGender: FhirPatient['gender'] = 'unknown';
    if (patient.gender === Gender.male) fhirGender = 'male';
    else if (patient.gender === Gender.female) fhirGender = 'female';
    else if (patient.gender === Gender.other) fhirGender = 'other';

    const fhirResource: FhirPatient = {
      resourceType: 'Patient',
      id: patient.id,
      identifier: identifiers,
      active: true,
      name: [
        {
          use: 'official',
          family: patient.familyName,
          given: [patient.givenName],
          text: `${patient.givenName} ${patient.familyName}`.trim(),
        },
      ],
      gender: fhirGender,
      birthDate: patient.dob ? patient.dob.toISOString().split('T')[0] : undefined,
    };

    if (telecom.length > 0) {
      fhirResource.telecom = telecom;
    }

    if (patient.contacts && patient.contacts.length > 0) {
      const contacts: FhirPatientContact[] = patient.contacts.map((c) => ({
        relationship: [
          {
            coding: c.isEmergency !== false
              ? [
                  {
                    system: 'http://terminology.hl7.org/CodeSystem/v2-0131',
                    code: 'C',
                    display: 'Emergency Contact',
                  },
                ]
              : undefined,
            text: c.relationship,
          },
        ],
        name: { text: c.name },
        telecom: c.phone ? [{ system: 'phone', value: c.phone, use: 'mobile' }] : undefined,
      }));
      fhirResource.contact = contacts;
    }

    if (patient.createdByOrganizationId) {
      fhirResource.managingOrganization = {
        reference: `Organization/${patient.createdByOrganizationId}`,
      };
    }

    return fhirResource;
  }

  static fromFhir(fhir: FhirPatient): {
    givenName: string;
    familyName: string;
    gender: Gender;
    dob?: Date;
  } {
    const primaryName = fhir.name?.[0];
    const givenName = primaryName?.given?.[0] || 'Unknown';
    const familyName = primaryName?.family || '';

    let gender: Gender = Gender.unknown;
    if (fhir.gender === 'male') gender = Gender.male;
    else if (fhir.gender === 'female') gender = Gender.female;
    else if (fhir.gender === 'other') gender = Gender.other;

    return {
      givenName,
      familyName,
      gender,
      dob: fhir.birthDate ? new Date(fhir.birthDate) : undefined,
    };
  }
}
