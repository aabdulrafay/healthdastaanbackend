import 'dotenv/config';

import app from './app';
import { checkDatabaseConnection } from './config/database';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 8081;
const HOST = '0.0.0.0';

async function startServer(): Promise<void> {
  try {
    await checkDatabaseConnection();

    app.listen(PORT, HOST, () => {
      console.log(`Server running on http://${HOST}:${PORT}`);
    });
  } catch (error) {
    console.error('Database connection failed:', error);
    process.exit(1);
  }
}

void startServer();
