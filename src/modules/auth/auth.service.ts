import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import { LoginInput, RegisterInput } from './auth.schema';

// Dummy hash used to equalize timing when email is not found
const DUMMY_BCRYPT_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu5lD3g2z5m1T9y1B5Z4e9G3p0l1L7G2W';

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
      passwordHash: true,
    },
  });

  const hashToCompare = user ? user.passwordHash : DUMMY_BCRYPT_HASH;
  const isPasswordValid = await bcrypt.compare(input.password, hashToCompare);

  if (!user || !isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau password salah');
  }

  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
  };

  const token = issueAccessToken(safeUser);

  return {
    user: safeUser,
    ...token,
  };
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
