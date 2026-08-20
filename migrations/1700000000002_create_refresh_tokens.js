/* eslint-disable camelcase */

exports.shorthands = undefined;

exports.up = (pgm) => {
  pgm.createTable('refresh_tokens', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    user_id: {
      type: 'uuid',
      notNull: true,
      references: 'users',
      onDelete: 'CASCADE',
    },
    token_hash: {
      type: 'varchar',
      notNull: true,
    },
    device_info: {
      type: 'text',
      nullable: true,
    },
    expires_at: {
      type: 'timestamp',
      notNull: true,
    },
    revoked: {
      type: 'boolean',
      notNull: true,
      default: false,
    },
    created_at: {
      type: 'timestamp',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.createIndex('refresh_tokens', 'user_id', { name: 'idx_refresh_tokens_user_id' });
  pgm.createIndex('refresh_tokens', 'token_hash', { name: 'idx_refresh_tokens_token_hash' });
};

exports.down = (pgm) => {
  pgm.dropTable('refresh_tokens');
};
