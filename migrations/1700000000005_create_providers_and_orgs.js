/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // practitioners
  pgm.createTable('practitioners', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    fhir_id: { type: 'varchar', nullable: true },
    first_name: { type: 'varchar', nullable: true },
    last_name: { type: 'varchar', nullable: true },
    specialty: { type: 'varchar', nullable: true },
    license_number: { type: 'varchar', nullable: true },
    phone: { type: 'varchar(20)', nullable: true },
    email: { type: 'varchar', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });

  // organizations
  pgm.createTable('organizations', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    fhir_id: { type: 'varchar', nullable: true },
    name: { type: 'varchar', notNull: true },
    type: { type: 'varchar', nullable: true },
    address: { type: 'text', nullable: true },
    phone: { type: 'varchar(20)', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });

  // practitioner_roles
  pgm.createTable('practitioner_roles', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    practitioner_id: { type: 'uuid', notNull: true, references: 'practitioners', onDelete: 'CASCADE' },
    organization_id: { type: 'uuid', notNull: true, references: 'organizations', onDelete: 'CASCADE' },
    role_code: { type: 'varchar', nullable: true },
    department: { type: 'varchar', nullable: true },
    active: { type: 'boolean', default: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });

  // care_teams
  pgm.createTable('care_teams', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    category: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'active' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('care_teams', 'patient_id');

  // care_team_members
  pgm.createTable('care_team_members', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    care_team_id: { type: 'uuid', notNull: true, references: 'care_teams', onDelete: 'CASCADE' },
    practitioner_id: { type: 'uuid', notNull: true, references: 'practitioners', onDelete: 'CASCADE' },
    role: { type: 'varchar', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
};

exports.down = (pgm) => {
  pgm.dropTable('care_team_members');
  pgm.dropTable('care_teams');
  pgm.dropTable('practitioner_roles');
  pgm.dropTable('organizations');
  pgm.dropTable('practitioners');
};
