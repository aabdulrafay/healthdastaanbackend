export interface PractitionerReferenceProposal {
  code: string;
  display: string;
  active?: boolean;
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
    code: 'psychiatrist',
    display: 'Psychiatrist',
    active: true,
    acceptableQualifications: [
      'MBBS',
      'FCPS Psychiatry',
      'MD Psychiatry',
      'MCPS Psychiatry',
      'MRCPsych',
    ],
    requiredQualificationAnyOf: ['MBBS'],
    acceptablePostgraduateQualifications: [
      'FCPS Psychiatry',
      'MD Psychiatry',
      'MCPS Psychiatry',
      'MRCPsych',
    ],
    specializations: [
      'General Psychiatry',
      'Child and Adolescent Psychiatry',
      'Addiction Psychiatry',
    ],
    proposedCapabilities: {
      canPrescribeMedicines: true,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'clinical_psychologist',
    display: 'Clinical Psychologist',
    active: true,
    acceptableQualifications: [
      'MS/MPhil Clinical Psychology',
      'PhD Clinical Psychology',
      'ADCP',
    ],
    specializations: [
      'Adult Psychology',
      'Child Psychology',
      'Psychotherapy (CBT and others)',
    ],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'counselor',
    display: 'Counselor',
    active: true,
    acceptableQualifications: [
      'BS/MS Psychology',
      'Diploma in Counseling',
      'MS in Counseling',
    ],
    specializations: [
      'Student Counseling',
      'Family and Couples Counseling',
      'Career Counseling',
    ],
    proposedCapabilities: {
      canPrescribeMedicines: false,
      ...NO_UNAPPROVED_CAPABILITIES,
    },
    otherQualificationRequiresFreeTextAndAdminApproval: true,
  },
  {
    code: 'medical_doctor',
    display: 'Medical doctor',
    active: false,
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
    active: false,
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
    active: false,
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
    code: 'physiotherapist',
    display: 'Physiotherapist',
    active: false,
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
    active: false,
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
    active: false,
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
    active: false,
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
  'FCPS Psychiatry',
  'MD Psychiatry',
  'MCPS Psychiatry',
  'MRCPsych',
  'MS/MPhil Clinical Psychology',
  'PhD Clinical Psychology',
  'ADCP',
  'BS/MS Psychology',
  'Diploma in Counseling',
  'MS in Counseling',
  'Other',
] as const;

export const SPECIALIZATION_REFERENCE_PROPOSALS = [
  'General Psychiatry',
  'Child and Adolescent Psychiatry',
  'Addiction Psychiatry',
  'Adult Psychology',
  'Child Psychology',
  'Psychotherapy (CBT and others)',
  'Student Counseling',
  'Family and Couples Counseling',
  'Career Counseling',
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
