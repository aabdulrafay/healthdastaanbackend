/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.addColumns('patients', {
    fhir_id: {
      type: 'varchar(255)',
      unique: true,
      nullable: true,
    },
    resource: {
      type: 'jsonb',
      notNull: true,
      default: '{}',
    },
    fhir_last_updated_at: {
      type: 'timestamp with time zone',
      nullable: true,
    },
    updated_at: {
      type: 'timestamp with time zone',
      notNull: true,
      default: pgm.func('current_timestamp'),
    },
  });

  pgm.createTable('fhir_resources', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    resource_type: {
      type: 'varchar(100)',
      notNull: true,
    },
    fhir_id: {
      type: 'varchar(255)',
      notNull: true,
    },
    patient_id: {
      type: 'uuid',
      references: 'patients',
      onDelete: 'SET NULL',
      nullable: true,
    },
    version_id: {
      type: 'varchar(255)',
      nullable: true,
    },
    last_updated_at: {
      type: 'timestamp with time zone',
      nullable: true,
    },
    resource: {
      type: 'jsonb',
      notNull: true,
    },
    created_at: {
      type: 'timestamp with time zone',
      notNull: true,
      default: pgm.func('current_timestamp'),
    },
    updated_at: {
      type: 'timestamp with time zone',
      notNull: true,
      default: pgm.func('current_timestamp'),
    },
  });

  pgm.addConstraint('fhir_resources', 'fhir_resources_type_id_unique', {
    unique: ['resource_type', 'fhir_id'],
  });
  pgm.createIndex('fhir_resources', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('fhir_resources');
  pgm.dropColumns('patients', ['fhir_id', 'resource', 'fhir_last_updated_at', 'updated_at']);
};