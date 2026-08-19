import { Pool } from 'pg';

const databaseUrl = process.env.DATABASE_PUBLIC_URL ?? process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL or DATABASE_PUBLIC_URL is required');
}

export const pool = new Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
});

export async function checkDatabaseConnection(): Promise<void> {
  const result = await pool.query<{ now: Date }>('SELECT NOW() AS now');
  console.log('Connected to PostgreSQL. Server time:', result.rows[0].now);
}

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL pool error:', error);
});