import 'dotenv/config';

import app from './app';
import { checkDatabaseConnection } from './config/database';

const PORT = process.env.PORT || 8081;

async function startServer(): Promise<void> {
  try {
    await checkDatabaseConnection();

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error('Database connection failed:', error);
    process.exitCode = 1;
  }
}

void startServer();
