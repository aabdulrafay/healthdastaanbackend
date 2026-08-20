/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('users', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    patient_id: {
      type: 'uuid',
      references: 'patients',
      onDelete: 'SET NULL',
      nullable: true,
    },
    phone: {
      type: 'varchar(20)',
      notNull: true,
      unique: true,
    },
    email: {
      type: 'varchar',
      unique: true,
      nullable: true,
    },
    password_hash: {
      type: 'varchar',
      notNull: true,
    },
    phone_verified: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    phone_verified_at: {
      type: 'timestamp',
      nullable: true,
    },
    email_verified: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    email_verified_at: {
      type: 'timestamp',
      nullable: true,
    },
    biometric_enabled: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    two_factor_enabled: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    last_login_at: {
      type: 'timestamp',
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

  pgm.createIndex('users', 'patient_id', { name: 'idx_users_patient_id' });
};

exports.down = (pgm) => {
  pgm.dropTable('users');
};
