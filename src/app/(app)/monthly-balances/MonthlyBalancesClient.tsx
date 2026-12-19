'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getMonthlyAccountStatements } from '@/actions/transactions';
import { formatCurrency, cn } from '@/lib/utils';
import { MONTHS } from '@/lib/constants';
import { ChevronLeft, ChevronRight, CalendarRange, Wallet } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { AccountTypeIcon } from '@/components/ui/account-icon';
import { FancySelect } from '@/components/ui/select';

import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  setStatementsPeriod,
  type StatementsData,
} from '@/store/financeSlice';

type AccountStatement = StatementsData['timelineAccounts'][number];

export default function MonthlyBalancesClient() {
  const dispatch = useAppDispatch();
  const statementsByPeriod = useAppSelector((s) => s.finance.statementsByPeriod);
  const defaultStatementKey = useAppSelector((s) => s.finance.defaultStatementKey);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'by-month' | 'by-account'>('by-month');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  const resolvedKey = activeKey ?? defaultStatementKey ?? '';
  const data = resolvedKey ? statementsByPeriod[resolvedKey] : undefined;

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72 mt-1.5" />
          </div>
          <Skeleton className="h-9 w-56 rounded-full" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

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
    if (!data) return;
    if (
      targetYear < data.minYear ||
      (targetYear === data.minYear && targetMonth < data.minMonth)
    ) {
      return;
    }
    const key = `${targetYear}-${targetMonth}`;
    if (statementsByPeriod[key]) {
      setActiveKey(key);
      return;
    }
    setLoading(true);
    try {
      const nextData = await getMonthlyAccountStatements(targetYear, targetMonth);
      dispatch(setStatementsPeriod({ key, data: nextData }));
      setActiveKey(key);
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
    if (!data) return;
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
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">
              Monthly Statements
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#00b386]/10 text-[#008f6b]">
              <CalendarRange size={11} /> Starts Jan 2027
            </span>
          </div>
          <p className="text-[#6b7280] text-xs mt-0.5">
            Opening and closing balance statements per account
          </p>
        </div>

        {viewMode === 'by-month' && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              aria-label="Previous month"
              disabled={isAtMinMonth || loading}
              onClick={() => stepMonth('prev')}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-white border border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>

            <FancySelect
              pill
              ariaLabel="Select month"
              disabled={loading}
              value={String(data.month)}
              onValueChange={(val) => loadPeriod(data.year, parseInt(val, 10))}
              options={MONTHS.map((label, idx) => ({
                value: String(idx + 1),
                label,
              }))}
            />

            <FancySelect
              pill
              ariaLabel="Select year"
              disabled={loading}
              value={String(data.year)}
              onValueChange={(val) => loadPeriod(parseInt(val, 10), data.month)}
              options={yearOptions.map((y) => ({
                value: String(y),
                label: String(y),
              }))}
            />

            <button
              type="button"
              aria-label="Next month"
              disabled={isAtOrAfterCurrentMonth || loading}
              onClick={() => stepMonth('next')}
              className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-white border border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        )}
      </div>

      {/* Underline Tabs */}
      <div className="flex items-center gap-6 border-b border-[#e5e7eb]">
        <button
          type="button"
          onClick={() => setViewMode('by-month')}
          className={cn(
            'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
            viewMode === 'by-month'
              ? 'border-[#00b386] text-[#181a20]'
              : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
          )}
        >
          By Month
        </button>
        <button
          type="button"
          onClick={() => setViewMode('by-account')}
          className={cn(
            'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
            viewMode === 'by-account'
              ? 'border-[#00b386] text-[#181a20]'
              : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
          )}
        >
          Account Timeline
        </button>
      </div>

      {/* Future / Not Yet Started State */}
      {!data.hasTrackingStarted || (viewMode === 'by-month' && data.isFutureMonth) ? (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-16 text-center space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="w-12 h-12 rounded-full bg-[#00b386]/10 text-[#009e76] flex items-center justify-center mx-auto">
            <CalendarRange size={22} />
          </div>
          <h2 className="text-[#181a20] font-semibold text-base">
            No statement for {selectedMonthLabel} yet
          </h2>
          <p className="text-[#6b7280] text-xs max-w-md mx-auto leading-relaxed">
            {!data.hasTrackingStarted
              ? 'Monthly starting and ending balances begin from January 2027. Future months are hidden until they start.'
              : `${selectedMonthLabel} has not started yet. Future months are not shown.`}
          </p>
        </div>
      ) : data.timelineAccounts.length === 0 ? (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-16 text-center space-y-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <Wallet size={32} className="mx-auto text-[#8b92a0]" />
          <p className="text-[#6b7280] text-sm">
            No accounts yet. Create an account to track monthly statements.
          </p>
          <Link
            href="/accounts"
            className="inline-flex px-5 py-2 rounded-full bg-[#00b386] hover:bg-[#009e76] text-white text-xs font-semibold transition-colors"
          >
            Go to Accounts
          </Link>
        </div>
      ) : viewMode === 'by-month' && data.totals ? (
        <>
          <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            <div className="flex items-start justify-between flex-wrap gap-4">
              <div>
                <p className="text-xs font-medium text-[#6b7280]">
                  Closing Net Worth — {selectedMonthLabel}
                </p>
                {loading ? (
                  <Skeleton className="h-9 w-44 mt-1" />
                ) : (
                  <div className="flex items-baseline gap-3 mt-1 flex-wrap">
                    <p
                      className={cn(
                        'text-3xl font-semibold tracking-tight tabular-nums',
                        data.totals.endingBalance < 0
                          ? 'text-[#df473c]'
                          : 'text-[#181a20]',
                      )}
                    >
                      {formatCurrency(data.totals.endingBalance)}
                    </p>
                    <span
                      className={cn(
                        'px-2.5 py-0.5 rounded-full text-xs font-medium tabular-nums',
                        data.totals.netChange >= 0
                          ? 'bg-[#00b386]/10 text-[#008f6b]'
                          : 'bg-[#df473c]/10 text-[#df473c]',
                      )}
                    >
                      {data.totals.netChange >= 0 ? '+' : ''}
                      {formatCurrency(data.totals.netChange)} net change
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-6 sm:gap-8">
                <div>
                  <p className="text-xs text-[#6b7280]">
                    Opening (1 {MONTHS[data.month - 1].slice(0, 3)})
                  </p>
                  <p className="text-base font-semibold text-[#374151] tabular-nums mt-0.5">
                    {formatCurrency(data.totals.startingBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6b7280]">Total Inflows</p>
                  <p className="text-base font-semibold text-[#009e76] tabular-nums mt-0.5">
                    +{formatCurrency(data.totals.inflows)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6b7280]">Total Outflows</p>
                  <p className="text-base font-semibold text-[#df473c] tabular-nums mt-0.5">
                    -{formatCurrency(data.totals.outflows)}
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
            <div className="px-6 py-4 border-b border-[#f0f2f5] flex items-center justify-between">
              <h2 className="text-[#181a20] text-sm font-semibold">
                Account Breakdown
              </h2>
              <span className="text-xs text-[#8b92a0]">
                Click an account to view its timeline
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#f0f2f5] bg-[#f9fafb]">
                    <th className="text-left px-6 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Account
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Starting
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Inflows
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Outflows
                    </th>
                    <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Net Change
                    </th>
                    <th className="text-right px-6 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                      Ending
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f2f5]">
                  {data.accounts.map((acc) => (
                    <tr
                      key={acc._id}
                      onClick={() => openAccountTimeline(acc._id)}
                      className="hover:bg-[#f9fafb] transition-colors cursor-pointer group"
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-8 h-8 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb] shrink-0"
                            style={{ color: acc.color }}
                          >
                            <AccountTypeIcon type={acc.type} size={14} />
                          </div>
                          <div>
                            <span className="text-[#181a20] font-medium text-sm group-hover:text-[#009e76] transition-colors">
                              {acc.name}
                            </span>
                            <p className="text-[11px] text-[#8b92a0] capitalize">
                              {acc.type.replace('_', ' ')} · {acc.transactionCount} txn
                              {acc.transactionCount !== 1 ? 's' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right text-sm text-[#374151] tabular-nums">
                        {formatCurrency(acc.startingBalance)}
                      </td>
                      <td className="px-4 py-4 text-right text-sm text-[#009e76] tabular-nums">
                        +{formatCurrency(acc.inflows)}
                      </td>
                      <td className="px-4 py-4 text-right text-sm text-[#df473c] tabular-nums">
                        -{formatCurrency(acc.outflows)}
                      </td>
                      <td
                        className={cn(
                          'px-4 py-4 text-right text-sm font-semibold tabular-nums',
                          acc.netChange > 0
                            ? 'text-[#009e76]'
                            : acc.netChange < 0
                              ? 'text-[#df473c]'
                              : 'text-[#8b92a0]',
                        )}
                      >
                        {acc.netChange > 0 ? '+' : ''}
                        {formatCurrency(acc.netChange)}
                      </td>
                      <td className="px-6 py-4 text-right text-sm font-semibold text-[#181a20] tabular-nums">
                        {formatCurrency(acc.endingBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {data.accounts.map((acc) => (
              <div
                key={acc._id}
                onClick={() => openAccountTimeline(acc._id)}
                className="rounded-2xl border border-[#e5e7eb] bg-white p-4 space-y-3 cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb]"
                      style={{ color: acc.color }}
                    >
                      <AccountTypeIcon type={acc.type} size={15} />
                    </div>
                    <div>
                      <p className="text-[#181a20] font-semibold text-sm">{acc.name}</p>
                      <p className="text-[11px] text-[#8b92a0] capitalize">
                        {acc.type.replace('_', ' ')} · {acc.transactionCount} txns
                      </p>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-semibold px-2.5 py-0.5 rounded-full tabular-nums',
                      acc.netChange > 0
                        ? 'bg-[#00b386]/10 text-[#008f6b]'
                        : acc.netChange < 0
                          ? 'bg-[#df473c]/10 text-[#df473c]'
                          : 'bg-[#f3f4f6] text-[#6b7280]',
                    )}
                  >
                    {acc.netChange > 0 ? '+' : ''}
                    {formatCurrency(acc.netChange)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#f0f2f5] text-sm">
                  <div>
                    <p className="text-[11px] text-[#8b92a0]">Starting</p>
                    <p className="text-[#374151] font-semibold tabular-nums">
                      {formatCurrency(acc.startingBalance)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#8b92a0]">Ending</p>
                    <p className="text-[#181a20] font-semibold tabular-nums">
                      {formatCurrency(acc.endingBalance)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : (
        /* Account Timeline Mode */
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {data.timelineAccounts.map((acc) => {
              const selected = activeAccount?._id === acc._id;
              return (
                <button
                  key={acc._id}
                  type="button"
                  onClick={() => setSelectedAccountId(acc._id)}
                  className={cn(
                    'flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                    selected
                      ? 'bg-[#00b386]/10 border-[#00b386] text-[#008f6b]'
                      : 'bg-white border-[#e5e7eb] text-[#5e6472] hover:text-[#181a20]',
                  )}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: acc.color }}
                  />
                  <span>{acc.name}</span>
                </button>
              );
            })}
          </div>

          {activeAccount && (
            <div className="rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
              <div className="px-6 py-4 border-b border-[#f0f2f5] flex items-center justify-between flex-wrap gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className="w-9 h-9 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb]"
                    style={{ color: activeAccount.color }}
                  >
                    <AccountTypeIcon type={activeAccount.type} size={16} />
                  </div>
                  <div>
                    <h2 className="text-[#181a20] text-sm font-semibold">
                      {activeAccount.name}
                    </h2>
                    <p className="text-xs text-[#8b92a0] capitalize">
                      {activeAccount.type.replace('_', ' ')} · Progression from Jan 2027
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#8b92a0] uppercase tracking-wider">
                    Current Balance
                  </p>
                  <p className="text-base font-semibold text-[#181a20] tabular-nums">
                    {formatCurrency(activeAccount.currentBalance)}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#f0f2f5] bg-[#f9fafb]">
                      <th className="text-left px-6 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Month
                      </th>
                      <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Starting
                      </th>
                      <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Inflows
                      </th>
                      <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Outflows
                      </th>
                      <th className="text-right px-4 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Net Change
                      </th>
                      <th className="text-right px-6 py-3 text-[11px] uppercase tracking-wider text-[#6b7280] font-medium">
                        Ending
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0f2f5]">
                    {activeAccount.history.map((row) => (
                      <tr
                        key={`${row.year}-${row.month}`}
                        onClick={() => {
                          setViewMode('by-month');
                          loadPeriod(row.year, row.month);
                        }}
                        className="hover:bg-[#f9fafb] transition-colors cursor-pointer"
                      >
                        <td className="px-6 py-4">
                          <p className="text-sm font-medium text-[#181a20]">{row.label}</p>
                          <p className="text-[11px] text-[#8b92a0] tabular-nums">
                            {row.transactionCount} txn
                            {row.transactionCount !== 1 ? 's' : ''}
                          </p>
                        </td>
                        <td className="px-4 py-4 text-right text-sm text-[#374151] tabular-nums">
                          {formatCurrency(row.startingBalance)}
                        </td>
                        <td className="px-4 py-4 text-right text-sm text-[#009e76] tabular-nums">
                          +{formatCurrency(row.inflows)}
                        </td>
                        <td className="px-4 py-4 text-right text-sm text-[#df473c] tabular-nums">
                          -{formatCurrency(row.outflows)}
                        </td>
                        <td
                          className={cn(
                            'px-4 py-4 text-right text-sm font-semibold tabular-nums',
                            row.netChange > 0
                              ? 'text-[#009e76]'
                              : row.netChange < 0
                                ? 'text-[#df473c]'
                                : 'text-[#8b92a0]',
                          )}
                        >
                          {row.netChange > 0 ? '+' : ''}
                          {formatCurrency(row.netChange)}
                        </td>
                        <td className="px-6 py-4 text-right text-sm font-semibold text-[#181a20] tabular-nums">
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
