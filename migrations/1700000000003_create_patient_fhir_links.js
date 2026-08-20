/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('patient_fhir_links', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    patient_id: {
      type: 'uuid',
      notNull: true,
      references: 'patients',
      onDelete: 'CASCADE',
    },
    fhir_id: {
      type: 'varchar',
      notNull: true,
    },
    source_updated_at: {
      type: 'timestamp',
      nullable: true,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.createIndex('patient_fhir_links', 'patient_id', { name: 'idx_patient_fhir_links_patient_id' });
};

exports.down = (pgm) => {
  pgm.dropTable('patient_fhir_links');
};
