'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getMonthlyAccountStatements } from '@/actions/transactions';
import { formatCurrency, cn } from '@/lib/utils';
import { MONTHS } from '@/lib/constants';
import {
  ChevronLeft,
  ChevronRight,
  CalendarRange,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';

type StatementsData = Awaited<ReturnType<typeof getMonthlyAccountStatements>>;
type AccountStatement = StatementsData['timelineAccounts'][number];

const ACCOUNT_TYPE_ICONS: Record<string, string> = {
  bank: '🏦',
  wallet: '👛',
  cash: '💵',
  credit_card: '💳',
  meal_card: '🍽️',
  investment: '📈',
};

export default function MonthlyBalancesClient({
  initialData,
}: {
  initialData: StatementsData;
}) {
  const [data, setData] = useState<StatementsData>(initialData);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'by-month' | 'by-account'>('by-month');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    initialData.timelineAccounts[0]?._id ?? '',
  );

  const isAtMinMonth = data.year === data.minYear && data.month === data.minMonth;
  const isAtOrAfterCurrentMonth =
    data.year > data.currentYear ||
    (data.year === data.currentYear && data.month >= data.currentMonth);
  const selectedMonthLabel = `${MONTHS[data.month - 1]} ${data.year}`;

  const yearOptions: number[] = [];
  const maxSelectableYear = Math.max(data.minYear, data.currentYear, data.year);
  for (let y = data.minYear; y <= maxSelectableYear; y++) {
    yearOptions.push(y);
  }

  async function loadPeriod(targetYear: number, targetMonth: number) {
    if (
      targetYear < data.minYear ||
      (targetYear === data.minYear && targetMonth < data.minMonth)
    ) {
      return;
    }
    setLoading(true);
    try {
      const nextData = await getMonthlyAccountStatements(targetYear, targetMonth);
      setData(nextData);
      if (
        nextData.timelineAccounts.length > 0 &&
        !nextData.timelineAccounts.some((a) => a._id === selectedAccountId)
      ) {
        setSelectedAccountId(nextData.timelineAccounts[0]._id);
      }
    } finally {
      setLoading(false);
    }
  }

  function stepMonth(dir: 'prev' | 'next') {
    let m = data.month + (dir === 'next' ? 1 : -1);
    let y = data.year;
    if (m > 12) {
      m = 1;
      y += 1;
    } else if (m < 1) {
      m = 12;
      y -= 1;
    }
    loadPeriod(y, m);
  }

  const activeAccount: AccountStatement | undefined =
    data.timelineAccounts.find((a) => a._id === selectedAccountId) ??
    data.timelineAccounts[0];

  function openAccountTimeline(accountId: string) {
    setSelectedAccountId(accountId);
    setViewMode('by-account');
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold text-white">Monthly Balances</h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-violet-500/15 text-violet-300 border border-violet-500/25">
              <CalendarRange size={12} /> From Jan 2027
            </span>
          </div>
          <p className="text-white/50 text-sm mt-0.5">
            Track starting and ending balances for every account month by month
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* View Mode Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-white/5 border border-white/10 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('by-month')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer border',
                viewMode === 'by-month'
                  ? 'bg-violet-500/20 border-violet-500/30 text-violet-300 shadow-[0_0_12px_rgba(139,92,246,0.15)]'
                  : 'border-transparent text-white/50 hover:text-white/80 hover:bg-white/5',
              )}
            >
              By Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-account')}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer border',
                viewMode === 'by-account'
                  ? 'bg-violet-500/20 border-violet-500/30 text-violet-300 shadow-[0_0_12px_rgba(139,92,246,0.15)]'
                  : 'border-transparent text-white/50 hover:text-white/80 hover:bg-white/5',
              )}
            >
              Account Timeline
            </button>
          </div>

          {/* Month & Year Picker */}
          {viewMode === 'by-month' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Previous month"
                disabled={isAtMinMonth || loading}
                onClick={() => stepMonth('prev')}
                className="p-2 rounded-xl bg-white/5 border border-white/10 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft size={16} />
              </button>

              <select
                aria-label="Select month"
                value={data.month}
                disabled={loading}
                onChange={(e) => loadPeriod(data.year, parseInt(e.target.value, 10))}
                className="px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-violet-500/50"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx + 1} className="bg-[#1a1a2e]">
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Select year"
                value={data.year}
                disabled={loading}
                onChange={(e) => loadPeriod(parseInt(e.target.value, 10), data.month)}
                className="px-3 py-2 bg-white/5 border border-white/10 rounded-xl text-white text-sm focus:outline-none focus:border-violet-500/50"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y} className="bg-[#1a1a2e]">
                    {y}
                  </option>
                ))}
              </select>

              <button
                type="button"
                aria-label="Next month"
                disabled={isAtOrAfterCurrentMonth || loading}
                onClick={() => stepMonth('next')}
                className="p-2 rounded-xl bg-white/5 border border-white/10 text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Future / Not Yet Started State */}
      {!data.hasTrackingStarted || (viewMode === 'by-month' && data.isFutureMonth) ? (
        <div className="rounded-2xl border border-white/10 bg-(--card-bg) p-16 text-center space-y-2.5">
          <CalendarRange size={36} className="mx-auto text-violet-400/70" />
          <h2 className="text-white font-semibold text-base">
            No data for {selectedMonthLabel} yet
          </h2>
          <p className="text-white/50 text-sm max-w-md mx-auto">
            {!data.hasTrackingStarted
              ? 'Monthly starting and ending balances will begin from January 2027. Future months are not shown.'
              : `${selectedMonthLabel} has not started yet. Future months are not shown.`}
          </p>
        </div>
      ) : data.timelineAccounts.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-(--card-bg) p-16 text-center space-y-3">
          <Wallet size={36} className="mx-auto text-white/30" />
          <p className="text-white/60 text-sm">
            No accounts yet. Create an account to track monthly starting and ending balances.
          </p>
          <Link
            href="/accounts"
            className="inline-flex px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-600 text-white text-sm font-medium transition-colors"
          >
            Go to Accounts
          </Link>
        </div>
      ) : viewMode === 'by-month' && data.totals ? (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-white/10 bg-(--card-bg) p-5">
              <p className="text-white/50 text-xs uppercase tracking-wider font-medium mb-1">
                Starting Balance
              </p>
              {loading ? (
                <Skeleton className="h-8 w-32" />
              ) : (
                <p
                  className={cn(
                    'text-2xl font-bold',
                    data.totals.startingBalance < 0 ? 'text-rose-400' : 'text-white',
                  )}
                >
                  {formatCurrency(data.totals.startingBalance)}
                </p>
              )}
              <p className="text-white/35 text-xs mt-1">1 {selectedMonthLabel}</p>
            </div>

            <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-5">
              <p className="text-emerald-300/70 text-xs uppercase tracking-wider font-medium mb-1 flex items-center gap-1">
                <ArrowUpRight size={14} /> Total Inflows
              </p>
              {loading ? (
                <Skeleton className="h-8 w-32" />
              ) : (
                <p className="text-2xl font-bold text-emerald-300">
                  +{formatCurrency(data.totals.inflows)}
                </p>
              )}
              <p className="text-emerald-300/50 text-xs mt-1">
                Income, refunds & transfers in
              </p>
            </div>

            <div className="rounded-2xl border border-rose-500/20 bg-rose-500/10 p-5">
              <p className="text-rose-300/70 text-xs uppercase tracking-wider font-medium mb-1 flex items-center gap-1">
                <ArrowDownRight size={14} /> Total Outflows
              </p>
              {loading ? (
                <Skeleton className="h-8 w-32" />
              ) : (
                <p className="text-2xl font-bold text-rose-300">
                  -{formatCurrency(data.totals.outflows)}
                </p>
              )}
              <p className="text-rose-300/50 text-xs mt-1">
                Expenses & transfers out
              </p>
            </div>

            <div className="rounded-2xl border border-violet-500/25 bg-violet-500/10 p-5">
              <p className="text-violet-300/80 text-xs uppercase tracking-wider font-medium mb-1">
                Ending Balance
              </p>
              {loading ? (
                <Skeleton className="h-8 w-32" />
              ) : (
                <p
                  className={cn(
                    'text-2xl font-bold',
                    data.totals.endingBalance < 0 ? 'text-rose-300' : 'text-white',
                  )}
                >
                  {formatCurrency(data.totals.endingBalance)}
                </p>
              )}
              <p
                className={cn(
                  'text-xs mt-1 font-medium',
                  data.totals.netChange > 0
                    ? 'text-emerald-300'
                    : data.totals.netChange < 0
                      ? 'text-rose-300'
                      : 'text-white/40',
                )}
              >
                Net {data.totals.netChange >= 0 ? '+' : ''}
                {formatCurrency(data.totals.netChange)} in {selectedMonthLabel}
              </p>
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-white/10 bg-(--card-bg) overflow-hidden">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-white font-semibold">
                  Account Breakdown — {selectedMonthLabel}
                </h2>
                <p className="text-white/40 text-xs mt-0.5">
                  Click any account to inspect its monthly history from Jan 2027
                </p>
              </div>
              <span className="text-xs text-white/40">
                {data.accounts.length} account{data.accounts.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-white/10">
                    <th className="text-left px-5 py-3 text-xs text-white/40 font-medium">
                      Account
                    </th>
                    <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                      Starting Balance
                    </th>
                    <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                      Inflows
                    </th>
                    <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                      Outflows
                    </th>
                    <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                      Net Change
                    </th>
                    <th className="text-right px-5 py-3 text-xs text-white/40 font-medium">
                      Ending Balance
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading
                    ? Array.from({ length: 4 }).map((_, i) => (
                        <tr key={i} className="border-b border-white/5">
                          <td colSpan={6} className="px-5 py-3.5">
                            <Skeleton className="h-7 w-full" />
                          </td>
                        </tr>
                      ))
                    : data.accounts.map((acc) => (
                        <tr
                          key={acc._id}
                          onClick={() => openAccountTimeline(acc._id)}
                          className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer group"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0"
                                style={{ background: `${acc.color}25` }}
                              >
                                {ACCOUNT_TYPE_ICONS[acc.type] || '💰'}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-white font-medium text-sm group-hover:text-violet-300 transition-colors">
                                    {acc.name}
                                  </span>
                                  {acc.isDefault && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/25">
                                      Default
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-white/40 capitalize">
                                  {acc.type.replace('_', ' ')} • {acc.transactionCount}{' '}
                                  txn{acc.transactionCount !== 1 ? 's' : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td
                            className={cn(
                              'px-4 py-3.5 text-right text-sm font-medium whitespace-nowrap',
                              acc.startingBalance < 0 ? 'text-rose-400' : 'text-white/80',
                            )}
                          >
                            {formatCurrency(acc.startingBalance)}
                          </td>
                          <td className="px-4 py-3.5 text-right text-sm font-medium text-emerald-400 whitespace-nowrap">
                            +{formatCurrency(acc.inflows)}
                          </td>
                          <td className="px-4 py-3.5 text-right text-sm font-medium text-rose-400 whitespace-nowrap">
                            -{formatCurrency(acc.outflows)}
                          </td>
                          <td
                            className={cn(
                              'px-4 py-3.5 text-right text-sm font-semibold whitespace-nowrap',
                              acc.netChange > 0
                                ? 'text-emerald-400'
                                : acc.netChange < 0
                                  ? 'text-rose-400'
                                  : 'text-white/40',
                            )}
                          >
                            {acc.netChange > 0 ? '+' : ''}
                            {formatCurrency(acc.netChange)}
                          </td>
                          <td
                            className={cn(
                              'px-5 py-3.5 text-right text-sm font-bold whitespace-nowrap',
                              acc.endingBalance < 0 ? 'text-rose-400' : 'text-white',
                            )}
                          >
                            {formatCurrency(acc.endingBalance)}
                          </td>
                        </tr>
                      ))}
                </tbody>
                {!loading && (
                  <tfoot>
                    <tr className="bg-white/5 border-t border-white/10">
                      <td className="px-5 py-3.5 text-xs font-semibold uppercase tracking-wider text-white/60">
                        All Accounts Total
                      </td>
                      <td className="px-4 py-3.5 text-right text-sm font-bold text-white whitespace-nowrap">
                        {formatCurrency(data.totals.startingBalance)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-sm font-bold text-emerald-400 whitespace-nowrap">
                        +{formatCurrency(data.totals.inflows)}
                      </td>
                      <td className="px-4 py-3.5 text-right text-sm font-bold text-rose-400 whitespace-nowrap">
                        -{formatCurrency(data.totals.outflows)}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-3.5 text-right text-sm font-bold whitespace-nowrap',
                          data.totals.netChange > 0
                            ? 'text-emerald-400'
                            : data.totals.netChange < 0
                              ? 'text-rose-400'
                              : 'text-white/50',
                        )}
                      >
                        {data.totals.netChange > 0 ? '+' : ''}
                        {formatCurrency(data.totals.netChange)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-sm font-bold text-violet-300 whitespace-nowrap">
                        {formatCurrency(data.totals.endingBalance)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {loading
              ? Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-36 w-full rounded-2xl" />
                ))
              : data.accounts.map((acc) => (
                  <div
                    key={acc._id}
                    onClick={() => openAccountTimeline(acc._id)}
                    className="rounded-2xl border border-white/10 bg-(--card-bg) p-4 space-y-3 cursor-pointer hover:border-white/20 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-lg"
                          style={{ background: `${acc.color}25` }}
                        >
                          {ACCOUNT_TYPE_ICONS[acc.type] || '💰'}
                        </div>
                        <div>
                          <p className="text-white font-semibold text-sm">{acc.name}</p>
                          <p className="text-[11px] text-white/40 capitalize">
                            {acc.type.replace('_', ' ')} • {acc.transactionCount} txns
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-semibold px-2 py-0.5 rounded-full',
                          acc.netChange > 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : acc.netChange < 0
                              ? 'bg-rose-500/15 text-rose-300'
                              : 'bg-white/5 text-white/40',
                        )}
                      >
                        {acc.netChange > 0 ? '+' : ''}
                        {formatCurrency(acc.netChange)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-sm">
                      <div>
                        <p className="text-[11px] text-white/40">Starting</p>
                        <p className="text-white/90 font-semibold">
                          {formatCurrency(acc.startingBalance)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-white/40">Ending</p>
                        <p className="text-white font-bold">
                          {formatCurrency(acc.endingBalance)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-white/40">Inflows</p>
                        <p className="text-emerald-400 text-xs font-medium">
                          +{formatCurrency(acc.inflows)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] text-white/40">Outflows</p>
                        <p className="text-rose-400 text-xs font-medium">
                          -{formatCurrency(acc.outflows)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
          </div>
        </>
      ) : (
        /* ── Account Timeline Mode (Jan 2027 onward, up to current month) ──────── */
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {data.timelineAccounts.map((acc) => {
              const selected = activeAccount?._id === acc._id;
              return (
                <button
                  key={acc._id}
                  type="button"
                  onClick={() => setSelectedAccountId(acc._id)}
                  className={cn(
                    'flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer',
                    selected
                      ? 'bg-violet-500/20 border-violet-500/40 text-white shadow-[0_0_12px_rgba(139,92,246,0.15)]'
                      : 'bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10',
                  )}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: acc.color }}
                  />
                  <span>{acc.name}</span>
                </button>
              );
            })}
          </div>

          {activeAccount && (
            <div className="rounded-2xl border border-white/10 bg-(--card-bg) overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-xl"
                    style={{ background: `${activeAccount.color}25` }}
                  >
                    {ACCOUNT_TYPE_ICONS[activeAccount.type] || '💰'}
                  </div>
                  <div>
                    <h2 className="text-white font-semibold">{activeAccount.name}</h2>
                    <p className="text-xs text-white/40 capitalize">
                      {activeAccount.type.replace('_', ' ')} • Monthly progression from Jan
                      2027
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-white/40 uppercase tracking-wider">
                    Current Balance
                  </p>
                  <p className="text-lg font-bold text-white">
                    {formatCurrency(activeAccount.currentBalance)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="text-left px-5 py-3 text-xs text-white/40 font-medium">
                        Month
                      </th>
                      <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                        Starting
                      </th>
                      <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                        Inflows
                      </th>
                      <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                        Outflows
                      </th>
                      <th className="text-right px-4 py-3 text-xs text-white/40 font-medium">
                        Net Change
                      </th>
                      <th className="text-right px-5 py-3 text-xs text-white/40 font-medium">
                        Ending
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeAccount.history.map((row) => (
                      <tr
                        key={`${row.year}-${row.month}`}
                        onClick={() => {
                          setViewMode('by-month');
                          loadPeriod(row.year, row.month);
                        }}
                        className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        <td className="px-5 py-3.5">
                          <p className="text-sm font-medium text-white/90">{row.label}</p>
                          <p className="text-[11px] text-white/40">
                            {row.transactionCount} txn
                            {row.transactionCount !== 1 ? 's' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-right text-sm text-white/80 whitespace-nowrap">
                          {formatCurrency(row.startingBalance)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-sm text-emerald-400 whitespace-nowrap">
                          +{formatCurrency(row.inflows)}
                        </td>
                        <td className="px-4 py-3.5 text-right text-sm text-rose-400 whitespace-nowrap">
                          -{formatCurrency(row.outflows)}
                        </td>
                        <td
                          className={cn(
                            'px-4 py-3.5 text-right text-sm font-semibold whitespace-nowrap',
                            row.netChange > 0
                              ? 'text-emerald-400'
                              : row.netChange < 0
                                ? 'text-rose-400'
                                : 'text-white/40',
                          )}
                        >
                          {row.netChange > 0 ? '+' : ''}
                          {formatCurrency(row.netChange)}
                        </td>
                        <td className="px-5 py-3.5 text-right text-sm font-bold text-white whitespace-nowrap">
                          {formatCurrency(row.endingBalance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
