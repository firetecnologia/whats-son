import path from 'path';
import { fileURLToPath } from 'url';

const testsDir = path.dirname(fileURLToPath(import.meta.url));

export const TEST_DATABASE_FILE = path.join(testsDir, '.tmp', 'test.db');

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `file:${TEST_DATABASE_FILE}`;
