import { z } from 'zod';

export const GOAL_STATUSES = ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;

export const goalIdParamSchema = z
  .object({
    id: z.string().uuid('ID goal tidak valid'),
  })
  .strict();

export const createGoalSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama goal minimal 2 karakter').max(120),
    targetAmount: z
      .number()
      .int('Target nominal harus bilangan bulat')
      .positive('Target nominal harus lebih dari 0')
      .max(Number.MAX_SAFE_INTEGER),
    linkedAccountId: z.string().uuid('ID rekening tujuan tidak valid').optional(),
    deadline: z.string().datetime({ message: 'Format deadline harus ISO 8601' }).optional(),
  })
  .strict();

export const updateGoalSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    targetAmount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
    deadline: z.string().datetime().nullable().optional(),
    status: z.enum(GOAL_STATUSES).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Minimal satu field harus diisi untuk pembaruan',
  });

export const contributeGoalSchema = z
  .object({
    sourceAccountId: z.string().uuid('ID rekening sumber tidak valid'),
    amount: z
      .number()
      .int('Nominal tabungan harus bilangan bulat')
      .positive('Nominal tabungan harus lebih dari 0')
      .max(Number.MAX_SAFE_INTEGER),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type ContributeGoalInput = z.infer<typeof contributeGoalSchema>;
