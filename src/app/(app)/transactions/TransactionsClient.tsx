'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TransactionSchema, type TransactionInput } from '@/lib/validations';
import {
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getTransactions,
} from '@/actions/transactions';
import { formatCurrency, formatDate, evaluateAmountExpression, cn } from '@/lib/utils';
import { TRANSACTION_TYPES } from '@/lib/constants';
import { toast } from 'sonner';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  RotateCcw,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { FancySelect } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { hasActiveDialog, useBackClose } from '@/hooks/useBackClose';
import {
  addOptimisticTransaction,
  markTransactionsMutated,
  removeOptimisticTransaction,
  resolveOptimisticTransaction,
  rollbackOptimisticTransaction,
  setLedgerView,
  setTransactionsDefault,
  syncDirtyFinanceData,
  updateOptimisticTransaction,
  type TransactionRecord,
} from '@/store/financeSlice';

// ─── Types ────────────────────────────────────────────────────────────────────
type AccountRef = { _id: string; name: string };
type CategoryRef = { _id: string; name: string; type: string; color?: string };
type MerchantRef = {
  _id: string;
  canonicalName: string;
  aliases?: string[];
  categoryId?: { _id: string; name: string } | string;
  usageCount?: number;
};
type TransactionRow = {
  _id: string;
  amount: number;
  type: string;
  date: string;
  merchantName?: string;
  notes?: string;
  tags?: string[];
  accountId?: AccountRef | null;
  toAccountId?: AccountRef | string | null;
  categoryId?: CategoryRef | null;
  merchantId?: MerchantRef | string | null;
  _pending?: boolean;
};

let optimisticTxCounter = 0;
function createOptimisticTxId(): string {
  optimisticTxCounter += 1;
  return `temp-${optimisticTxCounter}`;
}

function TxCircleIcon({ type, pending }: { type: string; pending?: boolean }) {
  if (pending) {
    return (
      <div
        title="Saving transaction..."
        className="w-10 h-10 rounded-full bg-[#f59e0b]/15 text-[#d97706] border border-[#f59e0b]/30 flex items-center justify-center shrink-0"
      >
        <LoaderCircle size={16} className="animate-spin" />
      </div>
    );
  }
  const isPositive = type === 'income' || type === 'repayment';
  if (type === 'transfer') {
    return (
      <div className="w-10 h-10 rounded-full bg-[#5367ff]/10 text-[#5367ff] flex items-center justify-center shrink-0">
        <ArrowLeftRight size={16} />
      </div>
    );
  }
  if (type === 'refund') {
    return (
      <div className="w-10 h-10 rounded-full bg-[#f59e0b]/10 text-[#d97706] flex items-center justify-center shrink-0">
        <RotateCcw size={16} />
      </div>
    );
  }
  if (isPositive) {
    return (
      <div className="w-10 h-10 rounded-full bg-[#00b386]/10 text-[#009e76] flex items-center justify-center shrink-0">
        <ArrowDownLeft size={16} />
      </div>
    );
  }
  return (
    <div className="w-10 h-10 rounded-full bg-[#f3f4f6] text-[#5e6472] flex items-center justify-center shrink-0">
      <ArrowUpRight size={16} />
    </div>
  );
}

function getDayGroupLabel(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const key = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const dKey = key(d);
  if (dKey === key(now)) return `Today · ${formatDate(d)}`;
  if (dKey === key(yesterday)) return `Yesterday · ${formatDate(d)}`;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function TransactionsClient() {
  const dispatch = useAppDispatch();
  const accounts = (useAppSelector((s) => s.finance.accounts) ?? []) as AccountRef[];
  const categories = (useAppSelector((s) => s.finance.categories) ?? []) as CategoryRef[];
  const merchants = (useAppSelector((s) => s.finance.merchants) ?? []) as MerchantRef[];
  const transactionsDefault = useAppSelector((s) => s.finance.transactionsDefault);
  const ledgerView = useAppSelector((s) => s.finance.ledgerView);
  const reduxAccounts = useAppSelector((s) => s.finance.accounts);
  const defaultAccountId =
    (reduxAccounts?.find((a) => a.isDefault === true)?._id ?? accounts[0]?._id ?? '');

  const { page, filterType, filterAccount, filterCategory, filterDate, usingFiltered, filteredRows, filteredTotal } =
    ledgerView;
  const [search, setSearch] = useState(ledgerView.search);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionRow | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingDirection, setLoadingDirection] = useState<'previous' | 'next' | 'reset' | null>(null);
  const [merchantSuggestions, setMerchantSuggestions] = useState<MerchantRef[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [txType, setTxType] = useState<TransactionInput['type']>('expense');
  const [amountInput, setAmountInput] = useState('');
  const amountInputRef = useRef<HTMLInputElement>(null);
  const [selectedTxDetails, setSelectedTxDetails] = useState<TransactionRow | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Android / Browser Back-button guard:
  // 1) Closing any open sheet/dialog pops only that dialog.
  // 2) Pressing Back on /transactions with no dialog open does nothing (does not leave /transactions).
  useEffect(() => {
    if (!window.history.state?.__fintrackLedgerGuard) {
      window.history.pushState(
        { ...window.history.state, __fintrackLedgerGuard: true },
        '',
      );
    }
    const handleLedgerBack = (e: PopStateEvent) => {
      if (hasActiveDialog()) return;
      if (!e.state?.__fintrackLedgerGuard) {
        window.history.pushState({ ...e.state, __fintrackLedgerGuard: true }, '');
      }
    };
    window.addEventListener('popstate', handleLedgerBack);
    return () => window.removeEventListener('popstate', handleLedgerBack);
  }, []);

  useBackClose(!!selectedTxDetails, () => setSelectedTxDetails(null));
  useBackClose(open, () => setOpen(false));
  useBackClose(!!deleteTargetId, () => setDeleteTargetId(null));

  const limit = 30;
  const transactions = useMemo<TransactionRow[]>(
    () =>
      usingFiltered
        ? (filteredRows as TransactionRow[])
        : ((transactionsDefault?.transactions as TransactionRow[] | undefined) ?? []),
    [usingFiltered, filteredRows, transactionsDefault],
  );
  const total = usingFiltered ? filteredTotal : (transactionsDefault?.total ?? 0);
  const totalPages = Math.ceil(total / limit);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors },
  } = useForm<TransactionInput>({
    resolver: zodResolver(TransactionSchema),
    defaultValues: {
      amount: 0,
      type: 'expense',
      date: new Date().toISOString().split('T')[0],
      accountId: defaultAccountId ?? accounts[0]?._id ?? '',
      tags: [],
      notes: '',
    },
  });

  const watchedCategoryId = useWatch({ control, name: 'categoryId' });
  const watchedAccountId = useWatch({ control, name: 'accountId' });
  const watchedToAccountId = useWatch({ control, name: 'toAccountId' });
  const watchedDate = useWatch({ control, name: 'date' });
  const watchedMerchantName = useWatch({ control, name: 'merchantName' });
  const watchedMerchantId = useWatch({ control, name: 'merchantId' });

  // ── Loaders ────────────────────────────────────────────────────────────────
  function getLocalDayRange(dateStr: string) {
    if (!dateStr) return {};
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return {};
    const start = new Date(y, m - 1, d, 0, 0, 0, 0);
    const end = new Date(y, m - 1, d, 23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }

  async function load(
    p: number,
    s: string,
    fType: string,
    fAcc: string,
    fCat: string,
    fDate: string,
  ) {
    const isDefaultQuery = p === 1 && !s && !fType && !fAcc && !fCat && !fDate;
    setIsLoading(true);
    try {
      const dayRange = getLocalDayRange(fDate);
      const res = await getTransactions({
        page: p,
        limit,
        search: s || undefined,
        type: fType || undefined,
        accountId: fAcc || undefined,
        categoryId: fCat || undefined,
        date: fDate || undefined,
        ...dayRange,
      });
      if (isDefaultQuery) {
        dispatch(
          setTransactionsDefault({
            transactions: res.transactions as TransactionRecord[],
            total: res.total,
          }),
        );
        dispatch(
          setLedgerView({
            page: 1,
            search: '',
            filterType: '',
            filterAccount: '',
            filterCategory: '',
            filterDate: '',
            usingFiltered: false,
            filteredRows: [],
            filteredTotal: 0,
          }),
        );
      } else {
        dispatch(
          setLedgerView({
            page: p,
            search: s,
            filterType: fType,
            filterAccount: fAcc,
            filterCategory: fCat,
            filterDate: fDate,
            usingFiltered: true,
            filteredRows: res.transactions as TransactionRecord[],
            filteredTotal: res.total,
          }),
        );
      }
    } finally {
      setIsLoading(false);
    }
  }

  async function changePage(direction: 'previous' | 'next' | 'reset') {
    setLoadingDirection(direction);
    try {
      const targetPage =
        direction === 'reset'
          ? 1
          : page + (direction === 'next' ? 1 : -1);
      await load(
        targetPage,
        search,
        filterType,
        filterAccount,
        filterCategory,
        filterDate,
      );
    } finally {
      setLoadingDirection(null);
    }
  }

  const groupedTransactions = useMemo(() => {
    const groups: {
      key: string;
      label: string;
      net: number;
      items: TransactionRow[];
    }[] = [];
    const map = new Map<string, (typeof groups)[number]>();

    for (const tx of transactions) {
      const d = new Date(tx.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      let group = map.get(key);
      if (!group) {
        group = { key, label: getDayGroupLabel(tx.date), net: 0, items: [] };
        map.set(key, group);
        groups.push(group);
      }
      group.items.push(tx);
      if (tx.type === 'income' || tx.type === 'refund' || tx.type === 'repayment') {
        group.net += tx.amount;
      } else if (tx.type !== 'transfer') {
        group.net -= tx.amount;
      }
    }
    return groups;
  }, [transactions]);

  // ── Sheet helpers ──────────────────────────────────────────────────────────
  function openCreate() {
    const defaultType: TransactionInput['type'] = 'expense';
    setTxType(defaultType);
    setAmountInput('');
    reset({
      amount: 0,
      type: defaultType,
      date: new Date().toISOString().split('T')[0],
      accountId: defaultAccountId ?? accounts[0]?._id ?? '',
      tags: [],
      notes: '',
    });
    setEditing(null);
    setOpen(true);
  }

  function openEdit(tx: TransactionRow) {
    const type = tx.type as TransactionInput['type'];
    setTxType(type);
    setAmountInput(String(tx.amount));
    reset({
      amount: tx.amount,
      type,
      date: new Date(tx.date).toISOString().split('T')[0],
      accountId: tx.accountId?._id ?? '',
      toAccountId:
        typeof tx.toAccountId === 'object' ? tx.toAccountId?._id : tx.toAccountId,
      categoryId: tx.categoryId?._id,
      merchantName: tx.merchantName ?? '',
      merchantId:
        typeof tx.merchantId === 'object' ? tx.merchantId?._id : tx.merchantId,
      tags: tx.tags ?? [],
      notes: tx.notes ?? '',
    });
    setSelectedTxDetails(null);
    setEditing(tx);
    setOpen(true);
  }

  function pickType(t: TransactionInput['type']) {
    setTxType(t);
    setValue('type', t);
  }

  // ── Merchant autocomplete ──────────────────────────────────────────────────
  function handleMerchantInput(val: string) {
    setValue('merchantName', val);
    setValue('merchantId', '');
    const query = val.trim().toLowerCase();
    if (!query) {
      setMerchantSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setMerchantSuggestions(
      merchants
        .filter(
          (merchant) =>
            merchant.canonicalName.toLowerCase().includes(query) ||
            merchant.aliases?.some((alias) => alias.toLowerCase().includes(query)),
        )
        .sort((a, b) => (b.usageCount ?? 0) - (a.usageCount ?? 0))
        .slice(0, 8),
    );
    setShowSuggestions(true);
  }

  function selectMerchant(m: MerchantRef) {
    setValue('merchantName', m.canonicalName, { shouldDirty: true });
    setValue('merchantId', m._id, { shouldDirty: true });
    const catId =
      typeof m.categoryId === 'object'
        ? m.categoryId?._id
        : typeof m.categoryId === 'string'
          ? m.categoryId
          : undefined;
    if (catId) setValue('categoryId', catId, { shouldDirty: true, shouldValidate: true });
    setShowSuggestions(false);
    setMerchantSuggestions([]);
  }

  function buildOptimisticRow(id: string, values: TransactionInput, pending: boolean): TransactionRecord {
    const acc = reduxAccounts?.find((a) => a._id === values.accountId) ?? null;
    const toAcc = values.toAccountId
      ? reduxAccounts?.find((a) => a._id === values.toAccountId) ?? null
      : null;
    const cat = values.categoryId
      ? categories.find((c) => c._id === values.categoryId)
      : undefined;
    const merch = values.merchantId
      ? merchants.find((m) => m._id === values.merchantId)
      : undefined;

    return {
      _id: id,
      amount: values.amount,
      type: values.type,
      date: new Date(values.date).toISOString(),
      accountId: acc
        ? { _id: acc._id, name: acc.name, type: acc.type, color: acc.color }
        : null,
      toAccountId: toAcc
        ? { _id: toAcc._id, name: toAcc.name, type: toAcc.type, color: toAcc.color }
        : null,
      categoryId: cat
        ? { _id: cat._id, name: cat.name, color: cat.color ?? '#6b7280', icon: 'Circle' }
        : null,
      merchantId: merch
        ? { _id: merch._id, canonicalName: merch.canonicalName, aliases: merch.aliases ?? [] }
        : null,
      merchantName: values.merchantName?.trim() || undefined,
      tags: values.tags ?? [],
      notes: values.notes?.trim() || undefined,
      _pending: pending,
    };
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  function onSubmit(values: TransactionInput) {
    const isTransfer = (txType as string) === 'transfer';
    if (!isTransfer) {
      const hasMerchantName = !!values.merchantName?.trim();
      const hasMerchantId = !!values.merchantId;
      const hasCategory = !!values.categoryId && values.categoryId !== '';

      if (hasMerchantName && !hasMerchantId) {
        toast.error(
          'Please select an existing merchant from the suggestions list. New merchants must be added on the Categories page first.',
        );
        return;
      }

      if (!hasMerchantId && !hasCategory) {
        toast.error('A category is required when no merchant is selected.');
        return;
      }
    }

    if (editing) {
      const prevRow = editing;
      const optimisticUpdated = buildOptimisticRow(prevRow._id, values, true);
      setOpen(false);
      dispatch(updateOptimisticTransaction(optimisticUpdated));

      void (async () => {
        try {
          await updateTransaction(
            prevRow._id,
            values as Parameters<typeof updateTransaction>[1],
          );
          dispatch(updateOptimisticTransaction({ ...optimisticUpdated, _pending: false }));
          dispatch(markTransactionsMutated());
          void dispatch(syncDirtyFinanceData());
          toast.success('Transaction updated!');
        } catch (e: unknown) {
          dispatch(updateOptimisticTransaction({ ...(prevRow as TransactionRecord), _pending: false }));
          toast.error(e instanceof Error ? e.message : 'Failed to update transaction');
        }
      })();
      return;
    }

    const tempId = createOptimisticTxId();
    const optimisticTx = buildOptimisticRow(tempId, values, true);

    setOpen(false);
    dispatch(addOptimisticTransaction(optimisticTx));

    void (async () => {
      try {
        const created = (await createTransaction(
          values as Parameters<typeof createTransaction>[0],
        )) as { _id?: string } | null;
        const savedId = created?._id ? String(created._id) : tempId;
        dispatch(resolveOptimisticTransaction({ tempId, savedId }));
        dispatch(
          markTransactionsMutated({
            merchantTouched: Boolean(values.merchantId),
          }),
        );
        void dispatch(syncDirtyFinanceData());
        toast.success('Transaction added!');
      } catch (e: unknown) {
        dispatch(rollbackOptimisticTransaction(tempId));
        toast.error(e instanceof Error ? e.message : 'Failed to save transaction');
      }
    })();
  }

  function confirmDeleteTransaction() {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    const snapshot = transactions.find((t) => t._id === id);
    setDeleteTargetId(null);
    setSelectedTxDetails(null);
    dispatch(removeOptimisticTransaction(id));

    void (async () => {
      try {
        await deleteTransaction(id);
        dispatch(markTransactionsMutated());
        void dispatch(syncDirtyFinanceData());
        toast.success('Transaction deleted');
      } catch {
        if (snapshot) {
          dispatch(addOptimisticTransaction({ ...(snapshot as TransactionRecord), _pending: false }));
        }
        toast.error('Failed to delete transaction');
      }
    })();
  }

  async function applyFilter(type?: string, acc?: string, cat?: string, date?: string) {
    const t = type ?? filterType;
    const a = acc ?? filterAccount;
    const c = cat ?? filterCategory;
    const d = date ?? filterDate;
    dispatch(
      setLedgerView({
        filterType: t,
        filterAccount: a,
        filterCategory: c,
        filterDate: d,
      }),
    );
    await load(1, search, t, a, c, d);
  }

  const { onChange: handleFormMerchantChange, ...merchantRegisterProps } =
    register('merchantName');

  const hasFilters = Boolean(
    filterType || filterAccount || filterCategory || filterDate || search,
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Sticky Header */}
      <div className="sticky top-16 z-30 -mx-4 px-4 md:-mx-8 md:px-8 -mt-3 py-3 bg-[#f7f8fa]/95 backdrop-blur-md border-b border-[#e5e7eb]/70 flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">
            Passbook
          </h1>
          <p className="text-[#6b7280] text-xs mt-0.5 tabular-nums">
            {total} recorded entries
          </p>
        </div>

        <Button
          type="button"
          onClick={openCreate}
          className="h-10 px-5 rounded-full text-xs font-semibold bg-[#00b386] hover:bg-[#009e76] text-white gap-1.5 cursor-pointer transition-transform active:scale-[0.98]"
        >
          <Plus size={16} /> Record Entry
        </Button>
      </div>

      {/* Underline Type Tabs */}
      <div className="flex items-center gap-5 border-b border-[#e5e7eb] overflow-x-auto overflow-y-hidden [&::-webkit-scrollbar]:hidden">
        {[{ value: '', label: 'All' }, ...TRANSACTION_TYPES].map((t) => {
          const active = filterType === t.value;
          return (
            <button
              key={t.value || 'all'}
              type="button"
              onClick={() => applyFilter(t.value, undefined, undefined, undefined)}
              className={cn(
                'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap shrink-0',
                active
                  ? 'border-[#00b386] text-[#181a20]'
                  : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Clean Single-Row Search & Filter Strip */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search
            size={14}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8b92a0]"
          />
          <input
            className="w-full h-9 pl-9 pr-4 bg-white border border-[#e5e7eb] rounded-full text-xs text-[#181a20] placeholder:text-[#8b92a0] focus:outline-none focus:border-[#00b386]"
            placeholder="Search merchant or note..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(
                1,
                e.target.value,
                filterType,
                filterAccount,
                filterCategory,
                filterDate,
              );
            }}
          />
        </div>

        <DatePicker
          pill
          allowClear
          ariaLabel="Filter by date"
          placeholder="Filter by date"
          value={filterDate}
          onChange={(val) => applyFilter(undefined, undefined, undefined, val)}
        />

        <FancySelect
          pill
          ariaLabel="Filter by account"
          value={filterAccount}
          onValueChange={(val) => applyFilter(undefined, val, undefined, undefined)}
          options={[
            { value: '', label: 'All Accounts' },
            ...accounts.map((a) => ({ value: a._id, label: a.name })),
          ]}
        />

        <FancySelect
          pill
          ariaLabel="Filter by category"
          value={filterCategory}
          onValueChange={(val) => applyFilter(undefined, undefined, val, undefined)}
          options={[
            { value: '', label: 'All Categories' },
            ...categories.map((c) => ({
              value: c._id,
              label: c.name,
              color: c.color,
            })),
          ]}
        />

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              load(1, '', '', '', '', '');
            }}
            className="h-9 px-3.5 text-xs text-[#374151] flex items-center gap-1.5 border border-[#e5e7eb] bg-white rounded-full hover:bg-[#f3f4f6] transition-colors cursor-pointer"
          >
            <X size={12} /> Clear
          </button>
        )}
      </div>

      {/* Date-Grouped Passbook Feed */}
      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-2xl" />
          ))}
        </div>
      ) : groupedTransactions.length === 0 ? (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white py-16 text-center space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <p className="text-[#6b7280] text-sm">
            {hasFilters
              ? 'No transactions match the selected filters.'
              : 'No transactions recorded yet.'}
          </p>
          {!hasFilters && (
            <Button
              type="button"
              onClick={openCreate}
              className="rounded-full h-9 px-5 bg-[#00b386] hover:bg-[#009e76] text-white text-xs font-semibold cursor-pointer"
            >
              Add First Transaction
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {groupedTransactions.map((group) => (
            <div
              key={group.key}
              className="rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden"
            >
              {/* Day Header */}
              <div className="px-5 py-3 bg-[#f9fafb] border-b border-[#f0f2f5] flex items-center justify-between">
                <span className="text-xs font-medium text-[#5e6472]">{group.label}</span>
                <span
                  className={cn(
                    'text-xs font-semibold tabular-nums',
                    group.net > 0 ? 'text-[#009e76]' : 'text-[#5e6472]',
                  )}
                >
                  {group.net > 0 ? '+' : ''}
                  {formatCurrency(group.net)}
                </span>
              </div>

              {/* Clean, Uncluttered Passbook Rows */}
              <div className="divide-y divide-[#f0f2f5]">
                {group.items.map((tx) => {
                  const isPositive =
                    tx.type === 'income' ||
                    tx.type === 'refund' ||
                    tx.type === 'repayment';
                  const isTransfer = tx.type === 'transfer';

                  const title = isTransfer
                    ? (() => {
                      const dest =
                        tx.toAccountId && typeof tx.toAccountId === 'object'
                          ? tx.toAccountId.name
                          : '';
                      return dest ? `Transfer to ${dest}` : 'Self Transfer';
                    })()
                    : tx.type === 'income'
                      ? tx.categoryId?.name || tx.notes || 'Income'
                      : tx.merchantName || tx.notes || tx.categoryId?.name || '—';

                  const subtitleParts = [
                    tx.accountId?.name,
                    !isTransfer ? tx.categoryId?.name : undefined,
                  ].filter(Boolean);

                  return (
                    <div
                      key={tx._id}
                      onClick={() => {
                        if (!tx._pending) setSelectedTxDetails(tx);
                      }}
                      className={cn(
                        'flex items-center justify-between gap-4 px-5 py-4 transition-colors group',
                        tx._pending ? 'opacity-85 cursor-default' : 'hover:bg-[#f9fafb] cursor-pointer',
                      )}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 flex-1">
                        <TxCircleIcon type={tx.type} pending={tx._pending} />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#181a20] truncate">
                            {title}
                          </p>
                          <p className="text-xs text-[#8b92a0] truncate mt-0.5">
                            {tx._pending
                              ? 'Pending save...'
                              : subtitleParts.join(' · ') || tx.type}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            isPositive
                              ? 'text-[#009e76]'
                              : isTransfer
                                ? 'text-[#5367ff]'
                                : 'text-[#181a20]',
                          )}
                        >
                          {isPositive ? '+' : isTransfer ? '' : '-'}
                          {formatCurrency(tx.amount)}
                        </span>

                        {!tx._pending && (
                          <div
                            className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => openEdit(tx)}
                              aria-label="Edit transaction"
                              className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#181a20] flex items-center justify-center cursor-pointer"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetId(tx._id)}
                              aria-label="Delete transaction"
                              className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#6b7280] hover:text-[#df473c] flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-[#6b7280] tabular-nums" aria-live="polite">
            {isLoading ? 'Loading...' : `Page ${page} of ${totalPages}`}
          </span>
          <div className="flex flex-wrap gap-2">
            {page > 1 && (
              <button
                type="button"
                aria-label="Reset to page 1"
                disabled={isLoading}
                onClick={() => changePage('reset')}
                className="inline-flex h-9 px-3.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white text-xs font-medium text-[#374151] hover:bg-[#f3f4f6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {loadingDirection === 'reset' ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <RotateCcw size={13} />
                )}
                Page 1
              </button>
            )}
            <button
              type="button"
              aria-label="Previous page"
              disabled={page <= 1 || isLoading}
              onClick={() => changePage('previous')}
              className="inline-flex h-9 px-3.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white text-xs font-medium text-[#374151] hover:bg-[#f3f4f6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {loadingDirection === 'previous' ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <ChevronLeft size={14} />
              )}
              Prev
            </button>
            <button
              type="button"
              aria-label="Next page"
              disabled={page >= totalPages || isLoading}
              onClick={() => changePage('next')}
              className="inline-flex h-9 px-3.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white text-xs font-medium text-[#374151] hover:bg-[#f3f4f6] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Next
              {loadingDirection === 'next' ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <ChevronRight size={14} />
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── Slide-Over Add/Edit Transaction Sheet ─────────────────────────── */}
      <Sheet open={open} onOpenChange={setOpen} disablePointerDismissal>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>
              {editing ? 'Edit Transaction' : 'New Transaction'}
            </SheetTitle>
            <SheetDescription>
              {editing
                ? 'Modify amount, account, or category details'
                : 'Log an expense, income, transfer, or refund'}
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={handleSubmit(onSubmit)}
            className="flex-1 overflow-y-auto px-6 py-5 space-y-4"
          >
            <input type="hidden" {...register('type')} />

            {/* Type Pills */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#f3f4f6] border border-[#e5e7eb]">
              {TRANSACTION_TYPES.map((t) => (
                <button
                  type="button"
                  key={t.value}
                  onClick={() => pickType(t.value as TransactionInput['type'])}
                  className={cn(
                    'py-1.5 px-2 rounded-full text-xs font-medium transition-colors cursor-pointer',
                    txType === t.value
                      ? 'bg-white text-[#181a20] shadow-xs font-semibold'
                      : 'text-[#6b7280] hover:text-[#181a20]',
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Amount & Date */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#5e6472]">
                    Amount (₹)
                  </label>
                  {/[+-]/.test(amountInput.slice(1)) &&
                    (() => {
                      const preview = evaluateAmountExpression(amountInput);
                      return preview !== null ? (
                        <span className="text-[11px] font-semibold text-[#009e76] tabular-nums">
                          = {formatCurrency(preview)}
                        </span>
                      ) : null;
                    })()}
                </div>
                <input type="hidden" {...register('amount', { valueAsNumber: true })} />
                <div className="relative">
                  <Input
                    ref={amountInputRef}
                    type="text"
                    inputMode="decimal"
                    placeholder="0"
                    value={amountInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAmountInput(val);
                      const evaluated = evaluateAmountExpression(val);
                      setValue('amount', evaluated ?? 0, {
                        shouldDirty: true,
                        shouldValidate: evaluated !== null,
                      });
                    }}
                    onBlur={() => {
                      const evaluated = evaluateAmountExpression(amountInput);
                      if (evaluated !== null && evaluated > 0) {
                        setAmountInput(String(evaluated));
                        setValue('amount', evaluated, { shouldValidate: true });
                      }
                    }}
                    className="h-10 pr-12 bg-white border-[#d1d5db] rounded-xl text-[#181a20] font-semibold tabular-nums"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                    {(['+', '-'] as const).map((op) => (
                      <button
                        key={op}
                        type="button"
                        aria-label={op === '+' ? 'Add' : 'Subtract'}
                        onPointerDown={(e) => e.preventDefault()}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          if (!amountInput.trim()) return;
                          setAmountInput((prev) => `${prev.replace(/[+-]+$/, '')}${op}`);
                          amountInputRef.current?.focus();
                        }}
                        className="w-5 h-6 rounded-md bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#374151] text-xs font-bold flex items-center justify-center cursor-pointer"
                      >
                        {op === '+' ? '+' : '−'}
                      </button>
                    ))}
                  </div>
                </div>
                {errors.amount && (
                  <p className="text-xs text-[#df473c] mt-1">{errors.amount.message}</p>
                )}
              </div>
              <div>
                <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                  Date
                </label>
                <input type="hidden" {...register('date')} />
                <DatePicker
                  ariaLabel="Transaction date"
                  value={watchedDate ?? ''}
                  onChange={(val) =>
                    setValue('date', val, {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                  }
                />
                {errors.date && (
                  <p className="text-xs text-[#df473c] mt-1">{errors.date.message}</p>
                )}
              </div>
            </div>

            {/* Account / Transfer Destination */}
            {(txType as string) === 'transfer' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    From Account
                  </label>
                  <FancySelect
                    ariaLabel="Account"
                    value={watchedAccountId ?? ''}
                    onValueChange={(val) =>
                      setValue('accountId', val, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    placeholder="Select account"
                    options={accounts.map((a) => ({ value: a._id, label: a.name }))}
                  />
                  {errors.accountId && (
                    <p className="text-xs text-[#df473c] mt-1">{errors.accountId.message}</p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    To Account
                  </label>
                  <FancySelect
                    ariaLabel="To Account"
                    value={watchedToAccountId ?? ''}
                    onValueChange={(val) =>
                      setValue('toAccountId', val, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    placeholder="Select account"
                    options={[
                      { value: '', label: 'Select account' },
                      ...accounts.map((a) => ({ value: a._id, label: a.name })),
                    ]}
                  />
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    Account
                  </label>
                  <FancySelect
                    ariaLabel="Account"
                    value={watchedAccountId ?? ''}
                    onValueChange={(val) =>
                      setValue('accountId', val, {
                        shouldValidate: true,
                        shouldDirty: true,
                      })
                    }
                    placeholder="Select account"
                    options={accounts.map((a) => ({ value: a._id, label: a.name }))}
                  />
                  {errors.accountId && (
                    <p className="text-xs text-[#df473c] mt-1">{errors.accountId.message}</p>
                  )}
                </div>

                {/* Merchant Autocomplete (first) */}
                {(txType as string) !== 'income' && (
                  <div>
                    <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                      Merchant / Payee (optional)
                    </label>
                    <div className="relative">
                      <Input
                        className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                        placeholder="Search registered merchant..."
                        autoComplete="off"
                        {...merchantRegisterProps}
                        onChange={(e) => {
                          handleFormMerchantChange(e);
                          handleMerchantInput(e.target.value);
                        }}
                        onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                      />
                      {showSuggestions && merchantSuggestions.length > 0 && (
                        <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-[#e5e7eb] rounded-xl shadow-lg z-50 overflow-hidden max-h-52 overflow-y-auto divide-y divide-[#f0f2f5]">
                          {merchantSuggestions.map((m) => (
                            <button
                              type="button"
                              key={m._id}
                              onMouseDown={() => selectMerchant(m)}
                              className="w-full px-3.5 py-2.5 text-left hover:bg-[#f7f8fa] transition-colors flex items-center justify-between gap-2"
                            >
                              <div>
                                <p className="text-xs text-[#181a20] font-medium">
                                  {m.canonicalName}
                                </p>
                                {m.aliases && m.aliases.length > 0 && (
                                  <p className="text-[11px] text-[#8b92a0]">
                                    {m.aliases.slice(0, 2).join(', ')}
                                  </p>
                                )}
                              </div>
                              {m.categoryId && typeof m.categoryId === 'object' && (
                                <span className="text-[10px] text-[#008f6b] bg-[#00b386]/10 px-2 py-0.5 rounded-full">
                                  {m.categoryId.name}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      {watchedMerchantName && !watchedMerchantId && (
                        <p className="text-xs text-[#df473c] mt-1">
                          Select a merchant from suggestions (add new ones under Categories).
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Category (below Merchant) */}
                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    Category
                    {watchedCategoryId && (
                      <span className="ml-1.5 text-[10px] text-[#009e76]">✓</span>
                    )}
                  </label>
                  <FancySelect
                    ariaLabel="Category"
                    value={watchedCategoryId ?? ''}
                    onValueChange={(val) =>
                      setValue('categoryId', val, {
                        shouldDirty: true,
                        shouldValidate: true,
                      })
                    }
                    placeholder="Select category"
                    options={[
                      { value: '', label: 'Select category' },
                      ...categories
                        .filter((c) =>
                          (txType as string) === 'income'
                            ? c.type === 'income'
                            : c.type === 'expense',
                        )
                        .map((c) => ({
                          value: c._id,
                          label: c.name,
                          color: c.color,
                        })),
                    ]}
                  />
                </div>
              </>
            )}

            {/* Notes */}
            <div>
              <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                Notes (optional)
              </label>
              <Input
                className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                placeholder="Add context or memo..."
                {...register('notes')}
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white font-semibold cursor-pointer"
              >
                {editing ? 'Save Changes' : 'Confirm Transaction'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* ── Slide-Over Transaction Inspector Sheet ────────────────────────── */}
      <Sheet
        open={!!selectedTxDetails}
        onOpenChange={() => setSelectedTxDetails(null)}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Entry Receipt</SheetTitle>
            <SheetDescription>Inspect, edit, or remove this entry</SheetDescription>
          </SheetHeader>

          {selectedTxDetails && (
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div className="rounded-2xl bg-[#f7f8fa] border border-[#e5e7eb] p-6 text-center">
                <p className="text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                  Amount
                </p>
                <p
                  className={cn(
                    'text-3xl font-semibold tabular-nums mt-1.5',
                    selectedTxDetails.type === 'income' ||
                      selectedTxDetails.type === 'refund'
                      ? 'text-[#009e76]'
                      : selectedTxDetails.type === 'transfer'
                        ? 'text-[#5367ff]'
                        : 'text-[#181a20]',
                  )}
                >
                  {selectedTxDetails.type === 'income' ||
                    selectedTxDetails.type === 'refund'
                    ? '+'
                    : selectedTxDetails.type === 'transfer'
                      ? ''
                      : '-'}
                  {formatCurrency(selectedTxDetails.amount)}
                </p>
                <span className="inline-block text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full mt-2.5 bg-white border border-[#e5e7eb] text-[#5e6472]">
                  {selectedTxDetails.type === 'transfer'
                    ? 'self transfer'
                    : selectedTxDetails.type}
                </span>
              </div>

              <div className="rounded-2xl border border-[#e5e7eb] bg-white divide-y divide-[#f0f2f5] text-sm">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[#6b7280] text-xs">Date</span>
                  <span className="text-[#181a20] font-medium text-xs tabular-nums">
                    {formatDate(selectedTxDetails.date)}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[#6b7280] text-xs">Account</span>
                  <span className="text-[#181a20] font-medium text-xs">
                    {selectedTxDetails.accountId?.name || '—'}
                  </span>
                </div>
                {selectedTxDetails.type === 'transfer' && (
                  <div className="flex items-center justify-between px-4 py-3">
                    <span className="text-[#6b7280] text-xs">Transfer To</span>
                    <span className="text-[#181a20] font-medium text-xs">
                      {typeof selectedTxDetails.toAccountId === 'object'
                        ? selectedTxDetails.toAccountId?.name
                        : '—'}
                    </span>
                  </div>
                )}
                {selectedTxDetails.type !== 'transfer' &&
                  selectedTxDetails.categoryId && (
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-[#6b7280] text-xs">Category</span>
                      <span className="text-[#181a20] font-medium text-xs flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: selectedTxDetails.categoryId.color }}
                        />
                        {selectedTxDetails.categoryId.name}
                      </span>
                    </div>
                  )}
                {selectedTxDetails.type !== 'transfer' &&
                  selectedTxDetails.type !== 'income' &&
                  selectedTxDetails.merchantName && (
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-[#6b7280] text-xs">Merchant</span>
                      <span className="text-[#181a20] font-medium text-xs">
                        {selectedTxDetails.merchantName}
                      </span>
                    </div>
                  )}
              </div>

              {selectedTxDetails.notes && (
                <div className="rounded-xl bg-[#f7f8fa] border border-[#e5e7eb] p-3.5">
                  <span className="text-[#6b7280] text-[11px] uppercase tracking-wider block mb-1">
                    Notes
                  </span>
                  <p className="text-[#374151] text-xs leading-relaxed">
                    {selectedTxDetails.notes}
                  </p>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <Button
                  type="button"
                  onClick={() => openEdit(selectedTxDetails)}
                  className="flex-1 h-10 rounded-full bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#181a20] text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <Pencil size={13} /> Edit Entry
                </Button>
                <Button
                  type="button"
                  onClick={() => setDeleteTargetId(selectedTxDetails._id)}
                  className="flex-1 h-10 rounded-full bg-[#df473c]/10 hover:bg-[#df473c]/15 text-[#df473c] text-xs font-semibold gap-1.5 cursor-pointer"
                >
                  <Trash2 size={13} /> Delete
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={!!deleteTargetId}
        onOpenChange={(next) => {
          if (!next) setDeleteTargetId(null);
        }}
        title="Delete Transaction?"
        description="This will remove the entry and automatically revert its effect on your account balance."
        confirmLabel="Delete Entry"
        onConfirm={confirmDeleteTransaction}
      />
    </div>
  );
}
