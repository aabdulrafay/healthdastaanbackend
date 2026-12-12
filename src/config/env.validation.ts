import { z } from 'zod';
import { isValidIsoDateInput } from '../common/utils/otp-console.util';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  APP_NAME: z.string().default('HealthDastaanBackend'),
  APP_VERSION: z.string().default('1.0.0'),
  ENABLE_SWAGGER: z.string().optional(),

  // Database (PostgreSQL / Neon)
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_URL_UNPOOLED: z.string().optional(),
  DATABASE_URL_APP: z.string().optional(),
  POSTGRES_USER: z.string().optional(),
  POSTGRES_PASSWORD: z.string().optional(),
  POSTGRES_DB: z.string().optional(),
  POSTGRES_HOST: z.string().optional(),
  POSTGRES_PORT: z.coerce.number().optional(),

  // Secrets & Security
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRATION: z.string().default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_REFRESH_EXPIRATION: z.string().default('7d'),
  CNIC_HMAC_SECRET: z.string().min(16, 'CNIC_HMAC_SECRET must be at least 16 characters'),
  CNIC_ENCRYPTION_KEY: z
    .string()
    .refine(
      (val) => {
        const isHex64 = val.length === 64 && /^[0-9a-fA-F]+$/.test(val);
        const is32Bytes = Buffer.byteLength(val, 'utf8') === 32;
        return isHex64 || is32Bytes;
      },
      {
        message:
          'CNIC_ENCRYPTION_KEY must be exactly 32 bytes (either a 32-character UTF-8 string or a 64-character hex string)',
      },
    ),

  // CORS & Throttler
  CORS_ALLOWED_ORIGINS: z.string().default('').refine((value) =>
    value.split(',').map((origin) => origin.trim()).filter(Boolean).every((origin) => {
      try {
        const url = new URL(origin);
        return ['http:', 'https:'].includes(url.protocol) && url.origin === origin && !url.hostname.includes('*');
      } catch {
        return false;
      }
    }), 'CORS_ALLOWED_ORIGINS must contain exact HTTP or HTTPS origins'),
  THROTTLE_TTL: z.coerce.number().default(60),
  THROTTLE_LIMIT: z.coerce.number().default(100),

  // Object Storage (Cloudflare R2 / S3 / MinIO)
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET_NAME: z.string().default('healthdastaan-docs'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_USE_SSL: z.preprocess((val) => val === true || val === 'true', z.boolean()).default(true),

  MINIO_ENDPOINT: z.string().optional().default('localhost'),
  MINIO_PORT: z.coerce.number().optional().default(9000),
  MINIO_CONSOLE_PORT: z.coerce.number().optional().default(9001),
  MINIO_ROOT_USER: z.string().optional(),
  MINIO_ROOT_PASSWORD: z.string().optional(),
  MINIO_BUCKET_NAME: z.string().optional().default('healthdastaan-docs'),
  MINIO_USE_SSL: z
    .preprocess((val) => val === true || val === 'true', z.boolean())
    .optional()
    .default(false),

  // Python AI Service
  AI_SERVICE_URL: z.string().url('AI_SERVICE_URL must be a valid URL'),
  LLM_MODEL: z.string().default('llama3.2'),
  EMBEDDING_MODEL: z.string().default('nomic-embed-text'),
  OLLAMA_BASE_URL: z.string().default('http://ollama:11434'),

  // HAPI FHIR Server Integration
  HAPI_FHIR_BASE_URL: z.string().url().default('https://fhir.healthdastaan.com'),
  HAPI_FHIR_USERNAME: z.string().optional(),
  HAPI_FHIR_PASSWORD: z.string().optional(),
  HAPI_FHIR_API_KEY: z.string().optional(),

  // Transactional Email Service (Resend)
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_API_URL: z.url({ protocol: /^https?$/ }).default('https://api.resend.com/emails'),
  EMAIL_FROM: z.string().default('HealthDastaan <noreply@healthdastaan.com>'),
  FRONTEND_URL: z.string().default('https://healthdastaan.com'),

  // SMS Provider & Temporary Console OTP Testing Switch
  SMS_PROVIDER_URL: z.string().optional(),
  SMS_PROVIDER_API_KEY: z.string().optional(),
  OTP_CONSOLE_ENABLED: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.enum(['true', 'false']).optional().default('false'),
  ),
  OTP_CONSOLE_UNTIL: z.preprocess(
    (val) =>
      typeof val === 'string' && val.trim() === ''
        ? undefined
        : typeof val === 'string'
          ? val.trim()
          : val,
    z
      .string()
      .refine(isValidIsoDateInput, {
        message: 'OTP_CONSOLE_UNTIL must be a valid ISO date (e.g. 2026-12-31)',
      })
      .optional(),
  ),

  // Idle Session & Portal Timeout (B2 / CR-02-04)
  ADMIN_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).default(15),
  ADMIN_SESSION_MAX_HOURS: z.coerce.number().int().min(1).default(8),
  PORTAL_IDLE_TIMEOUT_MINUTES: z.coerce.number().int().min(1).default(30),

  PAYMENT_PROVIDER: z.enum(['mock']).default('mock'),
  PAYMENT_HOLD_MINUTES: z.coerce.number().int().min(1).default(10),
  PAYMENT_WEBHOOK_SECRET: z.preprocess(
    (value) => typeof value === 'string' && !value.trim() ? undefined : value,
    z.string().min(32).optional(),
  ),

  // Regional Defaults
  DEFAULT_LOCALE: z.string().default('en-PK'),
  DEFAULT_TIMEZONE: z.string().default('Asia/Karachi'),
  RECORD_EDIT_WINDOW_HOURS: z.coerce.number().int().min(0).default(24),
}).refine((data) => data.CNIC_ENCRYPTION_KEY !== data.CNIC_HMAC_SECRET, {
  message: 'CNIC_ENCRYPTION_KEY and CNIC_HMAC_SECRET must not reuse the same key',
  path: ['CNIC_ENCRYPTION_KEY'],
}).refine(
  (data) => data.NODE_ENV !== 'production' || Boolean(data.DATABASE_URL_APP?.trim()),
  {
    message: 'DATABASE_URL_APP is required when NODE_ENV is production',
    path: ['DATABASE_URL_APP'],
  },
);

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const errors = result.error.issues
      .map((err) => `${err.path.join('.')}: ${err.message}`)
      .join('\n');
    throw new Error(`Environment validation failed. The app refused to start:\n${errors}`);
  }
  return result.data;
}
