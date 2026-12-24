import { z } from 'zod';

export const ACCOUNT_TYPES = ['BANK', 'E_WALLET', 'CASH', 'INVESTMENT', 'SAVINGS'] as const;

export const accountIdParamSchema = z
  .object({
    id: z.string().uuid('ID rekening tidak valid'),
  })
  .strict();

export const createAccountSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama rekening minimal 2 karakter').max(100),
    type: z.enum(ACCOUNT_TYPES),
    currency: z.string().trim().toUpperCase().length(3, 'Mata uang harus 3 huruf ISO (misal IDR)').default('IDR'),
    initialBalance: z
      .number()
      .int('Saldo harus bilangan bulat (satuan terkecil/Rupiah)')
      .min(0, 'Saldo awal tidak boleh negatif')
      .max(Number.MAX_SAFE_INTEGER)
      .default(0),
  })
  .strict();

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    type: z.enum(ACCOUNT_TYPES).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diisi untuk pembaruan',
  });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
