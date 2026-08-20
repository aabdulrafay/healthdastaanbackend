/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  // notifications
  pgm.createTable('notifications', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    type: { type: 'varchar', notNull: true }, // lab_result | medication_reminder | appointment_update | new_records_linked
    title: { type: 'varchar', notNull: true },
    body: { type: 'text', notNull: true },
    related_resource_type: { type: 'varchar', nullable: true },
    related_resource_id: { type: 'uuid', nullable: true },
    is_read: { type: 'boolean', default: false },
    sent_at: { type: 'timestamp', default: pgm.func('NOW()') },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('notifications', 'patient_id');

  // reminders (FHIR Task)
  pgm.createTable('reminders', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    type: { type: 'varchar', notNull: true }, // medication | appointment | mood_checkin
    related_resource_id: { type: 'uuid', nullable: true },
    scheduled_time: { type: 'timestamp', notNull: true },
    repeat_rule: { type: 'varchar', nullable: true },
    status: { type: 'varchar', default: 'pending' }, // pending | completed | dismissed
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('reminders', 'patient_id');

  // alerts (FHIR DetectedIssue)
  pgm.createTable('alerts', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    category: { type: 'varchar', notNull: true }, // salt_intake_nudge | dka_risk | critical_vital_out_of_range
    severity: { type: 'varchar', default: 'moderate' }, // low | moderate | high
    triggered_by_observation_id: { type: 'uuid', references: 'observations', onDelete: 'SET NULL', nullable: true },
    message: { type: 'text', notNull: true },
    status: { type: 'varchar', default: 'active' }, // active | acknowledged | resolved
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('alerts', 'patient_id');

  // questionnaires (FHIR Questionnaire)
  pgm.createTable('questionnaires', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    fhir_id: { type: 'varchar', nullable: true },
    code: { type: 'varchar', notNull: true, unique: true }, // PHQ-9 | GAD-7
    title: { type: 'varchar', notNull: true },
    version: { type: 'varchar', default: '1.0' },
    item_definitions: { type: 'jsonb', notNull: true, default: '[]' },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });

  // questionnaire_responses (FHIR QuestionnaireResponse)
  pgm.createTable('questionnaire_responses', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    questionnaire_id: { type: 'uuid', notNull: true, references: 'questionnaires', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    answers: { type: 'jsonb', notNull: true, default: '{}' },
    total_score: { type: 'integer', notNull: true },
    status: { type: 'varchar', default: 'completed' },
    authored_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
    next_due_at: { type: 'timestamp', nullable: true },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('questionnaire_responses', 'patient_id');

  // messages (FHIR Communication)
  pgm.createTable('messages', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    patient_id: { type: 'uuid', notNull: true, references: 'patients', onDelete: 'CASCADE' },
    fhir_id: { type: 'varchar', nullable: true },
    sender_type: { type: 'varchar', notNull: true }, // patient | practitioner
    sender_id: { type: 'uuid', notNull: true },
    recipient_type: { type: 'varchar', notNull: true },
    recipient_id: { type: 'uuid', notNull: true },
    subject: { type: 'varchar', nullable: true },
    body: { type: 'text', notNull: true },
    status: { type: 'varchar', default: 'sent' }, // sent | delivered | read
    sent_at: { type: 'timestamp', default: pgm.func('NOW()') },
    created_at: { type: 'timestamp', notNull: true, default: pgm.func('NOW()') },
  });
  pgm.createIndex('messages', 'patient_id');
};

exports.down = (pgm) => {
  pgm.dropTable('messages');
  pgm.dropTable('questionnaire_responses');
  pgm.dropTable('questionnaires');
  pgm.dropTable('alerts');
  pgm.dropTable('reminders');
  pgm.dropTable('notifications');
};
