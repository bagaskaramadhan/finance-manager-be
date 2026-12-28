import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { isOriginAllowed } from '../../middleware/security';
import { AppError } from '../../utils/errors';
import {
  GoogleCallbackQuery,
  GoogleTokenLoginInput,
  LoginInput,
  RegisterInput,
} from './auth.schema';

// Dummy hash used to equalize timing when email is not found
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5lD3g2z5m1T9y1B5Z4e9G3p0l1L7G2W';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';

interface GoogleOAuthStatePayload {
  purpose: 'google_oauth_state';
  nonce: string;
  frontendRedirectUri?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

interface GoogleTokenInfoResponse {
  sub?: string;
  aud?: string;
  email?: string;
  email_verified?: string | boolean;
  name?: string;
  picture?: string;
}

function issueAccessToken(user: { id: string; email: string; name: string }): {
  accessToken: string;
  expiresIn: string;
} {
  const jti = crypto.randomUUID();
  const accessToken = jwt.sign(
    {
      email: user.email,
      name: user.name,
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      subject: user.id,
      jwtid: jti,
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    },
  );

  return {
    accessToken,
    expiresIn: env.JWT_EXPIRES_IN,
  };
}

function getGoogleOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
} {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
    throw new AppError(
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED',
      'Konfigurasi Google OAuth (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI) belum lengkap',
    );
  }
  return {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  };
}

function validateFrontendRedirectUri(redirectUri?: string): string | undefined {
  if (!redirectUri) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw new AppError(400, 'INVALID_REDIRECT_URI', 'Format redirect_uri tidak valid');
  }

  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new AppError(400, 'INVALID_REDIRECT_URI', 'redirect_uri harus menggunakan HTTPS');
  }

  if (!isOriginAllowed(parsed.origin)) {
    throw new AppError(403, 'REDIRECT_URI_NOT_ALLOWED', 'Origin redirect_uri tidak diizinkan');
  }

  return parsed.toString();
}

async function upsertGoogleUser(profile: {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}) {
  const normalizedEmail = profile.email.trim().toLowerCase();

  let user = await prisma.user.findUnique({
    where: { googleId: profile.googleId },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
    },
  });

  if (!user) {
    const existingByEmail = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        googleId: true,
      },
    });

    if (existingByEmail) {
      if (existingByEmail.googleId && existingByEmail.googleId !== profile.googleId) {
        throw new AppError(
          409,
          'GOOGLE_ACCOUNT_MISMATCH',
          'Email sudah terhubung dengan akun Google lain',
        );
      }

      user = await prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          googleId: profile.googleId,
          avatarUrl: existingByEmail.avatarUrl ?? profile.avatarUrl ?? null,
        },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      });
    } else {
      user = await prisma.user.create({
        data: {
          name: profile.name.trim().slice(0, 100) || normalizedEmail.split('@')[0] || 'User',
          email: normalizedEmail,
          googleId: profile.googleId,
          avatarUrl: profile.avatarUrl ?? null,
          passwordHash: null,
        },
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
        },
      });
    }
  }

  const token = issueAccessToken(user);

  return {
    user,
    ...token,
  };
}

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'Email sudah terdaftar');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
    },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
    },
  });

  const token = issueAccessToken(user);

  return {
    user,
    ...token,
  };
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      name: true,
      email: true,
      avatarUrl: true,
      passwordHash: true,
    },
  });

  const hashToCompare = user?.passwordHash ?? DUMMY_BCRYPT_HASH;
  const isPasswordValid = await bcrypt.compare(input.password, hashToCompare);

  if (!user || !user.passwordHash || !isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  }

  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };

  const token = issueAccessToken(safeUser);

  return {
    user: safeUser,
    ...token,
  };
}

export function buildGoogleAuthUrl(frontendRedirectUri?: string): string {
  const { clientId, redirectUri } = getGoogleOAuthConfig();
  const safeFrontendRedirectUri = validateFrontendRedirectUri(frontendRedirectUri);

  const statePayload: GoogleOAuthStatePayload = {
    purpose: 'google_oauth_state',
    nonce: crypto.randomUUID(),
    ...(safeFrontendRedirectUri ? { frontendRedirectUri: safeFrontendRedirectUri } : {}),
  };

  const state = jwt.sign(statePayload, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '10m',
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    prompt: 'select_account',
    state,
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function handleGoogleCallback(query: GoogleCallbackQuery) {
  if (query.error) {
    throw new AppError(
      400,
      'GOOGLE_OAUTH_DENIED',
      query.error_description || `Autentikasi Google dibatalkan (${query.error})`,
    );
  }

  if (!query.code || !query.state) {
    throw new AppError(400, 'INVALID_OAUTH_CALLBACK', 'Parameter code dan state wajib ada');
  }

  let statePayload: GoogleOAuthStatePayload;
  try {
    statePayload = jwt.verify(query.state, env.JWT_SECRET, {
      algorithms: ['HS256'],
    }) as GoogleOAuthStatePayload;
  } catch {
    throw new AppError(400, 'INVALID_OAUTH_STATE', 'State OAuth tidak valid atau sudah kedaluwarsa');
  }

  if (statePayload.purpose !== 'google_oauth_state') {
    throw new AppError(400, 'INVALID_OAUTH_STATE', 'State OAuth tidak valid');
  }

  const { clientId, clientSecret, redirectUri } = getGoogleOAuthConfig();

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: query.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new AppError(
      401,
      'GOOGLE_TOKEN_EXCHANGE_FAILED',
      tokenData.error_description || 'Gagal menukar authorization code dengan token Google',
    );
  }

  const userInfoRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
    },
  });

  const profile = (await userInfoRes.json()) as GoogleUserInfo;
  if (!userInfoRes.ok || !profile.sub || !profile.email) {
    throw new AppError(401, 'GOOGLE_USERINFO_FAILED', 'Gagal mengambil profil pengguna dari Google');
  }

  if (!profile.email_verified) {
    throw new AppError(403, 'GOOGLE_EMAIL_UNVERIFIED', 'Email Google belum terverifikasi');
  }

  const authResult = await upsertGoogleUser({
    googleId: profile.sub,
    email: profile.email,
    name: profile.name || profile.email,
    avatarUrl: profile.picture,
  });

  return {
    ...authResult,
    frontendRedirectUri: statePayload.frontendRedirectUri,
  };
}

export async function loginWithGoogleIdToken(input: GoogleTokenLoginInput) {
  const { clientId } = getGoogleOAuthConfig();

  const verifyUrl = new URL(GOOGLE_TOKENINFO_URL);
  verifyUrl.searchParams.set('id_token', input.idToken);

  const res = await fetch(verifyUrl.toString());
  const info = (await res.json()) as GoogleTokenInfoResponse;

  if (!res.ok || !info.sub || !info.email) {
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google ID token tidak valid');
  }

  if (info.aud !== clientId) {
    throw new AppError(401, 'INVALID_GOOGLE_AUDIENCE', 'Google ID token bukan untuk aplikasi ini');
  }

  const isVerified = info.email_verified === true || info.email_verified === 'true';
  if (!isVerified) {
    throw new AppError(403, 'GOOGLE_EMAIL_UNVERIFIED', 'Email Google belum terverifikasi');
  }

  return upsertGoogleUser({
    googleId: info.sub,
    email: info.email,
    name: info.name || info.email,
    avatarUrl: info.picture,
  });
}

export async function logoutUser(jti: string, userId: string, exp: number): Promise<void> {
  await prisma.revokedToken.upsert({
    where: { jti },
    update: {},
    create: {
      jti,
      userId,
      expiresAt: exp,
    },
  });

  // Opportunistic cleanup of expired revoked tokens
  const nowUnix = Math.floor(Date.now() / 1000);
  await prisma.revokedToken.deleteMany({
    where: {
      expiresAt: { lt: nowUnix },
    },
  });
}
