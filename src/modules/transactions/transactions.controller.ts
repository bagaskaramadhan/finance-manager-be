import { Request, Response } from 'express';
import { ListTransactionsQuery } from './transactions.schema';
import * as transactionsService from './transactions.service';

export async function create(req: Request, res: Response): Promise<void> {
  const tx = await transactionsService.createTransaction(req.user!.id, req.body);
  res.status(201).json({
    success: true,
    message: 'Transaksi berhasil dicatat',
    data: tx,
  });
}

export async function list(req: Request, res: Response): Promise<void> {
  const result = await transactionsService.listTransactions(
    req.user!.id,
    (req.validatedQuery ?? req.query) as unknown as ListTransactionsQuery,
  );
  res.status(200).json({
    success: true,
    data: result.items,
    pagination: result.pagination,
  });
}

export async function remove(req: Request, res: Response): Promise<void> {
  await transactionsService.deleteTransaction(req.user!.id, req.params.id as string);
  res.status(200).json({
    success: true,
    message: 'Transaksi berhasil dihapus dan saldo disesuaikan',
  });
}
