import {
  Gender,
  IdentifierType,
  ObservationStatus,
  EncounterClass,
  EncounterStatus,
  ConditionClinicalStatus,
  ConditionVerificationStatus,
  DocumentType,
  DocumentStatus,
} from '@prisma/client';
import {
  PatientMapper,
  ObservationMapper,
  AllergyIntoleranceMapper,
  EncounterMapper,
  ConditionMapper,
  DocumentReferenceMapper,
  BundleMapper,
} from './index';

describe('FHIR R4 Core Mappers', () => {
  describe('PatientMapper', () => {
    it('should map internal patient to valid FHIR Patient resource', () => {
      const patient = {
        id: 'patient-uuid-123',
        givenName: 'Ahmed',
        familyName: 'Khan',
        dob: new Date('1990-05-15'),
        gender: Gender.male,
        bloodType: 'B+',
        user: {
          phone: '+923001234567',
          email: 'ahmed.khan@example.com',
        },
        identifiers: [
          {
            idType: IdentifierType.cnic_hash,
            valueHmac: 'hmac-sha256-cnic-hash',
          },
          {
            idType: IdentifierType.hospital_mrn,
            system: 'http://hospital.org/mrn',
            valueHmac: 'MRN-7890',
          },
        ],
        contacts: [
          {
            name: 'Zainab Khan',
            relationship: 'Spouse',
            phone: '+923009998877',
            isEmergency: true,
          },
        ],
        createdByOrganizationId: 'org-uuid-456',
      };

      const fhir = PatientMapper.toFhir(patient);

      expect(fhir.resourceType).toBe('Patient');
      expect(fhir.id).toBe('patient-uuid-123');
      expect(fhir.active).toBe(true);
      expect(fhir.gender).toBe('male');
      expect(fhir.birthDate).toBe('1990-05-15');
      expect(fhir.name?.[0].family).toBe('Khan');
      expect(fhir.name?.[0].given).toContain('Ahmed');
      expect(fhir.telecom).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ system: 'phone', value: '+923001234567' }),
          expect.objectContaining({ system: 'email', value: 'ahmed.khan@example.com' }),
        ]),
      );
      expect(fhir.identifier).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            system: PatientMapper.CNIC_SYSTEM,
            value: 'hmac-sha256-cnic-hash',
          }),
          expect.objectContaining({ system: 'http://hospital.org/mrn', value: 'MRN-7890' }),
        ]),
      );
      expect(fhir.managingOrganization?.reference).toBe('Organization/org-uuid-456');
      expect(fhir.contact).toEqual([
        expect.objectContaining({
          name: { text: 'Zainab Khan' },
          telecom: [expect.objectContaining({ system: 'phone', value: '+923009998877' })],
        }),
      ]);
    });

    it('should map FHIR Patient back to internal patient model', () => {
      const fhirPatient = {
        resourceType: 'Patient' as const,
        name: [{ given: ['Fatima'], family: 'Ali' }],
        gender: 'female' as const,
        birthDate: '1995-10-20',
      };

      const internal = PatientMapper.fromFhir(fhirPatient);
      expect(internal.givenName).toBe('Fatima');
      expect(internal.familyName).toBe('Ali');
      expect(internal.gender).toBe(Gender.female);
      expect(internal.dob).toEqual(new Date('1995-10-20'));
    });
  });

  describe('ObservationMapper', () => {
    it('should map numeric observation with LOINC code and reference range', () => {
      const obs = {
        id: 'obs-123',
        patientId: 'patient-123',
        encounterId: 'enc-123',
        organizationId: 'org-123',
        status: ObservationStatus.final,
        category: 'vital_signs',
        codeSystem: 'http://loinc.org',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 75,
        unit: 'beats/minute',
        unitCode: '/min',
        referenceLow: 60,
        referenceHigh: 100,
        effectiveTime: new Date('2026-11-17T10:00:00Z'),
      };

      const fhir = ObservationMapper.toFhir(obs);

      expect(fhir.resourceType).toBe('Observation');
      expect(fhir.id).toBe('obs-123');
      expect(fhir.status).toBe('final');
      expect(fhir.category?.[0].coding?.[0].code).toBe('vital-signs');
      expect(fhir.code.coding?.[0].code).toBe('8867-4');
      expect(fhir.valueQuantity?.value).toBe(75);
      expect(fhir.valueQuantity?.unit).toBe('beats/minute');
      expect(fhir.valueQuantity?.code).toBe('/min');
      expect(fhir.referenceRange?.[0].low?.value).toBe(60);
      expect(fhir.referenceRange?.[0].high?.value).toBe(100);
      expect(fhir.subject?.reference).toBe('Patient/patient-123');
      expect(fhir.encounter?.reference).toBe('Encounter/enc-123');
    });

    it('should map component observation (e.g. Blood Pressure systolic & diastolic)', () => {
      const obs = {
        id: 'obs-bp',
        patientId: 'patient-123',
        status: ObservationStatus.final,
        category: 'vital_signs',
        code: '85354-9',
        codeDisplay: 'Blood pressure panel',
        components: [
          { code: '8480-6', codeDisplay: 'Systolic', valueNumeric: 120, unit: 'mmHg' },
          { code: '8462-4', codeDisplay: 'Diastolic', valueNumeric: 80, unit: 'mmHg' },
        ],
        effectiveTime: new Date('2026-11-17T10:00:00Z'),
      };

      const fhir = ObservationMapper.toFhir(obs);

      expect(fhir.component).toHaveLength(2);
      expect(fhir.component?.[0].code.coding?.[0].code).toBe('8480-6');
      expect(fhir.component?.[0].valueQuantity?.value).toBe(120);
      expect(fhir.component?.[1].code.coding?.[0].code).toBe('8462-4');
      expect(fhir.component?.[1].valueQuantity?.value).toBe(80);
    });
  });

  describe('EncounterMapper', () => {
    it('should map ambulatory encounter with reason and period', () => {
      const enc = {
        id: 'enc-1',
        patientId: 'patient-1',
        organizationId: 'org-1',
        status: EncounterStatus.finished,
        encounterClass: EncounterClass.ambulatory,
        reason: 'General medical checkup',
        periodStart: new Date('2026-11-17T09:00:00Z'),
        periodEnd: new Date('2026-11-17T09:30:00Z'),
      };

      const fhir = EncounterMapper.toFhir(enc);

      expect(fhir.resourceType).toBe('Encounter');
      expect(fhir.id).toBe('enc-1');
      expect(fhir.status).toBe('finished');
      expect(fhir.class.code).toBe('AMB');
      expect(fhir.subject?.reference).toBe('Patient/patient-1');
      expect(fhir.serviceProvider?.reference).toBe('Organization/org-1');
      expect(fhir.period?.start).toBe(enc.periodStart.toISOString());
      expect(fhir.period?.end).toBe(enc.periodEnd.toISOString());
      expect(fhir.reasonCode?.[0].text).toBe('General medical checkup');
    });

    it('should map inpatient and emergency classes correctly', () => {
      const inpatient = EncounterMapper.toFhir({
        id: 'enc-2',
        patientId: 'p-1',
        organizationId: 'org-1',
        status: EncounterStatus.in_progress,
        encounterClass: EncounterClass.inpatient,
        periodStart: new Date(),
      });
      expect(inpatient.class.code).toBe('IMP');
      expect(inpatient.status).toBe('in-progress');

      const emergency = EncounterMapper.toFhir({
        id: 'enc-3',
        patientId: 'p-1',
        organizationId: 'org-1',
        status: EncounterStatus.in_progress,
        encounterClass: EncounterClass.emergency,
        periodStart: new Date(),
      });
      expect(emergency.class.code).toBe('EMER');
      expect(emergency.status).toBe('in-progress');
    });
  });

  describe('ConditionMapper', () => {
    it('should map active diagnosis with ICD-10 code', () => {
      const cond = {
        id: 'cond-1',
        patientId: 'p-1',
        organizationId: 'org-1',
        encounterId: 'enc-1',
        code: 'E11.9',
        codeSystem: ConditionMapper.ICD10_SYSTEM,
        codeDisplay: 'Type 2 diabetes mellitus without complications',
        clinicalStatus: ConditionClinicalStatus.active,
        verificationStatus: ConditionVerificationStatus.confirmed,
        onsetDate: new Date('2025-01-01'),
        createdAt: new Date('2026-11-17T10:00:00Z'),
      };

      const fhir = ConditionMapper.toFhir(cond);

      expect(fhir.resourceType).toBe('Condition');
      expect(fhir.id).toBe('cond-1');
      expect(fhir.clinicalStatus?.coding?.[0].code).toBe('active');
      expect(fhir.verificationStatus?.coding?.[0].code).toBe('confirmed');
      expect(fhir.code?.coding?.[0].code).toBe('E11.9');
      expect(fhir.code?.coding?.[0].system).toBe(ConditionMapper.ICD10_SYSTEM);
      expect(fhir.subject.reference).toBe('Patient/p-1');
      expect(fhir.encounter?.reference).toBe('Encounter/enc-1');
    });

    it('maps an entered-in-error condition without active clinical status or abatement', () => {
      const fhir = ConditionMapper.toFhir({
        id: 'cond-2',
        patientId: 'p-1',
        organizationId: 'org-1',
        code: 'E11.9',
        codeSystem: ConditionMapper.ICD10_SYSTEM,
        clinicalStatus: ConditionClinicalStatus.resolved,
        verificationStatus: ConditionVerificationStatus.entered_in_error,
        onsetDate: new Date('2025-01-01'),
        abatementDate: new Date('2025-06-01'),
        createdAt: new Date('2026-11-17T10:00:00Z'),
      });

      expect(fhir.verificationStatus?.coding?.[0].code).toBe('entered-in-error');
      expect(fhir.clinicalStatus).toBeUndefined();
      expect(fhir.abatementDateTime).toBeUndefined();
    });
  });

  describe('DocumentReferenceMapper', () => {
    it('should map document reference with attachment metadata', () => {
      const doc = {
        id: 'doc-1',
        patientId: 'p-1',
        organizationId: 'org-1',
        docType: DocumentType.lab_report,
        status: DocumentStatus.current,
        fileKey: 'lab-reports/report-123.pdf',
        fileName: 'Lipid_Panel.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1048576,
        checksumSha256: 'abc123sha256',
        description: 'Routine blood lipid panel results',
        uploadedAt: new Date('2026-11-17T11:00:00Z'),
      };

      const fhir = DocumentReferenceMapper.toFhir(doc, 'https://api.healthdastaan.com');

      expect(fhir.resourceType).toBe('DocumentReference');
      expect(fhir.id).toBe('doc-1');
      expect(fhir.status).toBe('current');
      expect(fhir.content[0].attachment.contentType).toBe('application/pdf');
      expect(fhir.content[0].attachment.title).toBe('Lipid_Panel.pdf');
      expect(fhir.content[0].attachment.size).toBe(1048576);
      expect(fhir.content[0].attachment.url).toBe(
        'https://api.healthdastaan.com/v1/phr/documents/doc-1',
      );
      expect(fhir.content[0].attachment.hash).toBe('abc123sha256');
    });

    it('maps a corrected document title and entered-in-error status to a valid FHIR status', () => {
      const fhir = DocumentReferenceMapper.toFhir({
        id: 'doc-2',
        patientId: 'p-1',
        organizationId: 'org-1',
        docType: DocumentType.lab_report,
        status: DocumentStatus.entered_in_error,
        fileKey: 'lab-reports/report-124.pdf',
        fileName: 'Old_Title.pdf',
        title: 'Corrected lipid panel',
        contentType: 'application/pdf',
        sizeBytes: 1024,
        uploadedAt: new Date('2026-11-17T11:00:00Z'),
      });

      expect(fhir.status).toBe('entered-in-error');
      expect(fhir.docStatus).toBe('entered-in-error');
      expect(fhir.content[0].attachment.title).toBe('Corrected lipid panel');
    });
  });

  describe('BundleMapper', () => {
    it('should bundle multiple FHIR resources into a valid FHIR collection Bundle', () => {
      const patient = PatientMapper.toFhir({
        id: 'p-1',
        givenName: 'Zainab',
        familyName: 'Bibi',
        gender: Gender.female,
      });

      const obs = ObservationMapper.toFhir({
        id: 'o-1',
        patientId: 'p-1',
        status: ObservationStatus.final,
        category: 'vital_signs',
        code: '8867-4',
        valueNumeric: 72,
        effectiveTime: new Date(),
      });

      const bundle = BundleMapper.createBundle([patient, obs], 'collection', 'bundle-123');

      expect(bundle.resourceType).toBe('Bundle');
      expect(bundle.id).toBe('bundle-123');
      expect(bundle.type).toBe('collection');
      expect(bundle.total).toBe(2);
      expect(bundle.entry).toHaveLength(2);
      expect(bundle.entry?.[0].resource?.resourceType).toBe('Patient');
      expect(bundle.entry?.[1].resource?.resourceType).toBe('Observation');
    });
  });

  describe('AllergyIntoleranceMapper', () => {
    it('maps Prisma substanceCode, recordedDate, category, type, criticality, and verificationStatus to FHIR R4 (S2-07)', () => {
      const recordedDate = new Date('2026-11-20T12:00:00Z');
      const fhir = AllergyIntoleranceMapper.toFhir({
        id: 'alg-1',
        patientId: 'pat-1',
        organizationId: 'org-1',
        substanceCode: '70618',
        substanceDisplay: 'Penicillin G',
        clinicalStatus: 'active',
        verificationStatus: 'confirmed',
        category: 'medication',
        type: 'allergy',
        criticality: 'unable_to_assess',
        severity: 'severe',
        reaction: 'Anaphylaxis',
        recordedDate,
        createdAt: recordedDate,
      });

      expect(fhir.resourceType).toBe('AllergyIntolerance');
      expect(fhir.category).toEqual(['medication']);
      expect(fhir.type).toBe('allergy');
      expect(fhir.criticality).toBe('unable-to-assess');
      expect(fhir.verificationStatus.coding[0].code).toBe('confirmed');
      expect(fhir.code.coding[0].code).toBe('70618');
      expect(fhir.recordedDate).toBe(recordedDate.toISOString());
    });

    it('maps an entered-in-error allergy without clinical status', () => {
      const fhir = AllergyIntoleranceMapper.toFhir({
        id: 'alg-2',
        patientId: 'pat-1',
        organizationId: 'org-1',
        substanceCode: '70618',
        substanceDisplay: 'Penicillin G',
        clinicalStatus: 'active',
        verificationStatus: 'entered_in_error',
        recordedDate: new Date('2026-11-20T12:00:00Z'),
        createdAt: new Date('2026-11-20T12:00:00Z'),
      });

      expect(fhir.verificationStatus.coding[0].code).toBe('entered-in-error');
      expect(fhir.clinicalStatus).toBeUndefined();
    });
  });
});
