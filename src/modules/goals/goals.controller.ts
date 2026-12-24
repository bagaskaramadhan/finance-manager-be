import { Request, Response } from 'express';
import * as goalsService from './goals.service';

export async function create(req: Request, res: Response): Promise<void> {
  const goal = await goalsService.createGoal(req.user!.id, req.body);
  res.status(201).json({
    success: true,
    message: 'Goal berhasil dibuat',
    data: goal,
  });
}

export async function list(req: Request, res: Response): Promise<void> {
  const goals = await goalsService.listGoals(req.user!.id);
  res.status(200).json({
    success: true,
    data: goals,
  });
}

export async function getById(req: Request, res: Response): Promise<void> {
  const goal = await goalsService.getGoalById(req.user!.id, req.params.id as string);
  res.status(200).json({
    success: true,
    data: goal,
  });
}

export async function update(req: Request, res: Response): Promise<void> {
  const goal = await goalsService.updateGoal(req.user!.id, req.params.id as string, req.body);
  res.status(200).json({
    success: true,
    message: 'Goal berhasil diperbarui',
    data: goal,
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await goalsService.deleteGoal(req.user!.id, req.params.id as string);
  res.status(200).json({
    success: true,
    message: 'Goal berhasil dihapus',
  });
}

export async function contribute(req: Request, res: Response): Promise<void> {
  const result = await goalsService.contributeToGoal(
    req.user!.id,
    req.params.id as string,
    req.body,
  );
  res.status(200).json({
    success: true,
    message: 'Setoran tabungan ke goal berhasil dicatat',
    data: result,
  });
}
