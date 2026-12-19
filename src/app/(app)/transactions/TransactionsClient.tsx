'use client';

import { useState, useTransition, useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TransactionSchema, type TransactionInput } from '@/lib/validations';
import {
  createTransaction, updateTransaction, deleteTransaction, getTransactions,
} from '@/actions/transactions';
import { formatCurrency, formatDate, cn } from '@/lib/utils';
import { TRANSACTION_TYPES } from '@/lib/constants';
import { toast } from 'sonner';
import { Plus, Search, Pencil, Trash2, X, ChevronLeft, ChevronRight, LoaderCircle, Calendar as CalendarIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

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
  accountId?: AccountRef;
  toAccountId?: AccountRef | string;
  categoryId?: CategoryRef;
  merchantId?: MerchantRef | string;
};

type Props = {
  initialTransactions: TransactionRow[];
  initialTotal: number;
  accounts: AccountRef[];
  categories: CategoryRef[];
  merchants: MerchantRef[];
  defaultAccountId?: string;
};

const TYPE_COLORS: Record<string, string> = {
  expense: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
  income: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  transfer: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  investment: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  refund: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  loan: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  repayment: 'bg-teal-500/10 text-teal-400 border-teal-500/20',
};

export default function TransactionsClient({
  initialTransactions,
  initialTotal,
  accounts,
  categories,
  merchants,
  defaultAccountId,
}: Props) {
  const [transactions, setTransactions] = useState<TransactionRow[]>(initialTransactions);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TransactionRow | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(false);
  const [loadingDirection, setLoadingDirection] = useState<'previous' | 'next' | null>(null);
  const [merchantSuggestions, setMerchantSuggestions] = useState<MerchantRef[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [txType, setTxType] = useState<TransactionInput['type']>('expense');
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedTxDetails, setSelectedTxDetails] = useState<TransactionRow | null>(null);

  const limit = 30;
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
  const watchedMerchantName = useWatch({ control, name: 'merchantName' });
  const watchedMerchantId = useWatch({ control, name: 'merchantId' });
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ addDialogOpen: true }, '');
    const handlePopState = () => {
      setOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (window.history.state?.addDialogOpen) {
        window.history.back();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!selectedTxDetails) return;
    window.history.pushState({ detailsDialogOpen: true }, '');
    const handlePopState = () => {
      setSelectedTxDetails(null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (window.history.state?.detailsDialogOpen) {
        window.history.back();
      }
    };
  }, [selectedTxDetails]);

  // ── Loaders ────────────────────────────────────────────────────────────────
  function getLocalDayRange(dateStr: string) {
    if (!dateStr) return {};
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return {};
    const start = new Date(y, m - 1, d, 0, 0, 0, 0);
    const end = new Date(y, m - 1, d, 23, 59, 59, 999);
    return { startDate: start.toISOString(), endDate: end.toISOString() };
  }

  async function load(p: number, s: string, fType: string, fAcc: string, fCat: string, fDate: string) {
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
      setTransactions(res.transactions as TransactionRow[]);
      setTotal(res.total);
      setPage(p);
    } finally {
      setIsLoading(false);
    }
  }

  async function changePage(direction: 'previous' | 'next') {
    setLoadingDirection(direction);
    try {
      await load(
        page + (direction === 'next' ? 1 : -1),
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

  // ── Dialog helpers ─────────────────────────────────────────────────────────
  function openCreate() {
    const defaultType: TransactionInput['type'] = 'expense';
    setTxType(defaultType);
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
    reset({
      amount: tx.amount,
      type,
      date: new Date(tx.date).toISOString().split('T')[0],
      accountId: tx.accountId?._id ?? '',
      toAccountId: typeof tx.toAccountId === 'object' ? tx.toAccountId?._id : tx.toAccountId,
      categoryId: tx.categoryId?._id,
      merchantName: tx.merchantName ?? '',
      merchantId: typeof tx.merchantId === 'object' ? tx.merchantId?._id : tx.merchantId,
      tags: tx.tags ?? [],
      notes: tx.notes ?? '',
    });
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
        .filter((merchant) =>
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
    const catId = typeof m.categoryId === 'object' ? m.categoryId?._id : (typeof m.categoryId === 'string' ? m.categoryId : undefined);
    if (catId) setValue('categoryId', catId, { shouldDirty: true, shouldValidate: true });
    setShowSuggestions(false);
    setMerchantSuggestions([]);
  }

  // ── Submit ─────────────────────────────────────────────────────────────────
  function onSubmit(values: TransactionInput) {
    const isTransfer = (txType as string) === 'transfer';
    if (!isTransfer) {
      const hasMerchantName = !!values.merchantName?.trim();
      const hasMerchantId = !!values.merchantId;
      const hasCategory = !!values.categoryId && values.categoryId !== '';

      if (hasMerchantName && !hasMerchantId) {
        toast.error('Please select an existing merchant from the suggestions list. New merchants must be added on the Categories page first.');
        return;
      }

      if (!hasMerchantId && !hasCategory) {
        toast.error('A category is required when no merchant is selected.');
        return;
      }
    }

    startTransition(async () => {
      try {
        if (editing) {
          await updateTransaction(editing._id, values as Parameters<typeof updateTransaction>[1]);
          toast.success('Transaction updated!');
        } else {
          await createTransaction(values as Parameters<typeof createTransaction>[0]);
          toast.success('Transaction added!');
        }
        setOpen(false);
        await load(page, search, filterType, filterAccount, filterCategory, filterDate);
      } catch (e: unknown) {
        toast.error(e instanceof Error ? e.message : 'Something went wrong');
      }
    });
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this transaction?')) return;
    startTransition(async () => {
      try {
        await deleteTransaction(id);
        toast.success('Deleted');
        await load(page, search, filterType, filterAccount, filterCategory, filterDate);
      } catch {
        toast.error('Delete failed');
      }
    });
  }

  async function applyFilter(type?: string, acc?: string, cat?: string, date?: string) {
    const t = type ?? filterType;
    const a = acc ?? filterAccount;
    const c = cat ?? filterCategory;
    const d = date ?? filterDate;
    setFilterType(t); setFilterAccount(a); setFilterCategory(c); setFilterDate(d);
    await load(1, search, t, a, c, d);
  }

  const { onChange: handleFormMerchantChange, ...merchantRegisterProps } = register('merchantName');

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Transactions</h1>
          <p className="text-white/50 text-sm mt-0.5">{total} total transactions</p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
          {/* Mode Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-white/5 border border-white/10 gap-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIsEditMode(false)}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer border",
                !isEditMode
                  ? "bg-violet-500/20 border-violet-500/30 text-violet-300 shadow-[0_0_12px_rgba(139,92,246,0.15)]"
                  : "border-transparent text-white/50 hover:text-white/80 hover:bg-white/5"
              )}
            >
              View Mode
            </button>
            <button
              type="button"
              onClick={() => setIsEditMode(true)}
              className={cn(
                "flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer border",
                isEditMode
                  ? "bg-violet-500/20 border-violet-500/30 text-violet-300 shadow-[0_0_12px_rgba(139,92,246,0.15)]"
                  : "border-transparent text-white/50 hover:text-white/80 hover:bg-white/5"
              )}
            >
              Edit Mode
            </button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-50">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
          <input
            className="w-full pl-8 pr-3 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500/50"
            placeholder="Search transactions..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); load(1, e.target.value, filterType, filterAccount, filterCategory, filterDate); }}
          />
        </div>
        <div className="relative flex items-center">
          <CalendarIcon size={14} className="absolute left-3 text-white/40 pointer-events-none" />
          <input
            type="date"
            aria-label="Filter by date"
            title="Filter by date"
            value={filterDate}
            onChange={(e) => applyFilter(undefined, undefined, undefined, e.target.value)}
            className="pl-8 pr-3 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white/70 focus:outline-none focus:border-violet-500/50 scheme-dark"
          />
        </div>
        <select
          className="px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white/70 focus:outline-none focus:border-violet-500/50"
          value={filterType}
          onChange={(e) => applyFilter(e.target.value, undefined, undefined, undefined)}
        >
          <option value="">All Types</option>
          {TRANSACTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select
          className="px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white/70 focus:outline-none focus:border-violet-500/50"
          value={filterAccount}
          onChange={(e) => applyFilter(undefined, e.target.value, undefined, undefined)}
        >
          <option value="">All Accounts</option>
          {accounts.map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
        </select>
        <select
          className="px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-sm text-white/70 focus:outline-none focus:border-violet-500/50"
          value={filterCategory}
          onChange={(e) => applyFilter(undefined, undefined, e.target.value, undefined)}
        >
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        {(filterType || filterAccount || filterCategory || filterDate || search) && (
          <button
            onClick={() => { setSearch(''); setFilterType(''); setFilterAccount(''); setFilterCategory(''); setFilterDate(''); load(1, '', '', '', '', ''); }}
            className="px-3 py-2 text-xs text-white/50 hover:text-white flex items-center gap-1 border border-white/10 rounded-xl hover:bg-white/5"
          >
            <X size={12} /> Clear
          </button>
        )}
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-white/10 bg-(--card-bg) overflow-hidden">
        <div className="overflow-x-auto pb-4">
          <table className="w-full">
            <thead>
              <tr className="border-b border-white/10">
                <th className="text-left px-4 py-3 text-xs text-white/40 font-medium hidden sm:table-cell">Date</th>
                <th className="text-left px-4 py-3 text-xs text-white/40 font-medium">Merchant / Note</th>
                <th className="text-left px-4 py-3 text-xs text-white/40 font-medium hidden sm:table-cell">Category</th>
                <th className="text-left px-4 py-3 text-xs text-white/40 font-medium hidden md:table-cell">From account</th>
                <th className="text-left px-4 py-3 text-xs text-white/40 font-medium hidden sm:table-cell">Type</th>
                <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">Amount</th>
                <th className="px-4 py-3 text-xs text-white/40 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {isPending || isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-b border-white/5">
                    <td colSpan={7} className="px-4 py-3"><Skeleton className="h-8 w-full" /></td>
                  </tr>
                ))
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-16 text-white/30 text-sm">
                    {filterType || filterAccount || filterCategory || filterDate || search
                      ? 'No transactions match the selected filters.'
                      : 'No transactions found. Add your first one!'}
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <tr
                    key={tx._id}
                    onClick={() => {
                      if (!isEditMode) {
                        setSelectedTxDetails(tx);
                      }
                    }}
                    className={cn(
                      "border-b border-white/5 hover:bg-white/5 transition-colors group",
                      !isEditMode && "cursor-pointer"
                    )}
                  >
                    <td className="px-4 py-3 text-xs text-white/50 hidden sm:table-cell">{formatDate(tx.date)}</td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="text-white/90 text-sm font-medium">
                          {tx.type === 'transfer'
                            ? (() => {
                              const dest = tx.toAccountId && typeof tx.toAccountId === 'object' ? tx.toAccountId.name : '';
                              return dest ? `→ ${dest}` : 'Transfer';
                            })()
                            : tx.type === 'income'
                              ? (tx.categoryId?.name || tx.notes || 'Income')
                              : (tx.merchantName || tx.notes || tx.categoryId?.name || '—')}
                        </p>
                        <div className="flex flex-wrap items-center gap-1 mt-0.5">
                          <span className="sm:hidden">
                            <span className={cn('text-[9px] font-medium px-1.5 py-0.5 rounded-full border', TYPE_COLORS[tx.type] ?? 'bg-white/5 text-white/40 border-white/10')}>
                              {tx.type}
                            </span>
                          </span>
                          <span className="text-[10px] text-white/30 sm:hidden">{formatDate(tx.date)}</span>
                          {tx.tags && tx.tags.length > 0 && tx.tags.slice(0, 2).map((t) => (
                            <span key={t} className="text-[10px] text-white/30 bg-white/5 px-1.5 py-0.5 rounded-full">{t}</span>
                          ))}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      {tx.type === 'transfer' ? (
                        <span className="text-xs text-sky-400/60 italic">internal transfer</span>
                      ) : tx.categoryId ? (
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ background: tx.categoryId.color }} />
                          <span className="text-xs text-white/60">{tx.categoryId.name}</span>
                        </div>
                      ) : tx.type === 'income' ? (
                        <span className="text-xs text-emerald-400/60 italic">income</span>
                      ) : <span className="text-white/20 text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className="text-xs text-white/50">{tx.accountId?.name}</span>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className={cn('text-[10px] font-medium px-2 py-1 rounded-full border', TYPE_COLORS[tx.type] ?? 'bg-white/5 text-white/40 border-white/10')}>
                        {tx.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className={cn('text-sm font-bold whitespace-nowrap', tx.type === 'income' || tx.type === 'refund' ? 'text-emerald-400' : tx.type === 'transfer' ? 'text-sky-400' : 'text-rose-400')}>
                        {tx.type === 'income' || tx.type === 'refund' ? '+' : '-'}{formatCurrency(tx.amount)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => { if (isEditMode) e.stopPropagation(); }}>
                      {isEditMode ? (
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEdit(tx)} className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-violet-400 transition-colors">
                            <Pencil size={13} />
                          </button>
                          <button onClick={() => handleDelete(tx._id)} className="p-1.5 rounded-lg hover:bg-white/10 text-white/40 hover:text-rose-400 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-white/20 group-hover:text-violet-400 transition-colors font-medium select-none pr-1 whitespace-nowrap">
                          Details →
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-white/10">
            <span className="text-xs text-white/40" aria-live="polite">
              {isLoading ? 'Loading page...' : `Page ${page} of ${totalPages}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                aria-label="Previous page"
                disabled={page <= 1 || isLoading}
                onClick={() => changePage('previous')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white/60 transition-colors hover:text-white hover:bg-white/5 active:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {loadingDirection === 'previous' ? <LoaderCircle size={16} className="animate-spin" /> : <ChevronLeft size={16} />}
              </button>
              <button
                type="button"
                aria-label="Next page"
                disabled={page >= totalPages || isLoading}
                onClick={() => changePage('next')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-white/60 transition-colors hover:text-white hover:bg-white/5 active:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed"
              >
                {loadingDirection === 'next' ? <LoaderCircle size={16} className="animate-spin" /> : <ChevronRight size={16} />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg bg-(--card-bg) border-white/10 text-white max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-white">{editing ? 'Edit Transaction' : 'Add Transaction'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* hidden type input — value controlled by local state + setValue */}
            <input type="hidden" {...register('type')} />

            {/* Type selector */}
            <div>
              <label className="text-sm text-white/70 mb-1.5 block">Type</label>
              <div className="flex flex-wrap gap-2">
                {TRANSACTION_TYPES.map((t) => (
                  <button
                    type="button"
                    key={t.value}
                    onClick={() => pickType(t.value as TransactionInput['type'])}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
                      txType === t.value
                        ? 'bg-violet-500 border-violet-500 text-white'
                        : 'bg-white/5 border-white/10 text-white/50 hover:border-white/20'
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {errors.type && <p className="text-xs text-rose-400 mt-1">{errors.type.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Amount */}
              <div>
                <label className="text-sm text-white/70 mb-1.5 block">Amount (₹)</label>
                <Input
                  type="number"
                  step="0.01"
                  className="bg-white/5 border-white/10 text-white"
                  {...register('amount', { valueAsNumber: true })}
                />
                {errors.amount && <p className="text-xs text-rose-400 mt-1">{errors.amount.message}</p>}
              </div>
              {/* Date */}
              <div>
                <label className="text-sm text-white/70 mb-1.5 block">Date</label>
                <Input type="date" className="bg-white/5 border-white/10 text-white" {...register('date')} />
                {errors.date && <p className="text-xs text-rose-400 mt-1">{errors.date.message}</p>}
              </div>
            </div>

            {/* Account */}
            <div>
              <label className="text-sm text-white/70 mb-1.5 block">Account</label>
              <select
                value={watchedAccountId ?? ''}
                onChange={(e) => setValue('accountId', e.target.value)}
                className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-violet-500/50"
              >
                {accounts.map((a) => <option key={a._id} value={a._id} className="bg-[#1a1a2e]">{a.name}</option>)}
              </select>
              {errors.accountId && <p className="text-xs text-rose-400 mt-1">{errors.accountId.message}</p>}
            </div>

            {/* To Account (transfer only) */}
            {(txType as string) === 'transfer' && (
              <div>
                <label className="text-sm text-white/70 mb-1.5 block">To Account</label>
                <select {...register('toAccountId')} className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-violet-500/50">
                  <option value="">Select account</option>
                  {accounts.map((a) => <option key={a._id} value={a._id} className="bg-[#1a1a2e]">{a.name}</option>)}
                </select>
              </div>
            )}

            {/* Merchant — hidden for transfers and income */}
            {(txType as string) !== 'transfer' && (txType as string) !== 'income' && (
              <div>
                <label className="text-sm text-white/70 mb-1.5 block">Merchant / Payee</label>
                <div className="relative">
                  <Input
                    className="bg-white/5 border-white/10 text-white"
                    placeholder="e.g. Zomato, Amazon..."
                    autoComplete="off"
                    {...merchantRegisterProps}
                    onChange={(e) => {
                      handleFormMerchantChange(e);
                      handleMerchantInput(e.target.value);
                    }}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  />
                  {showSuggestions && merchantSuggestions.length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-[#16162a] border border-white/10 rounded-xl shadow-xl z-50 overflow-hidden max-h-60 overflow-y-auto">
                      {merchantSuggestions.map((m) => (
                        <button
                          type="button"
                          key={m._id}
                          onMouseDown={() => selectMerchant(m)}
                          className="w-full px-3 py-2.5 text-left hover:bg-white/5 transition-colors flex items-center justify-between gap-2 border-b border-white/5"
                        >
                          <div>
                            <p className="text-sm text-white/90 font-medium">{m.canonicalName}</p>
                            {m.aliases && m.aliases.length > 0 && (
                              <p className="text-xs text-white/30">{m.aliases.slice(0, 2).join(', ')}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {m.categoryId && typeof m.categoryId === 'object' && (
                              <span className="text-xs text-violet-300 bg-violet-500/10 px-2 py-0.5 rounded-full border border-violet-500/20">{m.categoryId.name}</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {watchedMerchantName && !watchedMerchantId && (
                    <p className="text-xs text-rose-400 mt-1 animate-in fade-in duration-200">
                      Please select from the dropdown. New merchants must be added under Categories first.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Category — hidden for transfers only */}
            {(txType as string) !== 'transfer' && (
              <div>
                <label className="text-sm text-white/70 mb-1.5 block">
                  Category
                  {watchedCategoryId && <span className="ml-2 text-[10px] text-violet-400">auto-filled ✓</span>}
                </label>
                <select
                  value={watchedCategoryId ?? ''}
                  onChange={(e) => setValue('categoryId', e.target.value, { shouldDirty: true })}
                  className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-white text-sm focus:outline-none focus:border-violet-500/50"
                >
                  <option value="">No category</option>
                  {categories
                    .filter((c) => (txType as string) === 'income' ? c.type === 'income' : c.type === 'expense')
                    .map((c) => <option key={c._id} value={c._id} className="bg-[#1a1a2e]">{c.name}</option>)}
                </select>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="text-sm text-white/70 mb-1.5 block">Notes (optional)</label>
              <Input className="bg-white/5 border-white/10 text-white" placeholder="Add a note..." {...register('notes')} />
            </div>

            <Button type="submit" disabled={isPending} className="w-full bg-violet-500 hover:bg-violet-600 text-white">
              {isPending ? 'Saving...' : editing ? 'Update Transaction' : 'Add Transaction'}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={!!selectedTxDetails} onOpenChange={() => setSelectedTxDetails(null)}>
        <DialogContent className="bg-[#16162a] border-white/10 text-white rounded-2xl max-w-md w-full max-sm:fixed max-sm:bottom-0 max-sm:top-auto max-sm:left-0.5 max-sm:right-0.5 max-sm:w-[calc(100%-0.25rem)] max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-t-3xl max-sm:rounded-b-none max-sm:border-b-0 max-sm:p-5 max-sm:pb-8">
          {/* Mobile Drawer drag handle */}
          <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-4 sm:hidden" />

          <DialogHeader>
            <DialogTitle className="text-white">Transaction Details</DialogTitle>
          </DialogHeader>
          {selectedTxDetails && (
            <div className="space-y-4 pt-2">
              <div className="text-center py-6 bg-white/5 border border-white/10 rounded-2xl">
                <p className="text-white/40 text-xs uppercase tracking-wider font-semibold">Amount</p>
                <p className={cn(
                  'text-3xl font-extrabold mt-1.5',
                  selectedTxDetails.type === 'income' || selectedTxDetails.type === 'refund' ? 'text-emerald-400' : selectedTxDetails.type === 'transfer' ? 'text-sky-400' : 'text-rose-400'
                )}>
                  {selectedTxDetails.type === 'income' || selectedTxDetails.type === 'refund' ? '+' : '-'}{formatCurrency(selectedTxDetails.amount)}
                </p>
                <span className={cn('inline-block text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full mt-2 border', TYPE_COLORS[selectedTxDetails.type] ?? 'bg-white/5 text-white/40 border-white/10')}>
                  {selectedTxDetails.type === 'transfer' ? 'self transfer' : selectedTxDetails.type}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-white/40 text-xs block mb-0.5">Date</span>
                  <span className="text-white/90 font-medium">{formatDate(selectedTxDetails.date)}</span>
                </div>
                <div>
                  <span className="text-white/40 text-xs block mb-0.5">Account / Source</span>
                  <span className="text-white/90 font-medium">{selectedTxDetails.accountId?.name || '—'}</span>
                </div>

                {selectedTxDetails.type === 'transfer' && (
                  <div>
                    <span className="text-white/40 text-xs block mb-0.5">Transfer To</span>
                    <span className="text-white/90 font-medium">
                      {typeof selectedTxDetails.toAccountId === 'object' ? selectedTxDetails.toAccountId?.name : '—'}
                    </span>
                  </div>
                )}

                {selectedTxDetails.type !== 'transfer' && selectedTxDetails.categoryId && (
                  <div>
                    <span className="text-white/40 text-xs block mb-0.5">Category</span>
                    <span className="text-white/90 font-medium flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: selectedTxDetails.categoryId.color }} />
                      {selectedTxDetails.categoryId.name}
                    </span>
                  </div>
                )}

                {selectedTxDetails.type !== 'transfer' && selectedTxDetails.type !== 'income' && selectedTxDetails.merchantName && (
                  <div>
                    <span className="text-white/40 text-xs block mb-0.5">Merchant / Payee</span>
                    <span className="text-white/90 font-medium">{selectedTxDetails.merchantName}</span>
                  </div>
                )}
              </div>

              {selectedTxDetails.notes && (
                <div className="border-t border-white/10 pt-3">
                  <span className="text-white/40 text-xs block mb-1">Notes</span>
                  <p className="text-white/80 text-sm bg-white/5 p-2.5 rounded-xl border border-white/5">{selectedTxDetails.notes}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Floating Action Button (FAB) */}
      <button
        onClick={openCreate}
        className="fixed bottom-30 right-12 z-50 w-14 h-14 bg-violet-600 hover:bg-violet-500 text-white rounded-full flex items-center justify-center shadow-[0_8px_30px_rgba(139,92,246,0.5)] border border-violet-500/20 transition-all hover:scale-110 active:scale-95 cursor-pointer animate-in fade-in zoom-in-50 duration-300"
        title="Add Transaction"
      >
        <Plus size={28} />
      </button>
    </div>
  );
}
