export interface PractitionerReferenceProposal {
  code: string;
  display: string;
  acceptableQualifications: string[];
  requiredQualifications?: string[];
  requiredQualificationAnyOf?: string[];
  acceptablePostgraduateQualifications?: string[];
  specializations: string[];
  proposedCapabilities: {
    canPrescribeMedicines: boolean;
    canOrderLabTests: boolean;
    canRecordDiagnoses: boolean;
    canWriteClinicalNotes: boolean;
  };
  otherQualificationRequiresFreeTextAndAdminApproval: boolean;
}

const NO_UNAPPROVED_CAPABILITIES = {
  canOrderLabTests: false,
  canRecordDiagnoses: false,
  canWriteClinicalNotes: false,
};

export const PRACTITIONER_REFERENCE_PROPOSALS: PractitionerReferenceProposal[] = [
  {
    code: 'medical_doctor',
    display: 'Medical doctor',
    acceptableQualifications: ['MBBS', 'MD', 'MS'],
    requiredQualificationAnyOf: ['MBBS'],
    specializations: ['General Medicine'],
    proposedCapabilities: {
      canPrescribeMedicines: true,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'specialist_doctor',
    display: 'Specialist doctor',
    acceptableQualifications: ['MBBS', 'FCPS', 'MCPS', 'MD', 'MS', 'MRCP', 'FRCS'],
    requiredQualificationAnyOf: ['FCPS', 'MCPS', 'MD', 'MS', 'MRCP', 'FRCS'],
    specializations: [
      'Cardiology',
      'Paediatrics',
      'Gynaecology and Obstetrics',
      'Dermatology',
      'Psychiatry',
    ],
    proposedCapabilities: {
      canPrescribeMedicines: true,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'dental_surgeon',
    display: 'Dental surgeon',
    acceptableQualifications: [
      'BDS',
      'FCPS (Oral & Maxillofacial Surgery)',
      'FCPS (Operative Dentistry)',
      'FCPS (Orthodontics)',
      'FCPS (Prosthodontics)',
    ],
    requiredQualifications: ['BDS'],
    acceptablePostgraduateQualifications: [
      'FCPS (Oral & Maxillofacial Surgery)',
      'FCPS (Operative Dentistry)',
      'FCPS (Orthodontics)',
      'FCPS (Prosthodontics)',
    ],
    specializations: ['Dentistry'],
    proposedCapabilities: {
      canPrescribeMedicines: true,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'clinical_psychologist',
    display: 'Clinical psychologist',
    acceptableQualifications: ['MS Clinical Psychology'],
    specializations: ['Clinical Psychology'],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'physiotherapist',
    display: 'Physiotherapist',
    acceptableQualifications: ['DPT'],
    specializations: ['Physiotherapy'],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'nutritionist',
    display: 'Nutritionist',
    acceptableQualifications: ['Other'],
    specializations: ['Nutrition'],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'nurse',
    display: 'Nurse',
    acceptableQualifications: ['BS Nursing'],
    requiredQualifications: ['BS Nursing'],
    specializations: ['Nursing'],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'pharmacist',
    display: 'Pharmacist',
    acceptableQualifications: ['Pharm-D'],
    requiredQualifications: ['Pharm-D'],
    specializations: ['Pharmacy'],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
];

export const QUALIFICATION_REFERENCE_PROPOSALS = [
  'MBBS',
  'BDS',
  'FCPS',
  'MCPS',
  'MD',
  'MS',
  'MRCP',
  'FRCS',
  'DPT',
  'Pharm-D',
  'BS Nursing',
  'MS Clinical Psychology',
  'FCPS (Oral & Maxillofacial Surgery)',
  'FCPS (Operative Dentistry)',
  'FCPS (Orthodontics)',
  'FCPS (Prosthodontics)',
  'Other',
] as const;

export const SPECIALIZATION_REFERENCE_PROPOSALS = [
  'General Medicine',
  'Cardiology',
  'Paediatrics',
  'Gynaecology and Obstetrics',
  'Dermatology',
  'Psychiatry',
  'Dentistry',
  'Physiotherapy',
  'Clinical Psychology',
  'Nutrition',
  'Nursing',
  'Pharmacy',
  'Other',
] as const;

export const VITAL_RANGE_PROPOSALS = {
  systolic: { min: 50, max: 260, unit: 'mmHg', unitCode: 'mm[Hg]' },
  diastolic: { min: 30, max: 160, unit: 'mmHg', unitCode: 'mm[Hg]' },
  pulse: { min: 25, max: 250, unit: '/min', unitCode: '/min' },
  temperature: { min: 30, max: 45, unit: 'Cel', unitCode: 'Cel' },
  oxygenSaturation: { min: 50, max: 100, unit: '%', unitCode: '%' },
  glucose: { min: 20, max: 600, unit: 'mg/dL', unitCode: 'mg/dL' },
  weight: { min: 0.5, max: 400, unit: 'kg', unitCode: 'kg' },
  height: { min: 30, max: 250, unit: 'cm', unitCode: 'cm' },
} as const;
