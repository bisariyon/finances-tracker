'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getDashboardData } from '@/actions/transactions';
import { formatCurrency, cn } from '@/lib/utils';
import { MONTHS } from '@/lib/constants';
import {
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { AccountTypeIcon } from '@/components/ui/account-icon';

import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  setDashboardPeriod,
  type DashboardData,
} from '@/store/financeSlice';

type TooltipPayloadItem = {
  name: string;
  value: number;
  color: string;
};

type AccountSummary = {
  _id: string;
  name: string;
  type: string;
  balance: number;
  color: string;
};

const CUSTOM_TOOLTIP = ({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
}) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white border border-[#e5e7eb] rounded-xl px-3.5 py-2.5 shadow-lg text-xs">
        <p className="text-[#6b7280] mb-1.5 font-medium">{label}</p>
        {payload.map((p, i) => (
          <p key={i} style={{ color: p.color }} className="font-semibold tabular-nums">
            {p.name}: {formatCurrency(p.value)}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export default function DashboardClient() {
  const dispatch = useAppDispatch();
  const dashboardByPeriod = useAppSelector((s) => s.finance.dashboardByPeriod);
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [loading, setLoading] = useState(false);

  const periodKey = `${year}-${month}`;
  const rawData = dashboardByPeriod[periodKey];

  async function navigate(dir: 'prev' | 'next') {
    let m = month + (dir === 'next' ? 1 : -1);
    let y = year;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (m < 1) {
      m = 12;
      y--;
    }
    const nextKey = `${y}-${m}`;
    setMonth(m);
    setYear(y);
    if (dashboardByPeriod[nextKey]) return;

    setLoading(true);
    try {
      const newData = await getDashboardData(m, y);
      dispatch(setDashboardPeriod({ key: nextKey, data: newData as unknown as DashboardData }));
    } finally {
      setLoading(false);
    }
  }

  const isLoading = loading || !rawData;
  const data: DashboardData = rawData ?? {
    totalBalance: 0,
    totalIncome: 0,
    totalExpense: 0,
    savings: 0,
    accounts: [],
    recentTransactions: [],
    categoryBreakdown: [],
    merchantBreakdown: [],
    monthlyTrend: [],
  };

  const savingsRate =
    data.totalIncome > 0
      ? Math.round((data.savings / data.totalIncome) * 100)
      : 0;

  const positiveAccountsSum = (data.accounts as unknown as AccountSummary[])
    .filter((a) => a.balance > 0)
    .reduce((sum, a) => sum + a.balance, 0);

  const totalCategorySpend = data.categoryBreakdown.reduce(
    (s, c) => s + c.amount,
    0,
  );
  const topFiveCategories = data.categoryBreakdown.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Net Worth & Cashflow Curve Card */}
      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <p className="text-xs font-medium text-[#6b7280]">Total Net Worth</p>
            <div className="flex items-baseline gap-3 flex-wrap mt-1">
              {isLoading ? (
                <Skeleton className="h-9 w-44" />
              ) : (
                <h1
                  className={cn(
                    'text-3xl font-semibold tracking-tight tabular-nums',
                    data.totalBalance < 0 ? 'text-[#df473c]' : 'text-[#181a20]',
                  )}
                >
                  {formatCurrency(data.totalBalance)}
                </h1>
              )}
              {!isLoading && (
                <span
                  className={cn(
                    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium tabular-nums',
                    data.savings >= 0
                      ? 'bg-[#00b386]/10 text-[#008f6b]'
                      : 'bg-[#df473c]/10 text-[#df473c]',
                  )}
                >
                  {data.savings >= 0 ? '+' : ''}
                  {formatCurrency(data.savings)} ({savingsRate}% saved)
                </span>
              )}
            </div>
          </div>

          <div className="inline-flex items-center gap-1 bg-[#f7f8fa] border border-[#e5e7eb] rounded-full p-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => navigate('prev')}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-white transition-colors cursor-pointer"
            >
              <ChevronLeft size={15} />
            </button>
            <span className="text-[#181a20] font-medium text-xs px-2.5 tabular-nums">
              {MONTHS[month - 1]} {year}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => navigate('next')}
              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-white transition-colors cursor-pointer"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-6 pt-5 border-t border-[#f0f2f5]">
          <div>
            <p className="text-xs text-[#6b7280]">Income</p>
            {isLoading ? (
              <Skeleton className="h-6 w-24 mt-1" />
            ) : (
              <p className="text-base sm:text-lg font-semibold text-[#009e76] tabular-nums whitespace-nowrap mt-0.5">
                {`+${formatCurrency(data.totalIncome)}`}
              </p>
            )}
          </div>
          <div className="border-l border-[#f0f2f5] pl-4">
            <p className="text-xs text-[#6b7280]">Expenses</p>
            {isLoading ? (
              <Skeleton className="h-6 w-24 mt-1" />
            ) : (
              <p className="text-base sm:text-lg font-semibold text-[#df473c] tabular-nums whitespace-nowrap mt-0.5">
                {`-${formatCurrency(data.totalExpense)}`}
              </p>
            )}
          </div>
          <div className="col-span-2 sm:col-span-1 pt-3 border-t border-[#f0f2f5] sm:pt-0 sm:border-t-0 sm:border-l sm:pl-4">
            <p className="text-xs text-[#6b7280]">Net Cashflow</p>
            {isLoading ? (
              <Skeleton className="h-6 w-24 mt-1" />
            ) : (
              <p
                className={cn(
                  'text-base sm:text-lg font-semibold tabular-nums whitespace-nowrap mt-0.5',
                  data.savings >= 0 ? 'text-[#181a20]' : 'text-[#df473c]',
                )}
              >
                {`${data.savings >= 0 ? '+' : ''}${formatCurrency(data.savings)}`}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[#5e6472]">
              6-Month Cashflow Trend
            </span>
            <div className="flex items-center gap-4 text-[11px] text-[#5e6472]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#00b386]" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#df473c]" /> Expense
              </span>
            </div>
          </div>
          {isLoading ? (
            <Skeleton className="h-56 w-full rounded-xl" />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={data.monthlyTrend}>
                <defs>
                  <linearGradient id="incomeGradLight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#00b386" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#00b386" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="expenseGradLight" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#df473c" stopOpacity={0.1} />
                    <stop offset="100%" stopColor="#df473c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#eef0f4" />
                <XAxis
                  dataKey="month"
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  tick={{ fill: '#8b92a0' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  fontSize={11}
                  tick={{ fill: '#8b92a0' }}
                  tickFormatter={(v: number) => `₹${(v / 1000).toFixed(0)}k`}
                  width={46}
                />
                <Tooltip content={<CUSTOM_TOOLTIP />} />
                <Area
                  type="monotone"
                  dataKey="income"
                  name="Income"
                  stroke="#00b386"
                  strokeWidth={2}
                  fill="url(#incomeGradLight)"
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  name="Expense"
                  stroke="#df473c"
                  strokeWidth={2}
                  fill="url(#expenseGradLight)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Balanced 2-Column Bottom Row: Accounts & Top 5 Spending */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Accounts */}
        <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#181a20]">Accounts</h2>
            <Link
              href="/accounts"
              prefetch={true}
              className="text-xs font-medium text-[#009e76] hover:underline"
            >
              Manage
            </Link>
          </div>

          {data.accounts.length === 0 ? (
            <p className="text-[#8b92a0] text-xs text-center py-6">No accounts yet</p>
          ) : (
            <>
              {positiveAccountsSum > 0 && (
                <div className="h-2 w-full rounded-full overflow-hidden flex gap-0.5 bg-[#f3f4f6] mb-5">
                  {(data.accounts as unknown as AccountSummary[])
                    .filter((a) => a.balance > 0)
                    .map((acc) => (
                      <div
                        key={acc._id}
                        style={{
                          width: `${(acc.balance / positiveAccountsSum) * 100}%`,
                          background: acc.color,
                        }}
                      />
                    ))}
                </div>
              )}

              <div className="space-y-3.5">
                {(data.accounts as unknown as AccountSummary[]).map((acc) => {
                  const share =
                    positiveAccountsSum > 0 && acc.balance > 0
                      ? Math.round((acc.balance / positiveAccountsSum) * 100)
                      : 0;
                  return (
                    <div key={acc._id} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-8 h-8 rounded-full flex items-center justify-center bg-[#f7f8fa] border border-[#e5e7eb] shrink-0"
                          style={{ color: acc.color }}
                        >
                          <AccountTypeIcon type={acc.type} size={14} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#181a20] truncate">
                            {acc.name}
                          </p>
                          <p className="text-[11px] text-[#8b92a0] tabular-nums">
                            {share}% share
                          </p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'text-xs font-semibold tabular-nums shrink-0',
                          acc.balance < 0 ? 'text-[#df473c]' : 'text-[#181a20]',
                        )}
                      >
                        {formatCurrency(acc.balance)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Top 5 Spending */}
        <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[#181a20]">Top 5 Spending</h2>
            <Link
              href="/analytics"
              prefetch={true}
              className="text-xs font-medium text-[#009e76] hover:underline"
            >
              Analytics
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-3.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          ) : topFiveCategories.length === 0 ? (
            <p className="text-[#8b92a0] text-xs text-center py-8">
              No spending data this month
            </p>
          ) : (
            <div className="space-y-4">
              {topFiveCategories.map((cat) => {
                const pct =
                  totalCategorySpend > 0 ? (cat.amount / totalCategorySpend) * 100 : 0;
                return (
                  <div key={cat.name}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#374151] font-medium truncate">
                        {cat.name}
                      </span>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-[#8b92a0] text-[11px] tabular-nums">
                          {pct.toFixed(0)}%
                        </span>
                        <span className="text-[#181a20] font-semibold tabular-nums">
                          {formatCurrency(cat.amount)}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-[#f3f4f6] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, background: cat.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
