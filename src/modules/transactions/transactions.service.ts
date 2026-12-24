import { Prisma, Transaction } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/errors';
import { CreateTransactionInput, ListTransactionsQuery } from './transactions.schema';

function mapTransaction(row: Transaction) {
  return {
    id: row.id,
    accountId: row.accountId,
    destinationAccountId: row.destinationAccountId,
    type: row.type,
    amount: Number(row.amount),
    category: row.category,
    description: row.description,
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

async function getOwnedActiveAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  accountId: string,
  label: string,
) {
  const account = await tx.account.findFirst({
    where: { id: accountId, userId },
  });

  if (!account) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', `${label} tidak ditemukan`);
  }
  if (!account.isActive) {
    throw new AppError(400, 'ACCOUNT_INACTIVE', `${label} sedang nonaktif`);
  }

  return account;
}

export async function createTransaction(userId: string, input: CreateTransactionInput) {
  const amountBigInt = BigInt(input.amount);

  const created = await prisma.$transaction(async (tx) => {
    const sourceAccount = await getOwnedActiveAccount(tx, userId, input.accountId, 'Rekening asal');

    if (input.type === 'INCOME') {
      await tx.account.update({
        where: { id: sourceAccount.id },
        data: { balance: { increment: amountBigInt } },
      });
    } else if (input.type === 'EXPENSE' || input.type === 'SAVING') {
      const deducted = await tx.account.updateMany({
        where: {
          id: sourceAccount.id,
          userId,
          isActive: true,
          balance: { gte: amountBigInt },
        },
        data: { balance: { decrement: amountBigInt } },
      });

      if (deducted.count === 0) {
        throw new AppError(400, 'INSUFFICIENT_BALANCE', 'Saldo rekening tidak mencukupi');
      }
    } else if (input.type === 'TRANSFER') {
      const destAccount = await getOwnedActiveAccount(
        tx,
        userId,
        input.destinationAccountId!,
        'Rekening tujuan',
      );

      const deducted = await tx.account.updateMany({
        where: {
          id: sourceAccount.id,
          userId,
          isActive: true,
          balance: { gte: amountBigInt },
        },
        data: { balance: { decrement: amountBigInt } },
      });

      if (deducted.count === 0) {
        throw new AppError(400, 'INSUFFICIENT_BALANCE', 'Saldo rekening asal tidak mencukupi');
      }

      await tx.account.update({
        where: { id: destAccount.id },
        data: { balance: { increment: amountBigInt } },
      });
    }

    return tx.transaction.create({
      data: {
        userId,
        accountId: input.accountId,
        destinationAccountId: input.destinationAccountId ?? null,
        type: input.type,
        amount: amountBigInt,
        category: input.category,
        description: input.description ?? null,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : new Date(),
      },
    });
  });

  return mapTransaction(created);
}

export async function listTransactions(userId: string, query: ListTransactionsQuery) {
  const where: Prisma.TransactionWhereInput = {
    userId,
  };

  if (query.accountId) {
    where.OR = [{ accountId: query.accountId }, { destinationAccountId: query.accountId }];
  }
  if (query.type) {
    where.type = query.type;
  }
  if (query.category) {
    where.category = query.category;
  }
  if (query.startDate || query.endDate) {
    where.occurredAt = {
      ...(query.startDate ? { gte: new Date(query.startDate) } : {}),
      ...(query.endDate ? { lte: new Date(query.endDate) } : {}),
    };
  }

  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 20;
  const skip = (page - 1) * limit;

  const [totalItems, rows] = await Promise.all([
    prisma.transaction.count({ where }),
    prisma.transaction.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      skip,
    }),
  ]);

  return {
    items: rows.map(mapTransaction),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages: Math.ceil(totalItems / limit),
    },
  };
}

export async function deleteTransaction(userId: string, transactionId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({
      where: { id: transactionId, userId },
    });

    if (!existing) {
      throw new AppError(404, 'TRANSACTION_NOT_FOUND', 'Transaksi tidak ditemukan');
    }

    if (existing.type === 'INCOME') {
      const deducted = await tx.account.updateMany({
        where: {
          id: existing.accountId,
          userId,
          balance: { gte: existing.amount },
        },
        data: { balance: { decrement: existing.amount } },
      });

      if (deducted.count === 0) {
        throw new AppError(
          409,
          'REVERSAL_INSUFFICIENT_BALANCE',
          'Tidak dapat menghapus pemasukan karena saldo rekening saat ini lebih kecil dari nominal transaksi',
        );
      }
    } else if (existing.type === 'EXPENSE' || existing.type === 'SAVING') {
      await tx.account.update({
        where: { id: existing.accountId },
        data: { balance: { increment: existing.amount } },
      });
    } else if (existing.type === 'TRANSFER' && existing.destinationAccountId) {
      const deductedDest = await tx.account.updateMany({
        where: {
          id: existing.destinationAccountId,
          userId,
          balance: { gte: existing.amount },
        },
        data: { balance: { decrement: existing.amount } },
      });

      if (deductedDest.count === 0) {
        throw new AppError(
          409,
          'REVERSAL_INSUFFICIENT_BALANCE',
          'Tidak dapat membatalkan transfer karena saldo rekening tujuan tidak mencukupi',
        );
      }

      await tx.account.update({
        where: { id: existing.accountId },
        data: { balance: { increment: existing.amount } },
      });
    }

    await tx.transaction.deleteMany({
      where: { id: transactionId, userId },
    });
  });
}
