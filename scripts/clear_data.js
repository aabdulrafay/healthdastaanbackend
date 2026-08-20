require('dotenv/config');

const { Client } = require('pg');

let databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || (databaseUrl.includes('railway.internal') && process.env.DATABASE_PUBLIC_URL && process.env.NODE_ENV !== 'production')) {
  databaseUrl = process.env.DATABASE_PUBLIC_URL;
}

if (!databaseUrl) {
  throw new Error('Neither DATABASE_URL nor DATABASE_PUBLIC_URL is defined.');
}

function quoteIdentifier(identifier) {
  return `"${identifier.replace(/"/g, '""')}"`;
}

async function clearData() {
  const client = new Client({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = current_schema()
         AND table_name <> $1
         AND table_type = $2
       ORDER BY table_name`,
      ['pgmigrations', 'BASE TABLE'],
    );

    const tables = result.rows.map(({ table_name: tableName }) => quoteIdentifier(tableName));
    if (tables.length > 0) {
      await client.query(`TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
    }

    await client.query('COMMIT');
    console.log(`Cleared data from ${tables.length} application tables; table definitions and migration history were preserved.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

clearData().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});