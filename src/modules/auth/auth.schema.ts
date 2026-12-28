import { z } from 'zod';

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(100),
    email: z.string().trim().toLowerCase().email('Format email tidak valid').max(255),
    password: z
      .string()
      .min(8, 'Password minimal 8 karakter')
      .max(128, 'Password maksimal 128 karakter')
      .regex(/[A-Z]/, 'Password harus mengandung minimal 1 huruf besar')
      .regex(/[a-z]/, 'Password harus mengandung minimal 1 huruf kecil')
      .regex(/[0-9]/, 'Password harus mengandung minimal 1 angka'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Format email tidak valid'),
    password: z.string().min(1, 'Password wajib diisi').max(128),
  })
  .strict();

export const googleAuthInitQuerySchema = z
  .object({
    redirect_uri: z.string().trim().url('redirect_uri tidak valid').optional(),
  })
  .strict();

export const googleCallbackQuerySchema = z
  .object({
    code: z.string().min(1, 'Authorization code wajib ada').optional(),
    state: z.string().min(1, 'State wajib ada').optional(),
    error: z.string().optional(),
    error_description: z.string().optional(),
  })
  .passthrough();

export const googleTokenLoginSchema = z
  .object({
    idToken: z.string().min(1, 'Google ID token wajib diisi'),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type GoogleAuthInitQuery = z.infer<typeof googleAuthInitQuerySchema>;
export type GoogleCallbackQuery = z.infer<typeof googleCallbackQuerySchema>;
export type GoogleTokenLoginInput = z.infer<typeof googleTokenLoginSchema>;
