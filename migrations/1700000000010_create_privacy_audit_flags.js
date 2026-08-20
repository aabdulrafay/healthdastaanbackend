/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // consents
  pgm.createTable('consents', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    scope: { type: 'varchar', notNull: true }, // data-sharing | adr | mental-health
    grantee_org_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    grantee_person_id: { type: 'uuid', references: 'related_persons', onDelete: 'SET NULL', nullable: true },
    data_categories: { type: 'text[]', default: '{}' },
    status: { type: 'varchar', default: 'active' }, // active | revoked
    start_date: { type: 'date', default: pgm.func('CURRENT_DATE') },
    end_date: { type: 'date', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('consents', 'patient_id');
  pgm.createIndex('consents', 'scope');

  // audit_log (append-only)
  pgm.createTable('audit_log', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', references: 'patients', onDelete: 'SET NULL', nullable: true },
    fhir_id: { type: 'varchar', nullable: true },
    actor_type: { type: 'varchar', notNull: true }, // doctor | patient | system
    actor_id: { type: 'uuid', nullable: true },
    action: { type: 'varchar', notNull: true }, // read | write | emergency_access
    resource_type: { type: 'varchar', nullable: true },
    resource_id: { type: 'uuid', nullable: true },
    justification: { type: 'text', nullable: true },
    ip_address: { type: 'varchar(45)', nullable: true },
    occurred_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('audit_log', 'patient_id');

  // flags (ICE Card + Crisis/Safety Plan)
  pgm.createTable('flags', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    category: { type: 'varchar', notNull: true }, // ice_card | crisis_safety_plan
    status: { type: 'varchar', default: 'active' },
    detail: { type: 'jsonb', default: '{}' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    updated_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('flags', 'patient_id');

  // coverage (insurance)
  pgm.createTable('coverage', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    payor_org_id: { type: 'uuid', references: 'organizations', onDelete: 'SET NULL', nullable: true },
    plan_name: { type: 'varchar', nullable: true },
    member_id: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'active' },
    period_start: { type: 'date', nullable: true },
    period_end: { type: 'date', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('coverage', 'patient_id');

  // care_plans
  pgm.createTable('care_plans', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    category: { type: 'varchar', notNull: true }, // diabetes_management | recovery | crisis_safety
    title: { type: 'varchar', notNull: true },
    author_type: { type: 'varchar', default: 'doctor' }, // doctor | patient
    author_id: { type: 'uuid', nullable: true },
    status: { type: 'varchar', default: 'active' },
    start_date: { type: 'date', default: pgm.func('CURRENT_DATE') },
    end_date: { type: 'date', nullable: true },
    description: { type: 'text', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('care_plans', 'patient_id');

  // goals
  pgm.createTable('goals', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    care_plan_id: { type: 'uuid', references: 'care_plans', onDelete: 'SET NULL', nullable: true },
    fhir_id: { type: 'varchar', nullable: true },
    description: { type: 'varchar', notNull: true },
    target_value: { type: 'numeric', nullable: true },
    target_unit: { type: 'varchar', nullable: true },
    source: { type: 'varchar', default: 'doctor' }, // doctor | patient
    status: { type: 'varchar', default: 'active' }, // active | achieved | cancelled
    due_date: { type: 'date', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('goals', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('goals');
  pgm.dropTable('care_plans');
  pgm.dropTable('coverage');
  pgm.dropTable('flags');
  pgm.dropTable('audit_log');
  pgm.dropTable('consents');
};
