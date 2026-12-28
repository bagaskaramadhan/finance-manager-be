import { Request, Response } from 'express';
import { GoogleAuthInitQuery, GoogleCallbackQuery } from './auth.schema';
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

export function googleAuth(req: Request, res: Response): void {
  const query = (req.validatedQuery ?? req.query) as GoogleAuthInitQuery;
  const authUrl = authService.buildGoogleAuthUrl(query.redirect_uri);
  res.redirect(302, authUrl);
}

export async function googleCallback(req: Request, res: Response): Promise<void> {
  const query = (req.validatedQuery ?? req.query) as GoogleCallbackQuery;
  const result = await authService.handleGoogleCallback(query);

  if (result.frontendRedirectUri) {
    const redirectUrl = new URL(result.frontendRedirectUri);
    const fragment = new URLSearchParams({
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    });
    redirectUrl.hash = fragment.toString();
    res.redirect(302, redirectUrl.toString());
    return;
  }

  res.status(200).json({
    success: true,
    message: 'Login Google berhasil',
    data: {
      user: result.user,
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
    },
  });
}

export async function googleTokenLogin(req: Request, res: Response): Promise<void> {
  const result = await authService.loginWithGoogleIdToken(req.body);
  res.status(200).json({
    success: true,
    message: 'Login Google berhasil',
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
