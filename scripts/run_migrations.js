require('dotenv/config');
const { execSync } = require('child_process');

let databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || (databaseUrl.includes('railway.internal') && process.env.DATABASE_PUBLIC_URL)) {
  databaseUrl = process.env.DATABASE_PUBLIC_URL;
}

const command = process.argv[2] === 'down' ? 'npx node-pg-migrate down' : 'npx node-pg-migrate up';

console.log(`Executing migration with database URL: ${databaseUrl ? databaseUrl.replace(/:[^:@]+@/, ':****@') : 'none'}`);
try {
  execSync(command, {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
    stdio: 'inherit',
  });
} catch (err) {
  process.exit(1);
}
