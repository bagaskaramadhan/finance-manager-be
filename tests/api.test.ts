import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? 'test-super-secret-jwt-key-minimum-32-chars-2026';

let server: Server;
let baseUrl: string;
let dbAvailable = false;

async function request(
  method: string,
  urlPath: string,
  body?: unknown,
  token?: string,
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const json = (await res.json()) as {
    success: boolean;
    message?: string;
    data?: any;
    pagination?: any;
    error?: { code: string; message: string };
  };

  return { status: res.status, json };
}

describe('Finance Manager API E2E Tests (PostgreSQL + Prisma)', () => {
  before(async () => {
    const { prisma, connectDatabase } = await import('../src/config/database');
    const { createApp } = await import('../src/app');

    try {
      await connectDatabase();
      await prisma.$queryRaw`SELECT 1`;
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }

    // Clean up test users if leftover from previous runs
    const testEmails = ['bagas@example.com', 'userb@example.com'];
    await prisma.transaction.deleteMany({
      where: { user: { email: { in: testEmails } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: testEmails } },
    });

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    const { prisma, disconnectDatabase } = await import('../src/config/database');
    if (dbAvailable) {
      const testEmails = ['bagas@example.com', 'userb@example.com'];
      await prisma.transaction.deleteMany({
        where: { user: { email: { in: testEmails } } },
      });
      await prisma.user.deleteMany({
        where: { email: { in: testEmails } },
      });
    }
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await disconnectDatabase();
  });

  it('supports register, login, accounts, summary, transactions, goals, IDOR protection, and logout', async (t) => {
    if (!dbAvailable) {
      t.skip('PostgreSQL belum berjalan di DATABASE_URL — lewati E2E test database');
      return;
    }

    // 1. Register User A
    const regA = await request('POST', '/api/auth/register', {
      name: 'Bagas',
      email: 'bagas@example.com',
      password: 'Password123',
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.json.success, true);
    const tokenA = regA.json.data.accessToken as string;
    assert.ok(tokenA);

    // 2. Register User B (for IDOR check)
    const regB = await request('POST', '/api/auth/register', {
      name: 'User B',
      email: 'userb@example.com',
      password: 'Password123',
    });
    assert.equal(regB.status, 201);
    const tokenB = regB.json.data.accessToken as string;

    // 3. Create multiple accounts for User A
    const accBank = await request(
      'POST',
      '/api/accounts',
      { name: 'BCA Utama', type: 'BANK', initialBalance: 10_000_000 },
      tokenA,
    );
    assert.equal(accBank.status, 201);
    const bankId = accBank.json.data.id as string;

    const accInvest = await request(
      'POST',
      '/api/accounts',
      { name: 'Bibit Reksadana', type: 'INVESTMENT', initialBalance: 5_000_000 },
      tokenA,
    );
    assert.equal(accInvest.status, 201);
    const investId = accInvest.json.data.id as string;

    // 4. IDOR Check: User B cannot view User A's account
    const idorCheck = await request('GET', `/api/accounts/${bankId}`, undefined, tokenB);
    assert.equal(idorCheck.status, 404);

    // 5. Record Income & Expense & Transfer
    const txIncome = await request(
      'POST',
      '/api/transactions',
      {
        accountId: bankId,
        type: 'INCOME',
        amount: 8_000_000,
        category: 'Gaji',
        description: 'Gaji Bulanan',
      },
      tokenA,
    );
    assert.equal(txIncome.status, 201);

    const txExpense = await request(
      'POST',
      '/api/transactions',
      {
        accountId: bankId,
        type: 'EXPENSE',
        amount: 2_000_000,
        category: "' OR 1=1 --", // SQL Injection attempt stored safely as literal string
        description: 'Biaya Hidup',
      },
      tokenA,
    );
    assert.equal(txExpense.status, 201);
    assert.equal(txExpense.json.data.category, "' OR 1=1 --");

    const txTransfer = await request(
      'POST',
      '/api/transactions',
      {
        accountId: bankId,
        destinationAccountId: investId,
        type: 'TRANSFER',
        amount: 3_000_000,
        category: 'Investasi Rutin',
      },
      tokenA,
    );
    assert.equal(txTransfer.status, 201);

    // 6. Create Goal & Contribute to Goal (auto-completes when target reached)
    const goalRes = await request(
      'POST',
      '/api/goals',
      {
        name: 'Dana Darurat',
        targetAmount: 2_000_000,
        linkedAccountId: investId,
      },
      tokenA,
    );
    assert.equal(goalRes.status, 201);
    const goalId = goalRes.json.data.id as string;

    const contribRes = await request(
      'POST',
      `/api/goals/${goalId}/contribute`,
      {
        sourceAccountId: bankId,
        amount: 2_000_000,
        note: 'Setoran penuh dana darurat',
      },
      tokenA,
    );
    assert.equal(contribRes.status, 200);
    assert.equal(contribRes.json.data.goal.status, 'COMPLETED');
    assert.equal(contribRes.json.data.goal.progressPercent, 100);

    // 7. Total Summary across all accounts of User A
    // Bank: 10M + 8M - 2M - 3M - 2M = 11M
    // Invest: 5M + 3M + 2M = 10M
    // Total = 21M
    const summaryRes = await request('GET', '/api/accounts/summary', undefined, tokenA);
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.json.data.totalBalance, 21_000_000);
    assert.equal(summaryRes.json.data.activeAccountsCount, 2);
    assert.equal(summaryRes.json.data.cashflow.totalIncome, 8_000_000);
    assert.equal(summaryRes.json.data.cashflow.totalExpense, 2_000_000);
    assert.equal(summaryRes.json.data.cashflow.totalSaving, 2_000_000);

    // 8. List Accounts, Update Account, Delete Empty Account
    const listAccRes = await request('GET', '/api/accounts', undefined, tokenA);
    assert.equal(listAccRes.status, 200);
    assert.equal(listAccRes.json.data.length, 2);

    const emptyAccRes = await request(
      'POST',
      '/api/accounts',
      { name: 'Dompet Tunai', type: 'CASH', initialBalance: 0 },
      tokenA,
    );
    assert.equal(emptyAccRes.status, 201);
    const emptyAccId = emptyAccRes.json.data.id as string;

    const patchAccRes = await request(
      'PATCH',
      `/api/accounts/${emptyAccId}`,
      { name: 'Dompet Harian', isActive: false },
      tokenA,
    );
    assert.equal(patchAccRes.status, 200);
    assert.equal(patchAccRes.json.data.name, 'Dompet Harian');
    assert.equal(patchAccRes.json.data.isActive, false);

    const delEmptyAccRes = await request('DELETE', `/api/accounts/${emptyAccId}`, undefined, tokenA);
    assert.equal(delEmptyAccRes.status, 200);

    // 9. List Transactions (default query & filtered query) + Delete Transaction
    const listTxDefault = await request('GET', '/api/transactions', undefined, tokenA);
    assert.equal(listTxDefault.status, 200);
    assert.equal(listTxDefault.json.data.length, 4);
    assert.equal(listTxDefault.json.pagination.page, 1);
    assert.equal(listTxDefault.json.pagination.limit, 20);

    const listTxFiltered = await request(
      'GET',
      '/api/transactions?page=1&limit=2&type=EXPENSE',
      undefined,
      tokenA,
    );
    assert.equal(listTxFiltered.status, 200);
    assert.equal(listTxFiltered.json.data.length, 1);
    assert.equal(listTxFiltered.json.pagination.limit, 2);

    const expenseId = txExpense.json.data.id as string;
    const delTxRes = await request('DELETE', `/api/transactions/${expenseId}`, undefined, tokenA);
    assert.equal(delTxRes.status, 200);

    // 10. List, Get, Update, Delete Goal
    const listGoalsRes = await request('GET', '/api/goals', undefined, tokenA);
    assert.equal(listGoalsRes.status, 200);
    assert.equal(listGoalsRes.json.data.length, 1);

    const getGoalRes = await request('GET', `/api/goals/${goalId}`, undefined, tokenA);
    assert.equal(getGoalRes.status, 200);
    assert.equal(getGoalRes.json.data.id, goalId);

    const patchGoalRes = await request(
      'PATCH',
      `/api/goals/${goalId}`,
      { name: 'Dana Darurat 2027' },
      tokenA,
    );
    assert.equal(patchGoalRes.status, 200);
    assert.equal(patchGoalRes.json.data.name, 'Dana Darurat 2027');

    const delGoalRes = await request('DELETE', `/api/goals/${goalId}`, undefined, tokenA);
    assert.equal(delGoalRes.status, 200);

    // 11. Logout & verify token revocation
    const logoutRes = await request('POST', '/api/auth/logout', undefined, tokenA);
    assert.equal(logoutRes.status, 200);

    const afterLogout = await request('GET', '/api/auth/me', undefined, tokenA);
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.json.error?.code, 'TOKEN_REVOKED');

    // 12. Login again works
    const loginRes = await request('POST', '/api/auth/login', {
      email: 'bagas@example.com',
      password: 'Password123',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.json.data.accessToken);

    // 13. Google OAuth init redirects to Google with signed state & blocks untrusted redirect_uri
    const googleInitRes = await fetch(`${baseUrl}/api/auth/google`, {
      redirect: 'manual',
    });
    assert.equal(googleInitRes.status, 302);
    const location = googleInitRes.headers.get('location') ?? '';
    assert.ok(location.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
    const googleUrl = new URL(location);
    assert.equal(googleUrl.searchParams.get('client_id'), process.env.GOOGLE_CLIENT_ID);
    assert.equal(googleUrl.searchParams.get('redirect_uri'), process.env.GOOGLE_REDIRECT_URI);
    assert.ok(googleUrl.searchParams.get('state'));

    const openRedirectRes = await request(
      'GET',
      '/api/auth/google?redirect_uri=https://evil.example.com/steal',
    );
    assert.equal(openRedirectRes.status, 403);
    assert.equal(openRedirectRes.json.error?.code, 'REDIRECT_URI_NOT_ALLOWED');

    const badCallbackRes = await request(
      'GET',
      '/api/auth/google/callback?code=fake-code&state=invalid-state',
    );
    assert.equal(badCallbackRes.status, 400);
    assert.equal(badCallbackRes.json.error?.code, 'INVALID_OAUTH_STATE');
  });
});
