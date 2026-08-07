import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { TEST_DATABASE_FILE, TEST_DATABASE_URL } from './test-database.js';

export default function globalSetup(): void {
  fs.mkdirSync(path.dirname(TEST_DATABASE_FILE), { recursive: true });
  fs.rmSync(TEST_DATABASE_FILE, { force: true });

  execSync('npx prisma migrate deploy', {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
}
