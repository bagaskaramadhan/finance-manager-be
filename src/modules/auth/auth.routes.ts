import { Router } from 'express';
import { authenticate } from '../../middleware/auth';
import { authRateLimiter } from '../../middleware/security';
import { validate } from '../../middleware/validate';
import * as authController from './auth.controller';
import {
  googleAuthInitQuerySchema,
  googleCallbackQuerySchema,
  googleTokenLoginSchema,
  loginSchema,
  registerSchema,
} from './auth.schema';

export const authRouter = Router();

authRouter.post(
  '/register',
  authRateLimiter,
  validate({ body: registerSchema }),
  authController.register,
);

authRouter.post(
  '/login',
  authRateLimiter,
  validate({ body: loginSchema }),
  authController.login,
);

authRouter.get(
  '/google',
  authRateLimiter,
  validate({ query: googleAuthInitQuerySchema }),
  authController.googleAuth,
);

authRouter.get(
  '/google/callback',
  authRateLimiter,
  validate({ query: googleCallbackQuerySchema }),
  authController.googleCallback,
);

authRouter.post(
  '/google/token',
  authRateLimiter,
  validate({ body: googleTokenLoginSchema }),
  authController.googleTokenLogin,
);

authRouter.post('/logout', authenticate, authController.logout);
authRouter.get('/me', authenticate, authController.me);
