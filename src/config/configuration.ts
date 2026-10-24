import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  appName: process.env.APP_NAME || 'HealthDastaanBackend',
  appVersion: process.env.APP_VERSION || '1.0.0',
  database: {
    url: process.env.DATABASE_URL,
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiration: process.env.JWT_ACCESS_EXPIRATION || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiration: process.env.JWT_REFRESH_EXPIRATION || '7d',
  },
  security: {
    cnicHmacSecret: process.env.CNIC_HMAC_SECRET,
    corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim()),
    throttleTtl: parseInt(process.env.THROTTLE_TTL || '60', 10),
    throttleLimit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
  minio: {
    endpoint: process.env.MINIO_ENDPOINT || 'localhost',
    port: parseInt(process.env.MINIO_PORT || '9000', 10),
    rootUser: process.env.MINIO_ROOT_USER,
    rootPassword: process.env.MINIO_ROOT_PASSWORD,
    bucketName: process.env.MINIO_BUCKET_NAME || 'healthdastaan-docs',
    useSsl: process.env.MINIO_USE_SSL === 'true',
  },
  aiService: {
    url: process.env.AI_SERVICE_URL || 'http://localhost:8000',
    llmModel: process.env.LLM_MODEL || 'llama3.2',
    embeddingModel: process.env.EMBEDDING_MODEL || 'nomic-embed-text',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://ollama:11434',
  },
  defaults: {
    locale: process.env.DEFAULT_LOCALE || 'en-PK',
    timezone: process.env.DEFAULT_TIMEZONE || 'Asia/Karachi',
  },
}));
