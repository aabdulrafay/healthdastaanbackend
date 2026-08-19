const { Pool } = require('pg');

let databaseUrl = process.env.DATABASE_URL;

// Fallback to DATABASE_PUBLIC_URL when executing locally outside Railway internal network
if (!databaseUrl || (databaseUrl.includes('railway.internal') && process.env.DATABASE_PUBLIC_URL && process.env.NODE_ENV !== 'production')) {
  databaseUrl = process.env.DATABASE_PUBLIC_URL;
}

if (!databaseUrl) {
  console.warn('Warning: Neither DATABASE_URL nor DATABASE_PUBLIC_URL is defined in environment variables.');
}

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle PostgreSQL pool client', err);
});

module.exports = pool;
