import { PrismaService } from '../../database/prisma.service';
import { AuthRepository } from './auth.repository';

describe('AuthRepository failed-login counter', () => {
  it('uses a database increment and locks at the fifth failed login in the same transaction', async () => {
    const update = jest.fn()
      .mockResolvedValueOnce({ failedLoginCount: 4 })
      .mockResolvedValueOnce({ failedLoginCount: 5 })
      .mockImplementationOnce(async ({ data }) => ({ failedLoginCount: 5, ...data }));
    const transaction = jest.fn((fn) => fn({ user: { update } }));
    const repository = new AuthRepository({ $transaction: transaction } as unknown as PrismaService);

    await expect(repository.incrementFailedLogin('synthetic-user')).resolves.toMatchObject({ failedLoginCount: 4 });
    expect(update).toHaveBeenCalledTimes(1);
    const beforeLock = Date.now();
    const locked = await repository.incrementFailedLogin('synthetic-user');
    expect(update).toHaveBeenNthCalledWith(2, {
      where: { id: 'synthetic-user' },
      data: { failedLoginCount: { increment: 1 } },
    });
    expect(update).toHaveBeenNthCalledWith(3, {
      where: { id: 'synthetic-user' },
      data: { lockedUntil: locked.lockedUntil },
    });
    expect(locked.lockedUntil?.getTime()).toBeGreaterThanOrEqual(beforeLock + 15 * 60_000);
    expect(transaction).toHaveBeenCalledTimes(2);
  });
});
