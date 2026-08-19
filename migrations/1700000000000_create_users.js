/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // Ensure pgcrypto extension is available for gen_random_uuid() compatibility
  pgm.createExtension('pgcrypto', { ifNotExists: true });

  // Create stub patients table if not present so FK constraint doesn't fail
  pgm.createTable(
    'patients',
    {
      id: {
        type: 'uuid',
        primaryKey: true,
        default: pgm.func('gen_random_uuid()'),
      },
      created_at: {
        type: 'timestamp',
        notNull: true,
        default: pgm.func('current_timestamp'),
      },
    },
    { ifNotExists: true }
  );

  // Exact users table schema as specified in prompt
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
      type: 'varchar(255)',
      notNull: true,
      unique: true,
    },
    email: {
      type: 'varchar(255)',
      notNull: true,
    },
    password_hash: {
      type: 'varchar(255)',
      notNull: true,
    },
    otp_verified: {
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
      default: pgm.func('current_timestamp'),
    },
  });

  pgm.createIndex('users', 'phone');
  pgm.createIndex('users', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('users');
};
