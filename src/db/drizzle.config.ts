import { defineConfig } from 'drizzle-kit';
import { loadLocalEnv } from '../lib/envLoader.ts';

loadLocalEnv();

const neonDirectUrl = (
  process.env.DATABASE_URL_UNPOOLED ||
  process.env.DATABASE_URL ||
  ''
)
  .trim()
  .replace('sslmode=require', 'sslmode=verify-full');

const sqlHost = process.env.SQL_HOST;
const sqlDbName = process.env.SQL_DB_NAME;
const user = process.env.SQL_ADMIN_USER;
const password = process.env.SQL_ADMIN_PASSWORD;

if (!neonDirectUrl && (!sqlHost || !sqlDbName || !user || !password)) {
  throw new Error(
    'DATABASE_URL_UNPOOLED / DATABASE_URL (Neon) or SQL_* (Cloud SQL) must be set in environment variables.'
  );
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: neonDirectUrl
    ? {
        url: neonDirectUrl,
      }
    : {
        host: sqlHost!,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl: false,
      },
  verbose: true,
});
