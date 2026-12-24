import { Account } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/errors';
import { CreateAccountInput, UpdateAccountInput } from './accounts.schema';

function mapAccount(row: Account) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    currency: row.currency,
    balance: Number(row.balance),
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createAccount(userId: string, input: CreateAccountInput) {
  const account = await prisma.account.create({
    data: {
      userId,
      name: input.name,
      type: input.type,
      currency: input.currency,
      balance: BigInt(input.initialBalance),
    },
  });

  return mapAccount(account);
}

export async function listAccounts(userId: string) {
  const rows = await prisma.account.findMany({
    where: { userId },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
  });

  return rows.map(mapAccount);
}

export async function getAccountById(userId: string, accountId: string) {
  const row = await prisma.account.findFirst({
    where: { id: accountId, userId },
  });

  if (!row) {
    throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Rekening tidak ditemukan');
  }

  return mapAccount(row);
}

export async function updateAccount(userId: string, accountId: string, input: UpdateAccountInput) {
  const existing = await getAccountById(userId, accountId);

  const updated = await prisma.account.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });

  return mapAccount(updated);
}

export async function deleteAccount(userId: string, accountId: string): Promise<void> {
  await getAccountById(userId, accountId);

  const txCount = await prisma.transaction.count({
    where: {
      userId,
      OR: [{ accountId }, { destinationAccountId: accountId }],
    },
  });

  if (txCount > 0) {
    throw new AppError(
      409,
      'ACCOUNT_HAS_TRANSACTIONS',
      'Rekening memiliki riwayat transaksi dan tidak dapat dihapus. Nonaktifkan rekening (isActive: false) sebagai gantinya.',
    );
  }

  await prisma.account.deleteMany({
    where: { id: accountId, userId },
  });
}

export async function getAccountsSummary(userId: string) {
  const [accounts, breakdownGroups, cashflowGroups] = await Promise.all([
    prisma.account.findMany({
      where: { userId },
      select: { balance: true, isActive: true },
    }),
    prisma.account.groupBy({
      by: ['type'],
      where: { userId, isActive: true },
      _sum: { balance: true },
      _count: { _all: true },
    }),
    prisma.transaction.groupBy({
      by: ['type'],
      where: { userId },
      _sum: { amount: true },
    }),
  ]);

  let totalBalance = 0;
  let activeAccountsCount = 0;
  for (const acc of accounts) {
    if (acc.isActive) {
      totalBalance += Number(acc.balance);
      activeAccountsCount += 1;
    }
  }

  const breakdownByType = breakdownGroups.map((group) => ({
    type: group.type,
    total: Number(group._sum.balance ?? 0n),
    count: group._count._all,
  }));

  let totalIncome = 0;
  let totalExpense = 0;
  let totalSaving = 0;

  for (const row of cashflowGroups) {
    const sum = Number(row._sum.amount ?? 0n);
    if (row.type === 'INCOME') totalIncome = sum;
    else if (row.type === 'EXPENSE') totalExpense = sum;
    else if (row.type === 'SAVING') totalSaving = sum;
  }

  const netCashflow = totalIncome - totalExpense;
  const savingsRatePercent =
    totalIncome > 0 ? Number((((totalIncome - totalExpense) / totalIncome) * 100).toFixed(2)) : 0;

  return {
    totalBalance,
    activeAccountsCount,
    totalAccountsCount: accounts.length,
    breakdownByType,
    cashflow: {
      totalIncome,
      totalExpense,
      totalSaving,
      netCashflow,
      savingsRatePercent,
    },
  };
}
