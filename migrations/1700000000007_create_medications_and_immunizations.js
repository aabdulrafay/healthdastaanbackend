/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // conditions (diagnoses)
  pgm.createTable('conditions', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    code: { type: 'varchar', nullable: true },
    display_name: { type: 'varchar', notNull: true },
    clinical_status: { type: 'varchar', default: 'active' }, // active | remission | resolved
    verification_status: { type: 'varchar', default: 'confirmed' }, // confirmed | provisional
    onset_date: { type: 'date', nullable: true },
    recorded_date: { type: 'date', default: pgm.func('CURRENT_DATE') },
    note: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('conditions', 'patient_id');

  // allergies
  pgm.createTable('allergies', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    substance_code: { type: 'varchar', nullable: true },
    substance_display: { type: 'varchar', notNull: true },
    category: { type: 'varchar', nullable: true }, // food | medication | environment
    criticality: { type: 'varchar', nullable: true }, // low | high | unable-to-assess
    reaction_manifestation: { type: 'text', nullable: true },
    clinical_status: { type: 'varchar', default: 'active' }, // active | resolved
    recorded_date: { type: 'date', default: pgm.func('CURRENT_DATE') },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('allergies', 'patient_id');

  // medication_requests (prescriptions)
  pgm.createTable('medication_requests', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    medication_code: { type: 'varchar', nullable: true },
    medication_display: { type: 'varchar', notNull: true },
    dosage_text: { type: 'varchar', nullable: true },
    frequency: { type: 'varchar', nullable: true },
    route: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'active' }, // active | completed | cancelled
    prescriber_id: { type: 'uuid', references: 'practitioners', onDelete: 'SET NULL', nullable: true },
    authored_on: { type: 'date', default: pgm.func('CURRENT_DATE') },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('medication_requests', 'patient_id');

  // medication_statements (dose administration logs)
  pgm.createTable('medication_statements', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    medication_request_id: { type: 'uuid', references: 'medication_requests', onDelete: 'SET NULL', nullable: true },
    fhir_id: { type: 'varchar', nullable: true },
    taken_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    status: { type: 'varchar', check: "status IN ('taken', 'missed', 'dismissed')", default: 'taken' },
    dose_given: { type: 'varchar', nullable: true },
    note: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('medication_statements', 'patient_id');

  // immunizations
  pgm.createTable('immunizations', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    vaccine_code: { type: 'varchar', nullable: true },
    vaccine_display: { type: 'varchar', notNull: true },
    occurrence_date: { type: 'date', notNull: true },
    dose_number: { type: 'integer', default: 1 },
    lot_number: { type: 'varchar', nullable: true },
    performer_org_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    status: { type: 'varchar', default: 'completed' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('immunizations', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('immunizations');
  pgm.dropTable('medication_statements');
  pgm.dropTable('medication_requests');
  pgm.dropTable('allergies');
  pgm.dropTable('conditions');
};
