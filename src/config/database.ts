// @ts-ignore
import pool from '../db/pool';

export { pool };

export async function checkDatabaseConnection(): Promise<void> {
  const result = await pool.query<{ now: Date }>('SELECT NOW() AS now');
  console.log('Connected to PostgreSQL. Server time:', result.rows[0].now);
}