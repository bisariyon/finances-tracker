'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AccountSchema, type AccountInput } from '@/lib/validations';
import {
  createAccount,
  updateAccount,
  deleteAccount,
  setDefaultAccount,
} from '@/actions/accounts-categories';
import { formatCurrency, cn } from '@/lib/utils';
import { ACCOUNT_TYPES, ACCOUNT_COLORS } from '@/lib/constants';
import { toast } from 'sonner';
import { createTransaction } from '@/actions/transactions';
import { Plus, Pencil, Trash2, ArrowLeftRight, CalendarRange, Star } from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { AccountTypeIcon } from '@/components/ui/account-icon';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { useBackClose } from '@/hooks/useBackClose';
import {
  markTransactionsMutated,
  removeAccount,
  setPrimaryAccount,
  syncDirtyFinanceData,
  upsertAccount,
  type AccountRecord,
} from '@/store/financeSlice';

const DEFAULT_COLOR = '#00b386';

type AccountData = AccountRecord;

export default function AccountsClient() {
  const dispatch = useAppDispatch();
  const reduxAccounts = useAppSelector((s) => s.finance.accounts);
  const accounts = reduxAccounts ?? [];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<AccountData | null>(null);
  const [selectedColor, setSelectedColor] = useState(DEFAULT_COLOR);
  const [isPending, startTransition] = useTransition();
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const [transferOpen, setTransferOpen] = useState(false);

  useBackClose(open, () => setOpen(false));
  useBackClose(transferOpen, () => setTransferOpen(false));
  useBackClose(!!deleteTargetId, () => setDeleteTargetId(null));
  const [transferData, setTransferData] = useState({
    fromAccountId: '',
    toAccountId: '',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<AccountInput>({
    resolver: zodResolver(AccountSchema),
    defaultValues: { name: '', type: 'bank', balance: 0, color: DEFAULT_COLOR },
  });

  const watchedType = useWatch({ control, name: 'type' });

  const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);
  const positiveSum = accounts
    .filter((a) => a.balance > 0)
    .reduce((s, a) => s + a.balance, 0);

  function pickColor(c: string) {
    setSelectedColor(c);
    setValue('color', c);
  }

  function openCreate() {
    setSelectedColor(DEFAULT_COLOR);
    reset({ name: '', type: 'bank', balance: 0, color: DEFAULT_COLOR });
    setEditing(null);
    setOpen(true);
  }

  function openEdit(acc: AccountData) {
    setSelectedColor(acc.color);
    reset({
      name: acc.name,
      type: acc.type as AccountInput['type'],
      balance: acc.balance,
      color: acc.color,
    });
    setEditing(acc);
    setOpen(true);
  }

  function openTransfer(fromId?: string) {
    const firstId = fromId || accounts[0]?._id || '';
    const secondAcc = accounts.find((a) => a._id !== firstId);
    setTransferData({
      fromAccountId: firstId,
      toAccountId: secondAcc?._id || '',
      amount: '',
      date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setTransferOpen(true);
  }

  function onTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!transferData.fromAccountId || !transferData.toAccountId) {
      toast.error('Please select both accounts');
      return;
    }
    if (transferData.fromAccountId === transferData.toAccountId) {
      toast.error('Cannot transfer to the same account');
      return;
    }
    const amt = parseFloat(transferData.amount);
    if (isNaN(amt) || amt <= 0) {
      toast.error('Enter a valid amount');
      return;
    }

    startTransition(async () => {
      try {
        await createTransaction({
          amount: amt,
          type: 'transfer',
          date: transferData.date,
          accountId: transferData.fromAccountId,
          toAccountId: transferData.toAccountId,
          tags: [],
          notes: transferData.notes,
        });
        dispatch(markTransactionsMutated());
        void dispatch(syncDirtyFinanceData());
        toast.success('Transfer successful!');
        setTransferOpen(false);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Transfer failed');
      }
    });
  }

  function onSubmit(values: AccountInput) {
    startTransition(async () => {
      try {
        if (editing) {
          const updated = (await updateAccount(editing._id, values)) as unknown as AccountData;
          dispatch(upsertAccount({ account: { ...editing, ...updated }, isEdit: true }));
          void dispatch(syncDirtyFinanceData());
          toast.success('Account updated!');
        } else {
          const created = (await createAccount(values)) as unknown as AccountData;
          dispatch(upsertAccount({ account: created }));
          void dispatch(syncDirtyFinanceData());
          toast.success('Account created!');
        }
        setOpen(false);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong');
      }
    });
  }

  async function handleSetDefault(id: string) {
    dispatch(setPrimaryAccount(id));
    try {
      await setDefaultAccount(id);
      void dispatch(syncDirtyFinanceData());
      toast.success('Primary account updated');
    } catch {
      void dispatch(syncDirtyFinanceData({ forceAll: true }));
      toast.error('Failed to set primary account');
    }
  }

  function confirmDeleteAccount() {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    startTransition(async () => {
      try {
        await deleteAccount(id);
        dispatch(removeAccount(id));
        void dispatch(syncDirtyFinanceData());
        setDeleteTargetId(null);
        toast.success('Account deleted');
      } catch {
        toast.error('Delete failed');
      }
    });
  }

  if (reduxAccounts === null) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-32 w-full rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">
            Accounts
          </h1>
          <p className="text-[#6b7280] text-xs mt-0.5">
            Balances, net worth split, and internal transfers
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Link
            href="/monthly-balances"
            prefetch={true}
            className="inline-flex items-center gap-2 px-4 h-9 rounded-full text-xs font-medium bg-white border border-[#e5e7eb] text-[#374151] hover:bg-[#f3f4f6] transition-colors"
          >
            <CalendarRange size={14} className="text-[#009e76]" /> Statements
          </Link>
          {accounts.length >= 2 && (
            <Button
              onClick={() => openTransfer()}
              variant="outline"
              className="h-9 px-4 rounded-full text-xs font-medium bg-white border-[#e5e7eb] text-[#374151] hover:bg-[#f3f4f6] gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight size={14} /> Transfer
            </Button>
          )}
          <Button
            onClick={openCreate}
            className="h-9 px-4 rounded-full text-xs font-semibold bg-[#00b386] hover:bg-[#009e76] text-white gap-1.5 cursor-pointer"
          >
            <Plus size={15} /> New Account
          </Button>
        </div>
      </div>

      {/* Net Worth & Allocation Bar */}
      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <p className="text-xs font-medium text-[#6b7280]">Combined Net Worth</p>
            <p
              className={cn(
                'text-3xl font-semibold tracking-tight tabular-nums mt-1',
                totalBalance < 0 ? 'text-[#df473c]' : 'text-[#181a20]',
              )}
            >
              {formatCurrency(totalBalance)}
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-medium bg-[#f3f4f6] text-[#5e6472] tabular-nums">
            {accounts.length} account{accounts.length !== 1 ? 's' : ''}
          </span>
        </div>

        {positiveSum > 0 && (
          <div className="mt-5 pt-4 border-t border-[#f0f2f5]">
            <div className="h-2.5 w-full rounded-full overflow-hidden flex gap-0.5 bg-[#f3f4f6]">
              {accounts
                .filter((a) => a.balance > 0)
                .map((acc) => (
                  <div
                    key={acc._id}
                    style={{
                      width: `${(acc.balance / positiveSum) * 100}%`,
                      background: acc.color,
                    }}
                  />
                ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
              {accounts
                .filter((a) => a.balance > 0)
                .map((acc) => (
                  <span
                    key={acc._id}
                    className="inline-flex items-center gap-1.5 text-[11px] text-[#5e6472] tabular-nums"
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: acc.color }}
                    />
                    {acc.name} ({Math.round((acc.balance / positiveSum) * 100)}%)
                  </span>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* Accounts Grid */}
      {accounts.length === 0 ? (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-16 text-center space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <p className="text-[#6b7280] text-sm">
            No accounts yet. Add your first account to get started.
          </p>
          <Button
            onClick={openCreate}
            className="h-9 px-5 rounded-full text-xs font-semibold bg-[#00b386] hover:bg-[#009e76] text-white cursor-pointer"
          >
            Add Account
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {accounts.map((acc) => {
            const share =
              positiveSum > 0 && acc.balance > 0
                ? Math.round((acc.balance / positiveSum) * 100)
                : 0;
            return (
              <div
                key={acc._id}
                className="rounded-2xl border border-[#e5e7eb] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:border-[#d1d5db] transition-colors flex flex-col justify-between gap-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb] shrink-0"
                      style={{ color: acc.color }}
                    >
                      <AccountTypeIcon type={acc.type} size={17} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-[#181a20] font-semibold text-sm truncate">
                          {acc.name}
                        </p>
                        {acc.isDefault && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#00b386]/10 text-[#008f6b] shrink-0">
                            <Star size={9} className="fill-current" /> Primary
                          </span>
                        )}
                      </div>
                      <p className="text-[#8b92a0] text-xs capitalize mt-0.5">
                        {acc.type.replace('_', ' ')} · {share}% share
                      </p>
                    </div>
                  </div>

                  <div className="flex gap-1 shrink-0">
                    <button
                      onClick={() => openEdit(acc)}
                      aria-label="Edit account"
                      className="w-7 h-7 rounded-full hover:bg-[#f3f4f6] text-[#8b92a0] hover:text-[#181a20] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      onClick={() => setDeleteTargetId(acc._id)}
                      aria-label="Delete account"
                      className="w-7 h-7 rounded-full hover:bg-[#f3f4f6] text-[#8b92a0] hover:text-[#df473c] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-[11px] text-[#8b92a0] mb-0.5">Current Balance</p>
                  <p
                    className={cn(
                      'text-2xl font-semibold tabular-nums',
                      acc.balance < 0 ? 'text-[#df473c]' : 'text-[#181a20]',
                    )}
                  >
                    {formatCurrency(acc.balance)}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#f0f2f5]">
                  {accounts.length >= 2 ? (
                    <button
                      type="button"
                      onClick={() => openTransfer(acc._id)}
                      className="text-xs font-medium text-[#5e6472] hover:text-[#009e76] inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <ArrowLeftRight size={12} /> Send money
                    </button>
                  ) : (
                    <span />
                  )}

                  {!acc.isDefault && (
                    <button
                      type="button"
                      onClick={() => handleSetDefault(acc._id)}
                      className="text-xs font-medium text-[#8b92a0] hover:text-[#009e76] transition-colors cursor-pointer"
                    >
                      Make primary
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-Over Add/Edit Account Sheet */}
      <Sheet open={open} onOpenChange={setOpen} disablePointerDismissal>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit Account' : 'Create Account'}</SheetTitle>
            <SheetDescription>
              {editing
                ? 'Updating balance logs an automatic adjustment transaction'
                : 'Add a bank account, wallet, cash, or investment account'}
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
          >
            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Account Name
              </label>
              <Input
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                placeholder="e.g. HDFC Savings"
                {...register('name')}
              />
              {errors.name && (
                <p className="text-xs text-[#df473c] mt-1">{errors.name.message}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                Account Type
              </label>
              <input type="hidden" {...register('type')} />
              <div className="flex flex-wrap gap-2">
                {ACCOUNT_TYPES.map((t) => {
                  const selected = watchedType === t.value;
                  return (
                    <button
                      type="button"
                      key={t.value}
                      onClick={() =>
                        setValue('type', t.value as AccountInput['type'], {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                      className={cn(
                        'px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[#00b386]/10 border-[#00b386] text-[#008f6b]'
                          : 'bg-white border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              {errors.type && (
                <p className="text-xs text-[#df473c] mt-1">{errors.type.message}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                {editing ? 'Current Balance (₹)' : 'Opening Balance (₹)'}
              </label>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20] tabular-nums"
                {...register('balance', { valueAsNumber: true })}
              />
              {errors.balance && (
                <p className="text-xs text-[#df473c] mt-1">{errors.balance.message}</p>
              )}
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                Color Tag
              </label>
              <input type="hidden" {...register('color')} />
              <div className="flex flex-wrap gap-2.5">
                {ACCOUNT_COLORS.map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => pickColor(c)}
                    className={cn(
                      'w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer',
                      selectedColor === c ? 'border-[#181a20] scale-110' : 'border-transparent',
                    )}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white font-semibold cursor-pointer"
              >
                {isPending
                  ? 'Saving...'
                  : editing
                    ? 'Save Changes'
                    : 'Create Account'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Slide-Over Transfer Sheet */}
      <Sheet open={transferOpen} onOpenChange={setTransferOpen} disablePointerDismissal>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Self Transfer</SheetTitle>
            <SheetDescription>Move funds between your own accounts</SheetDescription>
          </SheetHeader>

          <form
            onSubmit={onTransferSubmit}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
          >
            <div className="rounded-2xl bg-[#f7f8fa] border border-[#e5e7eb] p-4 text-center">
              <label className="text-[11px] uppercase tracking-wider text-[#6b7280] font-medium block mb-1">
                Transfer Amount (INR)
              </label>
              <div className="flex items-center justify-center gap-1">
                <span className="text-2xl font-semibold text-[#6b7280]">₹</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  required
                  min="0.01"
                  value={transferData.amount}
                  onChange={(e) =>
                    setTransferData((p) => ({ ...p, amount: e.target.value }))
                  }
                  placeholder="0"
                  className="w-44 bg-transparent text-center text-3xl font-semibold text-[#181a20] tabular-nums focus:outline-none placeholder:text-[#9ca3af]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                From Account
              </label>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a) => {
                  const selected = transferData.fromAccountId === a._id;
                  return (
                    <button
                      type="button"
                      key={a._id}
                      onClick={() =>
                        setTransferData((p) => ({ ...p, fromAccountId: a._id }))
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[#00b386]/10 border-[#00b386] text-[#008f6b]'
                          : 'bg-white border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
                      )}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-2 block">
                To Account
              </label>
              <div className="flex flex-wrap gap-2">
                {accounts.map((a) => {
                  const selected = transferData.toAccountId === a._id;
                  return (
                    <button
                      type="button"
                      key={a._id}
                      onClick={() =>
                        setTransferData((p) => ({ ...p, toAccountId: a._id }))
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-[#5367ff]/10 border-[#5367ff] text-[#5367ff]'
                          : 'bg-white border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
                      )}
                    >
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Date
              </label>
              <DatePicker
                ariaLabel="Transfer date"
                value={transferData.date}
                onChange={(val) =>
                  setTransferData((p) => ({ ...p, date: val }))
                }
              />
            </div>

            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Notes (optional)
              </label>
              <Input
                value={transferData.notes}
                onChange={(e) =>
                  setTransferData((p) => ({ ...p, notes: e.target.value }))
                }
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                placeholder="e.g. Monthly savings transfer..."
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={isPending}
                className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white font-semibold cursor-pointer"
              >
                {isPending ? 'Processing...' : 'Confirm Transfer'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleteTargetId}
        onOpenChange={(next) => {
          if (!next) setDeleteTargetId(null);
        }}
        title="Delete Account?"
        description="This removes the account from your list. Existing transactions linked to this account will remain."
        confirmLabel="Delete Account"
        isPending={isPending}
        onConfirm={confirmDeleteAccount}
      />
    </div>
  );
}
