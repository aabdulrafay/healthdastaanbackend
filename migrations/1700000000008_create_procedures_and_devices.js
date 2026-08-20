/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // procedures
  pgm.createTable('procedures', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    code: { type: 'varchar', nullable: true },
    display_name: { type: 'varchar', notNull: true },
    status: { type: 'varchar', default: 'completed' },
    performed_date: { type: 'date', nullable: true },
    performer_id: { type: 'uuid', references: 'practitioners', onDelete: 'SET NULL', nullable: true },
    encounter_id: { type: 'uuid', references: 'encounters', onDelete: 'SET NULL', nullable: true },
    note: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('procedures', 'patient_id');

  // devices
  pgm.createTable('devices', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    device_type: { type: 'varchar', notNull: true }, // glucometer | bp_monitor | pulse_oximeter | cgm | smartwatch
    manufacturer: { type: 'varchar', nullable: true },
    model: { type: 'varchar', nullable: true },
    bluetooth_mac_address: { type: 'varchar', nullable: true },
    paired_at: { type: 'timestamp', default: pgm.func('NOW()') },
    status: { type: 'varchar', default: 'active' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('devices', 'patient_id');

  // device_use_statements
  pgm.createTable('device_use_statements', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    device_id: { type: 'uuid', notNull: true, references: 'devices', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'active' },
    sync_timestamp: { type: 'timestamp', default: pgm.func('NOW()') },
    note: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('device_use_statements', 'patient_id');

  // document_references
  pgm.createTable('document_references', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    doc_type: { type: 'varchar', notNull: true }, // prescription | lab_report | scan
    title: { type: 'varchar', notNull: true },
    content_url: { type: 'varchar', nullable: true },
    mime_type: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'current' },
    ocr_status: { type: 'varchar', default: 'pending' }, // pending | extracted | confirmed | discarded
    ocr_extracted_data: { type: 'jsonb', default: '{}' },
    indexed_at: { type: 'timestamp', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('document_references', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('document_references');
  pgm.dropTable('device_use_statements');
  pgm.dropTable('devices');
  pgm.dropTable('procedures');
};
