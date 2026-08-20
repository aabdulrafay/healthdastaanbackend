/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // encounters
  pgm.createTable('encounters', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    organization_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    practitioner_id: { type: 'uuid', references: 'practitioners', onDelete: 'SET NULL', nullable: true },
    encounter_type: { type: 'varchar', nullable: true },
    started_at: { type: 'timestamp', nullable: true },
    ended_at: { type: 'timestamp', nullable: true },
    status: { type: 'varchar', default: 'finished' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('encounters', 'patient_id');

  // appointments
  pgm.createTable('appointments', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    practitioner_id: { type: 'uuid', references: 'practitioners', onDelete: 'SET NULL', nullable: true },
    organization_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    slot_start: { type: 'timestamp', notNull: true },
    slot_end: { type: 'timestamp', nullable: true },
    status: { type: 'varchar', check: "status IN ('pending', 'confirmed', 'rejected', 'cancelled')", default: 'pending' },
    booked_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('appointments', 'patient_id');

  // observations (general vitals, glucose, BP, HR, weight, mood tags, etc.)
  pgm.createTable('observations', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    category: { type: 'varchar', notNull: true }, // vital-signs | laboratory | survey | nutrition | social-history
    code: { type: 'varchar', notNull: true }, // LOINC code e.g. 8480-6
    display_name: { type: 'varchar', notNull: true },
    value_quantity: { type: 'numeric', nullable: true },
    value_unit: { type: 'varchar', nullable: true },
    value_string: { type: 'text', nullable: true },
    value_coded: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'final' },
    source: { type: 'varchar', default: 'manual_entry' }, // manual_entry | wearable_device | hospital_sync
    effective_datetime: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    encounter_id: { type: 'uuid', references: 'encounters', onDelete: 'SET NULL', nullable: true },
    device_id: { type: 'uuid', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('observations', 'patient_id');
  pgm.createIndex('observations', 'code');
  pgm.createIndex('observations', 'effective_datetime');

  // diagnostic_reports
  pgm.createTable('diagnostic_reports', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    code: { type: 'varchar', nullable: true },
    display_name: { type: 'varchar', notNull: true },
    status: { type: 'varchar', default: 'final' },
    issued_at: { type: 'timestamp', nullable: true },
    performer_org_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    conclusion: { type: 'text', nullable: true },
    document_reference_id: { type: 'uuid', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('diagnostic_reports', 'patient_id');

  // diagnostic_report_observations
  pgm.createTable('diagnostic_report_observations', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    diagnostic_report_id: { type: 'uuid', notNull: true, references: 'diagnostic_reports', onDelete: 'CASCADE' },
    observation_id: { type: 'uuid', notNull: true, references: 'observations', onDelete: 'CASCADE' },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('diagnostic_report_observations');
  pgm.dropTable('diagnostic_reports');
  pgm.dropTable('observations');
  pgm.dropTable('appointments');
  pgm.dropTable('encounters');
};
