import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

interface JwtPayload {
  sub: string;
  email: string;
  name: string;
  jti: string;
  exp: number;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Token autentikasi tidak ditemukan');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Token autentikasi kosong');
  }

  let decoded: JwtPayload;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayload;
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Token tidak valid atau sudah kedaluwarsa');
  }

  if (!decoded.sub || !decoded.jti || !decoded.exp) {
    throw new AppError(401, 'INVALID_TOKEN', 'Payload token tidak lengkap');
  }

  const revoked = await prisma.revokedToken.findUnique({
    where: { jti: decoded.jti },
    select: { jti: true },
  });

  if (revoked) {
    throw new AppError(401, 'TOKEN_REVOKED', 'Sesi telah berakhir (logout). Silakan login kembali');
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: { id: true, email: true, name: true },
  });

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Pengguna tidak ditemukan');
  }

  req.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    jti: decoded.jti,
    exp: decoded.exp,
  };

  next();
}
