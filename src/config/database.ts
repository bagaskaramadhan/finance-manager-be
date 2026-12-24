import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { env } from './env';

const requestPrismaStorage = new AsyncLocalStorage<PrismaClient>();

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pool?: Pool;
};

function extractSchema(connectionString: string): string | undefined {
  try {
    return new URL(connectionString).searchParams.get('schema') ?? undefined;
  } catch {
    return undefined;
  }
}

function createAdapterPrisma(connectionString: string, maxConnections: number): {
  client: PrismaClient;
  pool: Pool;
} {
  const schema = extractSchema(connectionString);
  const pool = new Pool({
    connectionString,
    max: maxConnections,
  });
  const adapter = new PrismaPg(pool, schema ? { schema } : undefined);
  const client = new PrismaClient({
    adapter,
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  return { client, pool };
}

function getDefaultPrisma(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const { client, pool } = createAdapterPrisma(env.DATABASE_URL, 10);
    globalForPrisma.prisma = client;
    globalForPrisma.pool = pool;
  }
  return globalForPrisma.prisma;
}

/**
 * Runs a callback with a request-scoped PrismaClient + pg.Pool (for Cloudflare Workers,
 * where TCP sockets cannot be shared across requests).
 */
export async function withRequestPrisma<T>(fn: () => Promise<T>): Promise<T> {
  const { client, pool } = createAdapterPrisma(env.DATABASE_URL, 1);
  try {
    return await requestPrismaStorage.run(client, fn);
  } finally {
    await client.$disconnect().catch(() => undefined);
    await pool.end().catch(() => undefined);
  }
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = requestPrismaStorage.getStore() ?? getDefaultPrisma();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export async function connectDatabase(): Promise<void> {
  await getDefaultPrisma().$connect();
}

export async function disconnectDatabase(): Promise<void> {
  if (globalForPrisma.prisma) {
    await globalForPrisma.prisma.$disconnect();
    globalForPrisma.prisma = undefined;
  }
  if (globalForPrisma.pool) {
    await globalForPrisma.pool.end();
    globalForPrisma.pool = undefined;
  }
}
