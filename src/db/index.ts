import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { loadLocalEnv } from '../lib/envLoader.ts';
import * as schema from './schema.ts';

loadLocalEnv();

declare global {
  var _postgresPool: Pool | undefined;
  var _postgresPoolHandlersAttached: boolean | undefined;
  var _sqlUnavailableUntilMs: number | undefined;
}

const SQL_UNAVAILABLE_COOLDOWN_MS = 30_000;

function isTransientConnectionDrop(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const code = String(e.code || '');
  const msg = String(e.message || '');
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('Connection terminated') ||
    msg.includes('terminating connection due to administrator command') ||
    msg.includes('Client has encountered a connection error') ||
    msg.includes('socket hang up') ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08006' ||
    code === '08003'
  );
}

export function isSqlConnectionUnavailableError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth++) {
    const e = current as { code?: string; message?: string; cause?: unknown };
    const code = String(e.code || '');
    const msg = String(e.message || '');
    if (
      code === 'ENOENT' ||
      code === 'ECONNREFUSED' ||
      code === 'ETIMEDOUT' ||
      code === 'ENOTFOUND' ||
      code === 'ECONNRESET' ||
      code === 'ERR_SQL_UNAVAILABLE' ||
      msg.includes('connect ENOENT') ||
      msg.includes('.s.PGSQL.') ||
      msg.includes('Connection terminated') ||
      msg.includes('ECONNREFUSED') ||
      msg.includes('ERR_SQL_UNAVAILABLE') ||
      msg.includes('SQL database endpoint unavailable') ||
      msg.includes('Client has encountered a connection error') ||
      msg.includes('timeout expired')
    ) {
      return true;
    }
    current = e.cause;
  }
  return false;
}

function isReadOnlySelectQuery(queryTextOrConfig: unknown): boolean {
  const sqlText =
    typeof queryTextOrConfig === 'string'
      ? queryTextOrConfig
      : queryTextOrConfig && typeof queryTextOrConfig === 'object' && 'text' in queryTextOrConfig
        ? String((queryTextOrConfig as { text?: unknown }).text || '')
        : '';
  return /^\s*(select|with\b[\s\S]*\bselect)\b/i.test(sqlText);
}

export function getNeonConnectionString(): string {
  const raw = (process.env.DATABASE_URL || '').trim();
  if (!raw) return '';
  return raw.replace('sslmode=require', 'sslmode=verify-full');
}

export function hasNeonDatabaseUrl(): boolean {
  return Boolean(getNeonConnectionString());
}

export function isSqlConfigured(): boolean {
  return hasNeonDatabaseUrl() || Boolean((process.env.SQL_HOST || '').trim());
}

export function markSqlConnectionUnavailable(err?: unknown): void {
  // Never cooldown Neon production DATABASE_URL queries; only cooldown broken local/Cloud SQL endpoints.
  if (hasNeonDatabaseUrl()) return;
  if (!err || isSqlConnectionUnavailableError(err)) {
    global._sqlUnavailableUntilMs = Date.now() + SQL_UNAVAILABLE_COOLDOWN_MS;
  }
}

export function hasReachableSqlSocket(): boolean {
  if (hasNeonDatabaseUrl()) {
    return true;
  }
  if (global._sqlUnavailableUntilMs && Date.now() < global._sqlUnavailableUntilMs) {
    return false;
  }
  const sqlHost = String(process.env.SQL_HOST || '').trim();
  if (!sqlHost) {
    return false;
  }
  if (sqlHost.startsWith('/')) {
    const socketPath = path.join(sqlHost, '.s.PGSQL.5432');
    try {
      if (!fs.existsSync(socketPath)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const neonConnectionString = getNeonConnectionString();
    global._postgresPool = neonConnectionString
      ? new Pool({
          connectionString: neonConnectionString,
          max: 10,
          idleTimeoutMillis: 15000,
          connectionTimeoutMillis: 15000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
          allowExitOnIdle: true,
        })
      : new Pool({
          host: process.env.SQL_HOST,
          user: process.env.SQL_USER,
          password: process.env.SQL_PASSWORD,
          database: process.env.SQL_DB_NAME,
          max: 10,
          idleTimeoutMillis: 10000,
          connectionTimeoutMillis: 15000,
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
          allowExitOnIdle: true,
        });
  }

  if (!global._postgresPoolHandlersAttached) {
    global._postgresPoolHandlersAttached = true;

    global._postgresPool.on('error', (err) => {
      if (isTransientConnectionDrop(err)) {
        markSqlConnectionUnavailable(err);
        // Idle client disconnected by database/proxy (e.g. Cloud SQL scale-to-zero);
        // pg.Pool automatically evicts this client and opens a fresh one on the next query.
        console.warn(`SQL pool idle client closed (${err.message}); pool will reconnect on demand.`);
        return;
      }
      console.error('SQL pool error:', err instanceof Error ? err.message : String(err));
    });

    const originalQuery = global._postgresPool.query.bind(global._postgresPool) as (
      ...args: unknown[]
    ) => unknown;

    (global._postgresPool as unknown as { query: (...args: unknown[]) => unknown }).query = (
      ...args: unknown[]
    ) => {
      if (!hasReachableSqlSocket()) {
        const unavailableErr = new Error('SQL database endpoint unavailable in current environment') as Error & {
          code?: string;
        };
        unavailableErr.code = 'ERR_SQL_UNAVAILABLE';
        const lastArg = args[args.length - 1];
        if (typeof lastArg === 'function') {
          (lastArg as (err: Error) => void)(unavailableErr);
          return undefined;
        }
        return Promise.reject(unavailableErr);
      }

      if (typeof args[args.length - 1] === 'function') {
        return originalQuery(...args);
      }
      const result = originalQuery(...args) as Promise<unknown>;
      if (!result || typeof result.then !== 'function') {
        return result;
      }
      return result.catch(async (err: unknown) => {
        if (!hasNeonDatabaseUrl() && isSqlConnectionUnavailableError(err)) {
          markSqlConnectionUnavailable(err);
          throw err;
        }
        if (isTransientConnectionDrop(err) && isReadOnlySelectQuery(args[0])) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          return await (originalQuery(...args) as Promise<unknown>);
        }
        throw err;
      });
    };
  }

  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
export { pool, schema };


