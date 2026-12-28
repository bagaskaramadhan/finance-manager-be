import cors from 'cors';
import { rateLimit, type ClientRateLimitInfo, type Store } from 'express-rate-limit';
import helmet from 'helmet';
import { env } from '../config/env';

class PassiveMemoryStore implements Store {
  private windowMs = 15 * 60 * 1000;
  private hits = new Map<string, { totalHits: number; resetTime: number }>();

  init(options: { windowMs: number }): void {
    this.windowMs = options.windowMs;
  }

  increment(key: string): ClientRateLimitInfo {
    const now = Date.now();
    const existing = this.hits.get(key);

    if (!existing || existing.resetTime <= now) {
      const resetTime = now + this.windowMs;
      this.hits.set(key, { totalHits: 1, resetTime });
      this.cleanupExpired(now);
      return { totalHits: 1, resetTime: new Date(resetTime) };
    }

    existing.totalHits += 1;
    return { totalHits: existing.totalHits, resetTime: new Date(existing.resetTime) };
  }

  decrement(key: string): void {
    const existing = this.hits.get(key);
    if (existing && existing.totalHits > 0) {
      existing.totalHits -= 1;
    }
  }

  resetKey(key: string): void {
    this.hits.delete(key);
  }

  resetAll(): void {
    this.hits.clear();
  }

  private cleanupExpired(now: number): void {
    if (this.hits.size <= 1000) return;
    for (const [k, entry] of this.hits) {
      if (entry.resetTime <= now) {
        this.hits.delete(k);
      }
    }
  }
}

export function isOriginAllowed(origin: string): boolean {
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const normalized = origin.replace(/\/+$/, '');
  return allowedOrigins.some((pattern) => {
    if (pattern === normalized) {
      return true;
    }
    // Support wildcard subdomain patterns like https://*.vercel.app
    if (pattern.includes('*.')) {
      const escaped = pattern
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace('\\*\\.', '([a-zA-Z0-9-]+\\.)+');
      return new RegExp(`^${escaped}$`).test(normalized);
    }
    return false;
  });
}

export const helmetMiddleware = helmet({
  contentSecurityPolicy: true,
  crossOriginEmbedderPolicy: true,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  hsts: process.env.NODE_ENV === 'production',
});

export const corsMiddleware = cors({
  origin: (origin, callback) => {
    // Allow non-browser requests (curl, Postman, server-to-server)
    if (!origin) {
      callback(null, true);
      return;
    }
    if (isOriginAllowed(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
});

function getClientIp(req: { headers: Record<string, string | string[] | undefined>; ip?: string }): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0]!.trim();
  return req.ip || '127.0.0.1';
}

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 200,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: getClientIp,
  validate: { ip: false, keyGeneratorIpFallback: false, singleCount: false },
  store: new PassiveMemoryStore(),
  message: {
    success: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Terlalu banyak permintaan. Silakan coba lagi nanti.',
    },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  keyGenerator: getClientIp,
  validate: { ip: false, keyGeneratorIpFallback: false, singleCount: false },
  store: new PassiveMemoryStore(),
  message: {
    success: false,
    error: {
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
      message: 'Terlalu banyak percobaan autentikasi. Silakan tunggu 15 menit.',
    },
  },
});
