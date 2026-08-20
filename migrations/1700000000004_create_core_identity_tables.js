/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // patient_identity_links (MPI mapping)
  pgm.createTable('patient_identity_links', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    app_patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    hospital_patient_fhir_id: { type: 'varchar', notNull: true },
    source_organization_id: { type: 'uuid', nullable: true },
    linked_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    match_method: { type: 'varchar', check: "match_method IN ('cnic_exact', 'manual_verification')", default: 'cnic_exact' },
  });
  pgm.createIndex('patient_identity_links', 'app_patient_id');

  // related_persons (emergency contacts & family)
  pgm.createTable('related_persons', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    name: { type: 'varchar', notNull: true },
    relationship_code: { type: 'varchar', nullable: true },
    phone: { type: 'varchar(20)', nullable: true },
    email: { type: 'varchar', nullable: true },
    is_emergency_contact: { type: 'boolean', notNull: true, default: false },
    priority_order: { type: 'integer', default: 1 },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('related_persons', 'patient_id');

  // family_member_history
  pgm.createTable('family_member_history', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    relative_name: { type: 'varchar', nullable: true },
    relationship_code: { type: 'varchar', nullable: true },
    condition_code: { type: 'varchar', nullable: true },
    condition_display: { type: 'varchar', nullable: true },
    onset_age: { type: 'integer', nullable: true },
    deceased: { type: 'boolean', default: false },
    note: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('family_member_history', 'patient_id');

  // person_accounts (caregiver / family access)
  pgm.createTable('person_accounts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    person_fhir_id: { type: 'varchar', nullable: true },
    user_id: { type: 'uuid', notNull: true, references: 'users', onDelete: 'CASCADE' },
    linked_patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    role: { type: 'varchar', check: "role IN ('self', 'caregiver', 'parent', 'guardian')", default: 'self' },
    permission_level: { type: 'varchar', check: "permission_level IN ('view_only', 'manage')", default: 'manage' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('person_accounts', 'user_id');
  pgm.createIndex('person_accounts', 'linked_patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('person_accounts');
  pgm.dropTable('family_member_history');
  pgm.dropTable('related_persons');
  pgm.dropTable('patient_identity_links');
};
