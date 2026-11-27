import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

let envLoaded = false;

/**
 * Loads environment variables in standard Next/Vite precedence:
 * 1. `.env` (base defaults)
 * 2. `.env.local` (Neon CLI / local overrides, overriding stale container env)
 */
export function loadLocalEnv(): void {
  if (envLoaded) return;
  envLoaded = true;

  const cwd = process.cwd();
  const baseEnvPath = path.resolve(cwd, '.env');
  const localEnvPath = path.resolve(cwd, '.env.local');

  if (fs.existsSync(baseEnvPath)) {
    dotenv.config({ path: baseEnvPath });
  } else {
    dotenv.config();
  }

  if (fs.existsSync(localEnvPath)) {
    dotenv.config({ path: localEnvPath, override: true });
  }
}
