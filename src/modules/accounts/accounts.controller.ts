import { Request, Response } from 'express';
import * as accountsService from './accounts.service';

export async function create(req: Request, res: Response): Promise<void> {
  const account = await accountsService.createAccount(req.user!.id, req.body);
  res.status(201).json({
    success: true,
    message: 'Rekening berhasil dibuat',
    data: account,
  });
}

export async function list(req: Request, res: Response): Promise<void> {
  const accounts = await accountsService.listAccounts(req.user!.id);
  res.status(200).json({
    success: true,
    data: accounts,
  });
}

export async function summary(req: Request, res: Response): Promise<void> {
  const data = await accountsService.getAccountsSummary(req.user!.id);
  res.status(200).json({
    success: true,
    data,
  });
}

export async function getById(req: Request, res: Response): Promise<void> {
  const account = await accountsService.getAccountById(req.user!.id, req.params.id as string);
  res.status(200).json({
    success: true,
    data: account,
  });
}

export async function update(req: Request, res: Response): Promise<void> {
  const account = await accountsService.updateAccount(
    req.user!.id,
    req.params.id as string,
    req.body,
  );
  res.status(200).json({
    success: true,
    message: 'Rekening berhasil diperbarui',
    data: account,
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await accountsService.deleteAccount(req.user!.id, req.params.id as string);
  res.status(200).json({
    success: true,
    message: 'Rekening berhasil dihapus',
  });
}
