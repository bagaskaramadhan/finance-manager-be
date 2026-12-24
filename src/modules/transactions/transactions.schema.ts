import { z } from 'zod';

export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER', 'SAVING'] as const;

export const transactionIdParamSchema = z
  .object({
    id: z.string().uuid('ID transaksi tidak valid'),
  })
  .strict();

export const createTransactionSchema = z
  .object({
    accountId: z.string().uuid('ID rekening tidak valid'),
    destinationAccountId: z.string().uuid('ID rekening tujuan tidak valid').optional(),
    type: z.enum(TRANSACTION_TYPES),
    amount: z
      .number()
      .int('Nominal harus bilangan bulat')
      .positive('Nominal harus lebih dari 0')
      .max(Number.MAX_SAFE_INTEGER),
    category: z.string().trim().min(1, 'Kategori wajib diisi').max(60),
    description: z.string().trim().max(500).optional(),
    occurredAt: z.string().datetime({ message: 'Format tanggal harus ISO 8601' }).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.type === 'TRANSFER') {
      if (!data.destinationAccountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destinationAccountId'],
          message: 'Rekening tujuan wajib diisi untuk transaksi TRANSFER',
        });
      } else if (data.destinationAccountId === data.accountId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['destinationAccountId'],
          message: 'Rekening tujuan harus berbeda dengan rekening asal',
        });
      }
    } else if (data.destinationAccountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['destinationAccountId'],
        message: 'Rekening tujuan hanya digunakan untuk transaksi TRANSFER',
      });
    }
  });

export const listTransactionsQuerySchema = z
  .object({
    accountId: z.string().uuid().optional(),
    type: z.enum(TRANSACTION_TYPES).optional(),
    category: z.string().trim().max(60).optional(),
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
