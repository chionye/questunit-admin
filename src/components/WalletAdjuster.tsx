import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Minus, Wallet } from 'lucide-react';
import { walletAdjustmentsApi } from '@/api/endpoints';
import { extractData } from '@/hooks/useApiData';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiErrorMessage } from '@/lib/utils';
import type { WalletAdjustment, WalletAdjustmentResult } from '@/types';

const naira = (n: number) => `₦${n.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

interface Props {
  userId: number | string;
  balance: number;
  commissionOwed?: number;
  onBalanceChange: (balance: number) => void;
}

// Wallet balance in the user details, with a form for an admin to add money
// to or remove money from it. The reason is shown in the user's wallet history.
export function WalletAdjuster({ userId, balance, commissionOwed, onBalanceChange }: Props) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<'credit' | 'debit'>('credit');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const { data: history } = useQuery({
    queryKey: ['walletAdjustments', String(userId)],
    queryFn: () => walletAdjustmentsApi.list(String(userId)),
  });
  const adjustments = (history ? extractData<WalletAdjustment[]>(history) : undefined) ?? [];

  const value = Number(amount);
  const validAmount = Number.isFinite(value) && value > 0;
  const tooMuch = type === 'debit' && validAmount && value > balance;
  const newBalance = validAmount ? (type === 'credit' ? balance + value : balance - value) : balance;
  const canSubmit = validAmount && !tooMuch && reason.trim().length >= 3;

  const mutation = useMutation({
    mutationFn: () => walletAdjustmentsApi.create(String(userId), { type, amount: value, reason: reason.trim() }),
    onSuccess: (res) => {
      const result = res.data?.data as WalletAdjustmentResult | undefined;
      toast.success(res.data?.message || 'Wallet updated');
      if (result) onBalanceChange(result.balance);
      setOpen(false);
      setAmount('');
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['walletAdjustments', String(userId)] });
      ['admin-users', 'requesters'].forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Failed to update the wallet')),
  });

  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
        <Wallet size={15} /> Wallet
      </h4>
      <div className="border rounded-lg p-3 bg-gray-50 flex items-center justify-between gap-3">
        <div>
          <div className="text-2xl font-bold text-gray-900">{naira(balance)}</div>
          <div className="text-xs text-gray-500 mt-0.5">
            Balance{commissionOwed ? ` · owes ${naira(commissionOwed)} commission` : ''}
          </div>
        </div>
        {!open && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            Adjust balance
          </Button>
        )}
      </div>

      {open && (
        <div className="border rounded-lg p-3 mt-2 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              size="sm"
              variant={type === 'credit' ? 'default' : 'outline'}
              onClick={() => setType('credit')}
            >
              <Plus size={14} className="mr-1" /> Add money
            </Button>
            <Button
              type="button"
              size="sm"
              variant={type === 'debit' ? 'destructive' : 'outline'}
              onClick={() => setType('debit')}
            >
              <Minus size={14} className="mr-1" /> Remove money
            </Button>
          </div>
          <div>
            <Label htmlFor="adjust-amount">Amount (₦)</Label>
            <Input
              id="adjust-amount"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="e.g. 11175"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            {tooMuch && <p className="text-xs text-red-500 mt-1">They only have {naira(balance)}.</p>}
          </div>
          <div>
            <Label htmlFor="adjust-reason">Reason</Label>
            <Textarea
              id="adjust-reason"
              maxLength={200}
              placeholder="e.g. Payment for job on 3 Dec that didn't reach the wallet"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-xs text-gray-500 mt-1">The user sees this in their wallet history.</p>
          </div>
          {validAmount && !tooMuch && (
            <p className="text-sm text-gray-700">
              New balance: <span className="font-semibold">{naira(newBalance)}</span>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setOpen(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant={type === 'debit' ? 'destructive' : 'default'}
              disabled={!canSubmit || mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending
                ? 'Saving…'
                : `${type === 'credit' ? 'Add' : 'Remove'} ${validAmount ? naira(value) : ''}`.trim()}
            </Button>
          </div>
        </div>
      )}

      {adjustments.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-semibold text-gray-500 mb-1">Past adjustments</div>
          <ul className="space-y-1">
            {adjustments.map((a) => (
              <li key={a.id} className="text-xs flex justify-between gap-3 border-b last:border-0 py-1">
                <span className="text-gray-600 truncate">
                  {new Date(a.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} · {a.reason}
                </span>
                <span className={a.type === 'credit' ? 'text-green-600 font-medium' : 'text-red-500 font-medium'}>
                  {a.type === 'credit' ? '+' : '−'}
                  {naira(a.amount)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
