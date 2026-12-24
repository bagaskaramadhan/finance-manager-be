import { Goal, GoalStatus } from '@prisma/client';
import { prisma } from '../../config/database';
import { AppError } from '../../utils/errors';
import { ContributeGoalInput, CreateGoalInput, UpdateGoalInput } from './goals.schema';

function mapGoal(row: Goal) {
  const targetAmount = Number(row.targetAmount);
  const currentAmount = Number(row.currentAmount);
  const remainingAmount = Math.max(0, targetAmount - currentAmount);
  const progressPercent = Math.min(
    100,
    Number(((currentAmount / targetAmount) * 100).toFixed(2)),
  );

  return {
    id: row.id,
    name: row.name,
    linkedAccountId: row.linkedAccountId,
    targetAmount,
    currentAmount,
    remainingAmount,
    progressPercent,
    deadline: row.deadline ? row.deadline.toISOString() : null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createGoal(userId: string, input: CreateGoalInput) {
  if (input.linkedAccountId) {
    const account = await prisma.account.findFirst({
      where: { id: input.linkedAccountId, userId },
      select: { id: true },
    });
    if (!account) {
      throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Rekening terkait tidak ditemukan');
    }
  }

  const goal = await prisma.goal.create({
    data: {
      userId,
      linkedAccountId: input.linkedAccountId ?? null,
      name: input.name,
      targetAmount: BigInt(input.targetAmount),
      deadline: input.deadline ? new Date(input.deadline) : null,
    },
  });

  return mapGoal(goal);
}

export async function listGoals(userId: string) {
  const rows = await prisma.goal.findMany({
    where: { userId },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
  });

  return rows.map(mapGoal);
}

export async function getGoalById(userId: string, goalId: string) {
  const row = await prisma.goal.findFirst({
    where: { id: goalId, userId },
  });

  if (!row) {
    throw new AppError(404, 'GOAL_NOT_FOUND', 'Goal tidak ditemukan');
  }

  return mapGoal(row);
}

export async function updateGoal(userId: string, goalId: string, input: UpdateGoalInput) {
  const existing = await getGoalById(userId, goalId);

  const nextTarget = input.targetAmount ?? existing.targetAmount;
  let nextStatus: GoalStatus = (input.status as GoalStatus | undefined) ?? (existing.status as GoalStatus);

  if (input.status === undefined && existing.status !== 'CANCELLED') {
    nextStatus = existing.currentAmount >= nextTarget ? 'COMPLETED' : 'IN_PROGRESS';
  }

  const updated = await prisma.goal.update({
    where: { id: existing.id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.targetAmount !== undefined ? { targetAmount: BigInt(input.targetAmount) } : {}),
      ...(input.deadline !== undefined
        ? { deadline: input.deadline ? new Date(input.deadline) : null }
        : {}),
      status: nextStatus,
    },
  });

  return mapGoal(updated);
}

export async function deleteGoal(userId: string, goalId: string): Promise<void> {
  await getGoalById(userId, goalId);
  await prisma.goal.deleteMany({
    where: { id: goalId, userId },
  });
}

export async function contributeToGoal(userId: string, goalId: string, input: ContributeGoalInput) {
  const amountBigInt = BigInt(input.amount);

  return prisma.$transaction(async (tx) => {
    const goal = await tx.goal.findFirst({
      where: { id: goalId, userId },
    });

    if (!goal) {
      throw new AppError(404, 'GOAL_NOT_FOUND', 'Goal tidak ditemukan');
    }
    if (goal.status !== 'IN_PROGRESS') {
      throw new AppError(400, 'GOAL_NOT_ACTIVE', `Goal berstatus ${goal.status} dan tidak dapat ditambah`);
    }

    const sourceAccount = await tx.account.findFirst({
      where: { id: input.sourceAccountId, userId },
    });

    if (!sourceAccount) {
      throw new AppError(404, 'ACCOUNT_NOT_FOUND', 'Rekening sumber tidak ditemukan');
    }
    if (!sourceAccount.isActive) {
      throw new AppError(400, 'ACCOUNT_INACTIVE', 'Rekening sumber sedang nonaktif');
    }

    // Atomic deduction to prevent race-condition double-spend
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
      throw new AppError(400, 'INSUFFICIENT_BALANCE', 'Saldo rekening sumber tidak mencukupi');
    }

    // If linked savings/investment account exists and differs from source, credit it
    let destAccountId: string | null = null;
    if (goal.linkedAccountId && goal.linkedAccountId !== sourceAccount.id) {
      const linked = await tx.account.findFirst({
        where: { id: goal.linkedAccountId, userId, isActive: true },
        select: { id: true },
      });

      if (linked) {
        destAccountId = linked.id;
        await tx.account.update({
          where: { id: linked.id },
          data: { balance: { increment: amountBigInt } },
        });
      }
    }

    const description = input.note
      ? `Tabungan Goal (${goal.name}): ${input.note}`
      : `Tabungan Goal: ${goal.name}`;

    const savingTx = await tx.transaction.create({
      data: {
        userId,
        accountId: sourceAccount.id,
        destinationAccountId: destAccountId,
        type: 'SAVING',
        amount: amountBigInt,
        category: 'Tabungan & Goal',
        description,
        occurredAt: new Date(),
      },
    });

    const newAmount = goal.currentAmount + amountBigInt;
    const newStatus: GoalStatus = newAmount >= goal.targetAmount ? 'COMPLETED' : 'IN_PROGRESS';

    const updatedGoal = await tx.goal.update({
      where: { id: goal.id },
      data: {
        currentAmount: newAmount,
        status: newStatus,
      },
    });

    return {
      goal: mapGoal(updatedGoal),
      transactionId: savingTx.id,
    };
  });
}
