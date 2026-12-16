import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const list = vi.fn();
const create = vi.fn();
vi.mock('@/api/endpoints', () => ({
  walletAdjustmentsApi: {
    list: (...a: unknown[]) => list(...a),
    create: (...a: unknown[]) => create(...a),
  },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import { WalletAdjuster } from '@/components/WalletAdjuster';

const renderAdjuster = (onBalanceChange = vi.fn()) => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WalletAdjuster userId={7} balance={2500} commissionOwed={0} onBalanceChange={onBalanceChange} />
    </QueryClientProvider>,
  );
  return onBalanceChange;
};

beforeEach(() => {
  list.mockReset().mockResolvedValue({
    data: { success: true, data: [{ id: 1, type: 'credit', amount: 500, reason: 'Refund for cancelled job', adminId: 1, balanceAfter: 2500, createdAt: '2026-12-01T10:00:00Z' }] },
  });
  create.mockReset().mockResolvedValue({
    data: { success: true, message: '₦11,175 added to the wallet', data: { balance: 13675, transactionId: 9, type: 'credit', amount: 11175 } },
  });
});

describe('adjusting a wallet balance', () => {
  it('shows the balance and past adjustments', async () => {
    renderAdjuster();
    expect(screen.getByText('₦2,500')).toBeInTheDocument();
    expect(await screen.findByText(/Refund for cancelled job/)).toBeInTheDocument();
  });

  it('adds money with a reason and updates the balance', async () => {
    const user = userEvent.setup();
    const onBalanceChange = renderAdjuster();

    await user.click(screen.getByRole('button', { name: 'Adjust balance' }));
    await user.type(screen.getByLabelText('Amount (₦)'), '11175');
    expect(screen.getByRole('button', { name: 'Add ₦11,175' })).toBeDisabled();
    await user.type(screen.getByLabelText('Reason'), 'Unpaid job from 3 Dec');
    expect(screen.getByText('₦13,675')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add ₦11,175' }));

    await waitFor(() => expect(onBalanceChange).toHaveBeenCalledWith(13675));
    expect(create).toHaveBeenCalledWith('7', { type: 'credit', amount: 11175, reason: 'Unpaid job from 3 Dec' });
  });

  it("won't remove more than the balance", async () => {
    const user = userEvent.setup();
    renderAdjuster();

    await user.click(screen.getByRole('button', { name: 'Adjust balance' }));
    await user.click(screen.getByRole('button', { name: /Remove money/ }));
    await user.type(screen.getByLabelText('Amount (₦)'), '3000');
    await user.type(screen.getByLabelText('Reason'), 'Paid twice');

    expect(screen.getByText('They only have ₦2,500.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove ₦3,000' })).toBeDisabled();
    expect(create).not.toHaveBeenCalled();
  });
});
