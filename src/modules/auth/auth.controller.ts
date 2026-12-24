import { Request, Response } from 'express';
import * as authService from './auth.service';

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.registerUser(req.body);
  res.status(201).json({
    success: true,
    message: 'Registrasi berhasil',
    data: result,
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.loginUser(req.body);
  res.status(200).json({
    success: true,
    message: 'Login berhasil',
    data: result,
  });
}

export async function logout(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  await authService.logoutUser(user.jti, user.id, user.exp);
  res.status(200).json({
    success: true,
    message: 'Logout berhasil. Sesi telah diakhiri.',
  });
}

export function me(req: Request, res: Response): void {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
  });
}
