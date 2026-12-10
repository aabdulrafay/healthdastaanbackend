import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  env: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '3000', 10),
  appName: process.env.APP_NAME || 'HealthDastaanBackend',
  appVersion: process.env.APP_VERSION || '1.0.0',
  enableSwagger:
    process.env.ENABLE_SWAGGER === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.ENABLE_SWAGGER !== 'false'),
  database: {
    url: process.env.DATABASE_URL,
    directUrl: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    appUrl: process.env.DATABASE_URL_APP,
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiration: process.env.JWT_ACCESS_EXPIRATION || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiration: process.env.JWT_REFRESH_EXPIRATION || '7d',
  },
  sessions: {
    adminIdleMinutes: Number(process.env.ADMIN_IDLE_TIMEOUT_MINUTES || 15),
    adminMaxHours: Number(process.env.ADMIN_SESSION_MAX_HOURS || 8),
    portalIdleMinutes: Number(process.env.PORTAL_IDLE_TIMEOUT_MINUTES || 30),
  },
  security: {
    cnicHmacSecret: process.env.CNIC_HMAC_SECRET,
    cnicEncryptionKey: process.env.CNIC_ENCRYPTION_KEY,
    corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim()),
    throttleTtl: parseInt(process.env.THROTTLE_TTL || '60', 10),
    throttleLimit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
  storage: {
    endpoint: process.env.S3_ENDPOINT || process.env.MINIO_ENDPOINT || 'localhost',
    region: process.env.S3_REGION || 'auto',
    bucketName: process.env.S3_BUCKET_NAME || process.env.MINIO_BUCKET_NAME || 'healthdastaan-docs',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || process.env.MINIO_ROOT_USER || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || process.env.MINIO_ROOT_PASSWORD || '',
    useSsl:
      process.env.S3_USE_SSL === 'true' ||
      process.env.MINIO_USE_SSL === 'true' ||
      !process.env.MINIO_ENDPOINT,
  },
  minio: {
    endpoint: process.env.MINIO_ENDPOINT || process.env.S3_ENDPOINT || 'localhost',
    port: parseInt(process.env.MINIO_PORT || '9000', 10),
    rootUser: process.env.MINIO_ROOT_USER || process.env.S3_ACCESS_KEY_ID,
    rootPassword: process.env.MINIO_ROOT_PASSWORD || process.env.S3_SECRET_ACCESS_KEY,
    bucketName: process.env.MINIO_BUCKET_NAME || process.env.S3_BUCKET_NAME || 'healthdastaan-docs',
    useSsl: process.env.MINIO_USE_SSL === 'true' || process.env.S3_USE_SSL === 'true',
  },
  aiService: {
    url: process.env.AI_SERVICE_URL || 'http://localhost:8000',
    llmModel: process.env.LLM_MODEL || 'llama3.2',
    embeddingModel: process.env.EMBEDDING_MODEL || 'nomic-embed-text',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://ollama:11434',
  },
  fhir: {
    hapiBaseUrl: process.env.HAPI_FHIR_BASE_URL || 'https://fhir.healthdastaan.com',
    username: process.env.HAPI_FHIR_USERNAME,
    password: process.env.HAPI_FHIR_PASSWORD,
    apiKey: process.env.HAPI_FHIR_API_KEY,
  },
  email: {
    apiKey: process.env.EMAIL_API_KEY,
    from: process.env.EMAIL_FROM || 'HealthDastaan <noreply@healthdastaan.com>',
    frontendUrl: process.env.FRONTEND_URL || 'https://healthdastaan.com',
  },
  sms: {
    providerUrl: process.env.SMS_PROVIDER_URL || '',
    providerApiKey: process.env.SMS_PROVIDER_API_KEY || '',
  },
  otpConsole: {
    enabled: process.env.OTP_CONSOLE_ENABLED === 'true',
    until: process.env.OTP_CONSOLE_UNTIL?.trim() || undefined,
  },
  defaults: {
    locale: process.env.DEFAULT_LOCALE || 'en-PK',
    timezone: process.env.DEFAULT_TIMEZONE || 'Asia/Karachi',
  },
  recordEditWindowHours: parseInt(process.env.RECORD_EDIT_WINDOW_HOURS || '24', 10),
}));
