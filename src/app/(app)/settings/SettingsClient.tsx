'use client';

import { useState, useTransition, useRef, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { format, subDays } from 'date-fns';
import {
  createTransactionsBatch,
  type BatchTransactionInput,
} from '@/actions/transactions';
import {
  formatCurrency,
  formatDate,
  evaluateAmountExpression,
  cn,
} from '@/lib/utils';
import { TRANSACTION_TYPES } from '@/lib/constants';
import { toast } from 'sonner';
import { Plus, UploadCloud, Layers, X, ChevronUp, Download, FileSpreadsheet } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FancySelect } from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  markAllDirty,
  markTransactionsMutated,
  syncDirtyFinanceData,
} from '@/store/financeSlice';

type MerchantRef = {
  _id: string;
  canonicalName: string;
  aliases?: string[];
  categoryId?: { _id: string; name?: string } | string;
  usageCount?: number;
};

type PendingItem = BatchTransactionInput & {
  tempId: string;
  accountName: string;
  toAccountName?: string;
  categoryName?: string;
  categoryColor?: string;
};

const STORAGE_KEY = 'fintrack_pending_batch_txs_v1';
const STORAGE_EVENT = 'fintrack-pending-batch-updated';

function subscribePendingStore(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(STORAGE_EVENT, callback);
  };
}

function getPendingSnapshot(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

function getPendingServerSnapshot(): string {
  return '[]';
}

function writePendingStorage(items: PendingItem[]) {
  try {
    if (items.length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new Event(STORAGE_EVENT));
  } catch {
    // Ignore storage errors
  }
}

let tempIdCounter = 0;
function createTempId(): string {
  tempIdCounter += 1;
  return `pending-${tempIdCounter}-${typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : tempIdCounter}`;
}

export default function SettingsClient() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const accounts = useAppSelector((s) => s.finance.accounts) ?? [];
  const categories = useAppSelector((s) => s.finance.categories) ?? [];
  const merchants = useAppSelector((s) => s.finance.merchants) ?? [];
  const defaultAccountId =
    accounts.find((a) => a.isDefault === true)?._id ?? accounts[0]?._id ?? '';
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  const dayBeforeStr = format(subDays(new Date(), 2), 'yyyy-MM-dd');

  const rawPendingJson = useSyncExternalStore(
    subscribePendingStore,
    getPendingSnapshot,
    getPendingServerSnapshot,
  );
  let pending: PendingItem[] = [];
  try {
    const parsed = JSON.parse(rawPendingJson);
    if (Array.isArray(parsed)) pending = parsed;
  } catch {
    pending = [];
  }

  const [showBulkEntry, setShowBulkEntry] = useState(false);
  const [isSavingBatch, startBatchTransition] = useTransition();

  // Fast entry form state (preserves date, account, type across entries)
  const [type, setType] = useState<string>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState(todayStr);
  const [accountId, setAccountId] = useState(defaultAccountId || accounts[0]?._id || '');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [merchantId, setMerchantId] = useState('');
  const [notes, setNotes] = useState('');
  const [merchantSuggestions, setMerchantSuggestions] = useState<MerchantRef[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const amountRef = useRef<HTMLInputElement>(null);

  function handleMerchantInput(val: string) {
    setMerchantName(val);
    setMerchantId('');
    const query = val.trim().toLowerCase();
    if (!query) {
      setMerchantSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    setMerchantSuggestions(
      merchants
        .filter(
          (m) =>
            m.canonicalName.toLowerCase().includes(query) ||
            m.aliases?.some((a) => a.toLowerCase().includes(query)),
        )
        .sort((a, b) => (b.usageCount ?? 0) - (a.usageCount ?? 0))
        .slice(0, 8),
    );
    setShowSuggestions(true);
  }

  function selectMerchant(m: MerchantRef) {
    setMerchantName(m.canonicalName);
    setMerchantId(m._id);
    const catId =
      typeof m.categoryId === 'object'
        ? m.categoryId?._id
        : typeof m.categoryId === 'string'
          ? m.categoryId
          : undefined;
    if (catId) setCategoryId(catId);
    setShowSuggestions(false);
    setMerchantSuggestions([]);
  }

  function handleQueueAdd(e: React.FormEvent) {
    e.preventDefault();

    const evaluated = evaluateAmountExpression(amountInput);
    if (evaluated === null || evaluated <= 0) {
      toast.error('Enter a valid positive amount (e.g. 120 or 40+60)');
      return;
    }
    if (!accountId) {
      toast.error('Please select an account');
      return;
    }
    if (!date) {
      toast.error('Please select a date');
      return;
    }

    const isTransfer = type === 'transfer';
    if (isTransfer) {
      if (!toAccountId) {
        toast.error('Please select a destination account');
        return;
      }
      if (toAccountId === accountId) {
        toast.error('Source and destination accounts must be different');
        return;
      }
    } else {
      const hasMerchantName = !!merchantName.trim();
      if (hasMerchantName && !merchantId) {
        toast.error(
          'Please select an existing merchant from suggestions, or clear the merchant field.',
        );
        return;
      }
      if (!merchantId && !categoryId) {
        toast.error('Please select a category or merchant');
        return;
      }
    }

    const acc = accounts.find((a) => a._id === accountId);
    const toAcc = isTransfer ? accounts.find((a) => a._id === toAccountId) : undefined;
    const cat = !isTransfer ? categories.find((c) => c._id === categoryId) : undefined;

    const item: PendingItem = {
      tempId: createTempId(),
      amount: evaluated,
      type,
      date,
      accountId,
      toAccountId: isTransfer ? toAccountId : undefined,
      categoryId: !isTransfer && categoryId ? categoryId : undefined,
      merchantId: !isTransfer && type !== 'income' && merchantId ? merchantId : undefined,
      merchantName:
        !isTransfer && type !== 'income' && merchantName.trim()
          ? merchantName.trim()
          : undefined,
      tags: [],
      notes: notes.trim() || undefined,
      accountName: acc?.name ?? 'Account',
      toAccountName: toAcc?.name,
      categoryName: cat?.name,
      categoryColor: cat?.color,
    };

    writePendingStorage([item, ...pending]);
    setAmountInput('');
    setCategoryId('');
    setMerchantName('');
    setMerchantId('');
    setNotes('');
    setShowSuggestions(false);
    amountRef.current?.focus();
  }

  function removePending(tempId: string) {
    writePendingStorage(pending.filter((item) => item.tempId !== tempId));
  }

  function clearPending() {
    writePendingStorage([]);
  }

  function handleSaveAllToDb() {
    if (pending.length === 0) return;

    startBatchTransition(async () => {
      try {
        const payload: BatchTransactionInput[] = [...pending].reverse().map((item) => ({
          amount: item.amount,
          type: item.type,
          date: item.date,
          accountId: item.accountId,
          toAccountId: item.toAccountId,
          categoryId: item.categoryId,
          merchantId: item.merchantId,
          merchantName: item.merchantName,
          tags: item.tags ?? [],
          notes: item.notes,
        }));

        const res = await createTransactionsBatch(payload);
        writePendingStorage([]);
        dispatch(
          markTransactionsMutated({
            merchantTouched: payload.some((item) => Boolean(item.merchantId)),
          }),
        );
        void dispatch(syncDirtyFinanceData());
        toast.success(`Saved ${res.insertedCount} transactions to database!`);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Failed to save batch');
      }
    });
  }

  const amountPreview = evaluateAmountExpression(amountInput);
  const showMathPreview =
    /[+-]/.test(amountInput.slice(1)) && amountPreview !== null;

  const pendingInflow = pending
    .filter((p) => p.type === 'income' || p.type === 'refund')
    .reduce((s, p) => s + p.amount, 0);
  const pendingOutflow = pending
    .filter((p) => p.type === 'expense')
    .reduce((s, p) => s + p.amount, 0);

  // Excel Backup Import state & handlers
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    transactions: number;
    accounts: number;
    categories: number;
    merchants: number;
  } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFile(file);
    setImportPreview(null);
    setIsPreviewing(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('preview', 'true');

      const res = await fetch('/api/import', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to read Excel workbook');
      }
      setImportPreview(data.counts);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Invalid .xlsx file');
      setImportFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setIsPreviewing(false);
    }
  }

  function cancelImport() {
    setImportFile(null);
    setImportPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function handleImportConfirm() {
    if (!importFile || isImporting) return;
    setIsImporting(true);

    try {
      const formData = new FormData();
      formData.append('file', importFile);
      formData.append('mode', importMode);
      formData.append('preview', 'false');

      const res = await fetch('/api/import', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to import Excel workbook');
      }

      const parts = [
        data.transactionsAdded ? `${data.transactionsAdded} transactions` : null,
        data.accountsAdded ? `${data.accountsAdded} accounts` : null,
        data.categoriesAdded ? `${data.categoriesAdded} categories` : null,
        data.merchantsAdded ? `${data.merchantsAdded} merchants` : null,
      ].filter(Boolean);

      const skippedNote =
        data.transactionsSkipped > 0 ? ` (${data.transactionsSkipped} duplicates skipped)` : '';

      toast.success(
        parts.length > 0
          ? `Imported ${parts.join(', ')}${skippedNote}`
          : `Import complete${skippedNote || ' — no new rows added'}`,
      );

      cancelImport();
      dispatch(markAllDirty());
      void dispatch(syncDirtyFinanceData({ forceAll: true }));
      router.refresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">Settings</h1>
        <p className="text-[#6b7280] text-xs mt-0.5">
          Preferences, bulk transaction entry, and data export
        </p>
      </div>

      {/* ── Settings List ─────────────────────────────────────────────────── */}
      <section className="max-w-2xl rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] divide-y divide-[#f0f2f5]">
        <div className="p-6 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-[#181a20] text-sm font-semibold">Base Currency</h3>
            <p className="text-[#6b7280] text-xs mt-0.5">Indian Rupee (₹ INR)</p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-medium bg-[#f3f4f6] text-[#374151]">
            INR ₹
          </span>
        </div>

        <div className="p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[#181a20] text-sm font-semibold">
                Bulk Add Transactions
              </h3>
              {pending.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#00b386]/10 text-[#008f6b] tabular-nums">
                  {pending.length} pending
                </span>
              )}
            </div>
            <p className="text-[#6b7280] text-xs mt-0.5">
              Queue multiple transactions across dates locally, then save all at once.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setShowBulkEntry((prev) => !prev)}
            className={cn(
              'h-9 px-4 rounded-full text-xs font-semibold gap-1.5 cursor-pointer',
              showBulkEntry
                ? 'bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#181a20]'
                : 'bg-[#00b386] hover:bg-[#009e76] text-white',
            )}
          >
            {showBulkEntry ? (
              <>
                <ChevronUp size={14} /> Hide Bulk Entry
              </>
            ) : (
              <>
                <Layers size={14} /> {pending.length > 0 ? 'Resume Bulk Entry' : 'Start Bulk Entry'}
              </>
            )}
          </Button>
        </div>

        <div className="p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <h3 className="text-[#181a20] text-sm font-semibold">Export Backup (.xlsx)</h3>
            <p className="text-[#6b7280] text-xs mt-0.5">
              Download an Excel workbook with 4 sheets: Transactions, Accounts, Categories &amp; Merchants.
            </p>
          </div>
          <a
            href="/api/export"
            className="inline-flex items-center gap-1.5 h-9 px-4 bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#181a20] text-xs rounded-full font-semibold transition-colors"
          >
            <Download size={13} />
            Export .xlsx
          </a>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h3 className="text-[#181a20] text-sm font-semibold">Import Backup (.xlsx)</h3>
              <p className="text-[#6b7280] text-xs mt-0.5">
                Restore or merge Transactions, Accounts, Categories &amp; Merchants from an exported workbook.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={isPreviewing || isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-9 px-4 bg-[#f3f4f6] hover:bg-[#e5e7eb] disabled:opacity-60 text-[#181a20] text-xs rounded-full font-semibold transition-colors cursor-pointer"
            >
              <FileSpreadsheet size={13} />
              {isPreviewing ? 'Reading Workbook...' : 'Choose .xlsx File'}
            </button>
          </div>

          {importFile && importPreview && (
            <div className="rounded-xl border border-[#e5e7eb] bg-[#f9fafb] p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet size={15} className="text-[#00b386] shrink-0" />
                  <span className="text-xs font-semibold text-[#181a20] truncate">
                    {importFile.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={cancelImport}
                  disabled={isImporting}
                  aria-label="Cancel import"
                  className="text-xs text-[#6b7280] hover:text-[#181a20] cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: 'Transactions', count: importPreview.transactions },
                  { label: 'Accounts', count: importPreview.accounts },
                  { label: 'Categories', count: importPreview.categories },
                  { label: 'Merchants', count: importPreview.merchants },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg border border-[#e5e7eb] bg-white px-3 py-2"
                  >
                    <p className="text-[11px] text-[#6b7280]">{stat.label}</p>
                    <p className="text-sm font-semibold text-[#181a20] tabular-nums mt-0.5">
                      {stat.count}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-medium text-[#6b7280]">Import Mode</p>
                <div className="inline-flex p-1 rounded-full bg-[#eef0f4] border border-[#e5e7eb] gap-1">
                  <button
                    type="button"
                    onClick={() => setImportMode('merge')}
                    disabled={isImporting}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer',
                      importMode === 'merge'
                        ? 'bg-white text-[#181a20] shadow-xs font-semibold'
                        : 'text-[#6b7280] hover:text-[#181a20]',
                    )}
                  >
                    Merge (Skip Duplicates)
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('replace')}
                    disabled={isImporting}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer',
                      importMode === 'replace'
                        ? 'bg-[#df473c] text-white shadow-xs font-semibold'
                        : 'text-[#6b7280] hover:text-[#181a20]',
                    )}
                  >
                    Replace All Data
                  </button>
                </div>
                {importMode === 'replace' && (
                  <p className="text-[11px] text-[#df473c]">
                    Replace mode deletes your current accounts, categories, merchants, and transactions before restoring this file.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={cancelImport}
                  disabled={isImporting}
                  className="h-9 px-4 rounded-full text-xs text-[#6b7280] hover:text-[#181a20] cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleImportConfirm}
                  disabled={isImporting}
                  className={cn(
                    'h-9 px-5 rounded-full text-xs font-semibold text-white cursor-pointer',
                    importMode === 'replace'
                      ? 'bg-[#df473c] hover:bg-[#c8392f]'
                      : 'bg-[#00b386] hover:bg-[#009e76]',
                  )}
                >
                  {isImporting ? 'Importing...' : 'Import Workbook'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* <div className="p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <h3 className="text-sm font-semibold text-[#df473c]">Danger Zone</h3>
            <p className="text-[#6b7280] text-xs mt-0.5">
              Permanently delete all your financial data.
            </p>
          </div>
          <button className="h-9 px-4 bg-[#df473c]/10 hover:bg-[#df473c]/15 text-[#df473c] text-xs rounded-full font-semibold border border-[#df473c]/25 transition-colors cursor-pointer inline-flex items-center gap-1.5">
            <Trash2 size={13} /> Delete All Data
          </button>
        </div> */}
      </section>

      {/* ── Collapsible Batch Add Transactions Workspace ──────────────────── */}
      {showBulkEntry && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Fast Entry Form */}
          <div className="lg:col-span-6 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)] space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-[#181a20] flex items-center gap-2">
                <Layers size={16} className="text-[#00b386]" />
                Add to Pending Queue
              </h2>
              <p className="text-xs text-[#6b7280] mt-0.5">
                Entries stay local until you click Add All to Database
              </p>
            </div>

            <form onSubmit={handleQueueAdd} className="space-y-4">
              {/* Type Selector */}
              <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#f3f4f6] border border-[#e5e7eb]">
                {TRANSACTION_TYPES.map((t) => (
                  <button
                    type="button"
                    key={t.value}
                    onClick={() => {
                      setType(t.value);
                      setCategoryId('');
                    }}
                    className={cn(
                      'py-1.5 px-2 rounded-full text-xs font-medium transition-colors cursor-pointer',
                      type === t.value
                        ? 'bg-white text-[#181a20] shadow-xs font-semibold'
                        : 'text-[#6b7280] hover:text-[#181a20]',
                    )}
                  >
                    {t.label === 'Transfer' ? 'Transfer' : t.label}
                  </button>
                ))}
              </div>

              {/* Quick Date Shortcuts */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#5e6472]">Date</label>
                  <div className="flex items-center gap-1.5">
                    {[
                      { label: 'Today', val: todayStr },
                      { label: 'Yesterday', val: yesterdayStr },
                      { label: '2 days ago', val: dayBeforeStr },
                    ].map((d) => (
                      <button
                        type="button"
                        key={d.label}
                        onClick={() => setDate(d.val)}
                        className={cn(
                          'px-2.5 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer',
                          date === d.val
                            ? 'bg-[#00b386]/10 border-[#00b386] text-[#008f6b]'
                            : 'bg-[#f7f8fa] border-[#e5e7eb] text-[#6b7280] hover:text-[#181a20]',
                        )}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
                <DatePicker
                  ariaLabel="Batch entry date"
                  value={date}
                  onChange={setDate}
                />
              </div>

              {/* Amount + Account */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#5e6472]">
                      Amount (₹)
                    </label>
                    {showMathPreview && amountPreview !== null && (
                      <span className="text-[11px] font-semibold text-[#009e76] tabular-nums">
                        = {formatCurrency(amountPreview)}
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      ref={amountRef}
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      onBlur={() => {
                        const res = evaluateAmountExpression(amountInput);
                        if (res !== null && res > 0) setAmountInput(String(res));
                      }}
                      className="h-10 pr-14 bg-white border-[#d1d5db] rounded-xl text-[#181a20] font-semibold tabular-nums"
                    />
                    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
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
                            amountRef.current?.focus();
                          }}
                          className="w-6 h-6 rounded-md bg-[#f3f4f6] hover:bg-[#e5e7eb] text-[#374151] text-xs font-bold flex items-center justify-center cursor-pointer"
                        >
                          {op === '+' ? '+' : '−'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    {type === 'transfer' ? 'From Account' : 'Account'}
                  </label>
                  <FancySelect
                    ariaLabel="Batch entry account"
                    value={accountId}
                    onValueChange={setAccountId}
                    placeholder="Select account"
                    options={accounts.map((a) => ({ value: a._id, label: a.name }))}
                  />
                </div>
              </div>

              {/* Category or Destination Account */}
              {type === 'transfer' ? (
                <div>
                  <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                    To Account
                  </label>
                  <FancySelect
                    ariaLabel="Batch destination account"
                    value={toAccountId}
                    onValueChange={setToAccountId}
                    placeholder="Select account"
                    options={[
                      { value: '', label: 'Select account' },
                      ...accounts.map((a) => ({ value: a._id, label: a.name })),
                    ]}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {type !== 'income' && (
                    <div>
                      <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                        Merchant (optional)
                      </label>
                      <div className="relative">
                        <Input
                          className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                          placeholder="Search merchant..."
                          autoComplete="off"
                          value={merchantName}
                          onChange={(e) => handleMerchantInput(e.target.value)}
                          onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                        />
                        {showSuggestions && merchantSuggestions.length > 0 && (
                          <div className="absolute top-full left-0 right-0 mt-1.5 bg-white border border-[#e5e7eb] rounded-xl shadow-lg z-50 overflow-hidden max-h-48 overflow-y-auto divide-y divide-[#f0f2f5]">
                            {merchantSuggestions.map((m) => (
                              <button
                                type="button"
                                key={m._id}
                                onMouseDown={() => selectMerchant(m)}
                                className="w-full px-3 py-2 text-left hover:bg-[#f7f8fa] flex items-center justify-between gap-2"
                              >
                                <span className="text-xs text-[#181a20] font-medium truncate">
                                  {m.canonicalName}
                                </span>
                                {m.categoryId && typeof m.categoryId === 'object' && (
                                  <span className="text-[10px] text-[#008f6b] bg-[#00b386]/10 px-2 py-0.5 rounded-full shrink-0">
                                    {m.categoryId.name}
                                  </span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                      Category
                    </label>
                    <FancySelect
                      ariaLabel="Batch category"
                      value={categoryId}
                      onValueChange={setCategoryId}
                      placeholder="Select category"
                      options={[
                        { value: '', label: 'Select category' },
                        ...categories
                          .filter((c) =>
                            type === 'income'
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
                </div>
              )}

              {/* Notes */}
              <div>
                <label className="text-xs font-medium text-[#5e6472] mb-1.5 block">
                  Notes (optional)
                </label>
                <Input
                  className="h-10 bg-white border-[#d1d5db] rounded-xl text-[#181a20]"
                  placeholder="Quick note..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <Button
                type="submit"
                className="w-full h-10 rounded-full bg-[#181a20] hover:bg-[#2a2d37] text-white text-xs font-semibold gap-1.5 cursor-pointer"
              >
                <Plus size={15} /> Add to Pending Queue
              </Button>
            </form>
          </div>

          {/* Right: Pending Transactions Queue */}
          <div className="lg:col-span-6 rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#f0f2f5] flex items-center justify-between flex-wrap gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#181a20]">
                    Pending Transactions
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#f3f4f6] text-[#374151] tabular-nums">
                    {pending.length}
                  </span>
                </div>
                <p className="text-[11px] text-[#6b7280] mt-0.5">
                  Review your queued entries before saving
                </p>
              </div>

              {pending.length > 0 && (
                <button
                  type="button"
                  onClick={clearPending}
                  className="text-xs font-medium text-[#6b7280] hover:text-[#df473c] transition-colors cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {pending.length === 0 ? (
              <div className="py-16 px-6 text-center space-y-2">
                <p className="text-sm font-medium text-[#5e6472]">No pending entries</p>
                <p className="text-xs text-[#8b92a0] max-w-xs mx-auto">
                  Add transactions on the left for today, yesterday, or earlier dates,
                  then submit them all together.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[#f0f2f5] max-h-96 overflow-y-auto">
                  {pending.map((item) => {
                    const isPositive =
                      item.type === 'income' || item.type === 'refund';
                    const isTransfer = item.type === 'transfer';
                    const title = isTransfer
                      ? `Transfer → ${item.toAccountName || 'Account'}`
                      : item.merchantName ||
                      item.categoryName ||
                      item.notes ||
                      item.type;
                    const subtitle = [
                      formatDate(item.date),
                      item.accountName,
                      !isTransfer && item.merchantName ? item.categoryName : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <div
                        key={item.tempId}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-[#f9fafb]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            {item.categoryColor && (
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ background: item.categoryColor }}
                              />
                            )}
                            <p className="text-sm font-medium text-[#181a20] truncate">
                              {title}
                            </p>
                          </div>
                          <p className="text-xs text-[#8b92a0] truncate mt-0.5">
                            {subtitle}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={cn(
                              'text-sm font-semibold tabular-nums whitespace-nowrap',
                              isPositive
                                ? 'text-[#009e76]'
                                : isTransfer
                                  ? 'text-[#5367ff]'
                                  : 'text-[#181a20]',
                            )}
                          >
                            {`${isPositive ? '+' : isTransfer ? '' : '-'}${formatCurrency(item.amount)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => removePending(item.tempId)}
                            aria-label="Remove pending entry"
                            className="w-7 h-7 rounded-full hover:bg-[#eef0f4] text-[#8b92a0] hover:text-[#df473c] flex items-center justify-center cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Footer Save All CTA */}
                <div className="p-5 bg-[#f9fafb] border-t border-[#f0f2f5] space-y-3">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[#5e6472]">
                      Queued: <strong>{pending.length}</strong> entries
                    </span>
                    <div className="flex items-center gap-3">
                      {pendingInflow > 0 && (
                        <span className="text-[#009e76] font-medium">
                          {`+${formatCurrency(pendingInflow)}`}
                        </span>
                      )}
                      {pendingOutflow > 0 && (
                        <span className="text-[#df473c] font-medium">
                          {`-${formatCurrency(pendingOutflow)}`}
                        </span>
                      )}
                    </div>
                  </div>

                  <Button
                    type="button"
                    disabled={isSavingBatch}
                    onClick={handleSaveAllToDb}
                    className="w-full h-11 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white text-xs font-semibold gap-2 cursor-pointer"
                  >
                    <UploadCloud size={16} />
                    {isSavingBatch
                      ? 'Saving to Database...'
                      : `Add All ${pending.length} Transaction${pending.length !== 1 ? 's' : ''} to Database`}
                  </Button>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
