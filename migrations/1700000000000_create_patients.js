/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // Ensure pgcrypto extension is available for gen_random_uuid() compatibility
  pgm.createExtension('pgcrypto', { ifNotExists: true });

  pgm.createTable('patients', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    app_patient_id: {
      type: 'uuid',
      notNull: true,
      unique: true,
      default: pgm.func('gen_random_uuid()'),
    },
    national_id: {
      type: 'varchar(20)',
      notNull: true,
      unique: true,
    },
    fhir_id: {
      type: 'varchar',
      nullable: true,
    },
    first_name: {
      type: 'varchar',
      nullable: true,
    },
    last_name: {
      type: 'varchar',
      nullable: true,
    },
    date_of_birth: {
      type: 'date',
      nullable: true,
    },
    gender: {
      type: 'varchar(10)',
      nullable: true,
    },
    phone: {
      type: 'varchar(20)',
      nullable: true,
    },
    email: {
      type: 'varchar',
      nullable: true,
    },
    address: {
      type: 'text',
      nullable: true,
    },
    registration_type: {
      type: 'varchar',
      check: "registration_type IN ('app_only', 'hospital_linked')",
      nullable: true,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    updated_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.createIndex('patients', 'national_id', { name: 'idx_patients_national_id' });
  pgm.createIndex('patients', 'fhir_id', { name: 'idx_patients_fhir_id' });
};

exports.down = (pgm) => {
  pgm.dropTable('patients');
};
