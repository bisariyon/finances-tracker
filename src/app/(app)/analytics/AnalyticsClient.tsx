'use client';

import { useState, useEffect } from 'react';
import { getAnalyticsData, getMonthlyBreakdown } from '@/actions/transactions';
import { formatCurrency, cn } from '@/lib/utils';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  AreaChart,
  Area,
} from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { FancySelect } from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import {
  setAnalyticsYear,
  setMonthlyBreakdownPeriod,
  type AnalyticsData,
} from '@/store/financeSlice';

const CUSTOM_TOOLTIP = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white border border-[#e5e7eb] rounded-xl px-3.5 py-2.5 shadow-lg text-xs">
        <p className="text-[#6b7280] mb-1.5 font-medium">{label}</p>
        {payload.map((p: any, i: number) => (
          <p key={i} style={{ color: p.color }} className="font-semibold tabular-nums">
            {p.name}: {formatCurrency(p.value)}
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export default function AnalyticsClient() {
  const dispatch = useAppDispatch();
  const analyticsByYear = useAppSelector((s) => s.finance.analyticsByYear);
  const monthlyBreakdownByPeriod = useAppSelector(
    (s) => s.finance.monthlyBreakdownByPeriod,
  );
  const defaultYear = new Date().getFullYear();

  const [year, setYear] = useState(defaultYear);
  const [loading, setLoading] = useState(false);

  const [activeView, setActiveView] = useState<'yearly' | 'monthly'>('monthly');
  const [yearlyChartMode, setYearlyChartMode] = useState<'bars' | 'curve'>('bars');
  const [transactionFilter, setTransactionFilter] = useState<
    'all' | 'expense' | 'income' | 'transfer' | 'refund'
  >('expense');
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [monthlyYear, setMonthlyYear] = useState<number>(defaultYear);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  const rawYearData = analyticsByYear[String(year)];
  const data: AnalyticsData = rawYearData ?? {
    monthly: [],
    categoryBreakdown: [],
    incomeCategoryBreakdown: [],
    refundCategoryBreakdown: [],
    merchantBreakdown: [],
    refundMerchantBreakdown: [],
    totalIncome: 0,
    totalExpense: 0,
    totalTransfer: 0,
    totalRefund: 0,
    savings: 0,
  };
  const isYearlyLoading = loading || !rawYearData;

  const monthlyKey = `${monthlyYear}-${selectedMonth}`;
  const monthlyData = monthlyBreakdownByPeriod[monthlyKey] ?? null;
  const [selectedCategoryTxs, setSelectedCategoryTxs] = useState<{
    id: string;
    name: string;
    color: string;
    txs: any[];
  } | null>(null);
  const [activeCategorySlice, setActiveCategorySlice] = useState<{
    name: string;
    amount: number;
    color: string;
  } | null>(null);
  const [txSortOption, setTxSortOption] = useState<
    'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'
  >('date-desc');

  const MONTHS_LIST = [
    { value: 1, label: 'January' },
    { value: 2, label: 'February' },
    { value: 3, label: 'March' },
    { value: 4, label: 'April' },
    { value: 5, label: 'May' },
    { value: 6, label: 'June' },
    { value: 7, label: 'July' },
    { value: 8, label: 'August' },
    { value: 9, label: 'September' },
    { value: 10, label: 'October' },
    { value: 11, label: 'November' },
    { value: 12, label: 'December' },
  ];

  useEffect(() => {
    if (monthlyData) return;
    let active = true;
    async function loadMonthlyData() {
      setMonthlyLoading(true);
      try {
        const breakdown = await getMonthlyBreakdown(monthlyYear, selectedMonth);
        if (active) {
          dispatch(setMonthlyBreakdownPeriod({ key: monthlyKey, data: breakdown }));
          setActiveCategorySlice(null);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (active) {
          setMonthlyLoading(false);
        }
      }
    }
    loadMonthlyData();
    return () => {
      active = false;
    };
  }, [dispatch, monthlyData, monthlyKey, monthlyYear, selectedMonth]);

  useEffect(() => {
    if (!selectedCategoryTxs) return;
    window.history.pushState({ dialogOpen: true }, '');
    const handlePopState = () => setSelectedCategoryTxs(null);
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (window.history.state?.dialogOpen) window.history.back();
    };
  }, [selectedCategoryTxs]);

  async function navigateYear(dir: 'prev' | 'next') {
    const y = year + (dir === 'next' ? 1 : -1);
    setYear(y);
    if (analyticsByYear[String(y)]) return;
    setLoading(true);
    try {
      const newData = await getAnalyticsData(y);
      dispatch(setAnalyticsYear({ key: String(y), data: newData }));
    } finally {
      setLoading(false);
    }
  }

  const categoryTransactionType =
    transactionFilter === 'all' ? 'expense' : transactionFilter;
  const yearlyCategoryBreakdown =
    categoryTransactionType === 'income'
      ? data.incomeCategoryBreakdown
      : categoryTransactionType === 'refund'
        ? data.refundCategoryBreakdown
        : categoryTransactionType === 'expense'
          ? data.categoryBreakdown
          : [];
  const yearlyMerchantBreakdown =
    categoryTransactionType === 'income'
      ? []
      : categoryTransactionType === 'refund'
        ? data.refundMerchantBreakdown
        : categoryTransactionType === 'expense'
          ? data.merchantBreakdown
          : [];
  const monthlyCategoryBreakdown = monthlyData
    ? categoryTransactionType === 'income'
      ? monthlyData.incomeCategoryBreakdown
      : categoryTransactionType === 'refund'
        ? monthlyData.refundCategoryBreakdown
        : categoryTransactionType === 'expense'
          ? monthlyData.categoryBreakdown
          : []
    : [];
  const monthlyMerchantBreakdown = monthlyData
    ? categoryTransactionType === 'refund'
      ? monthlyData.refundMerchantBreakdown
      : categoryTransactionType === 'expense'
        ? monthlyData.merchantBreakdown
        : []
    : [];
  const categoryLabel =
    categoryTransactionType === 'income'
      ? 'Income'
      : categoryTransactionType === 'refund'
        ? 'Refund'
        : categoryTransactionType === 'transfer'
          ? 'Self Transfer'
          : 'Expense';
  const yearlyCategoryTotal =
    categoryTransactionType === 'income'
      ? data.totalIncome
      : categoryTransactionType === 'refund'
        ? data.totalRefund
        : data.totalExpense;
  const monthlyCategoryTotal =
    categoryTransactionType === 'income'
      ? monthlyData?.totalIncome || 0
      : categoryTransactionType === 'refund'
        ? monthlyData?.totalRefund || 0
        : monthlyData?.totalExpense || 0;
  const trendLabel =
    transactionFilter === 'income'
      ? 'Income'
      : transactionFilter === 'refund'
        ? 'Refund'
        : transactionFilter === 'transfer'
          ? 'Self Transfer'
          : 'Savings';

  const pieData = yearlyCategoryBreakdown.map((c) => ({
    name: c.name,
    value: c.amount,
    color: c.color,
  }));

  const currentTotals =
    activeView === 'yearly'
      ? {
          income: data.totalIncome,
          expense: data.totalExpense,
          refund: data.totalRefund,
          transfer: data.totalTransfer,
          savings: data.savings,
          isLoading: isYearlyLoading,
        }
      : {
          income: monthlyData?.totalIncome ?? 0,
          expense: monthlyData?.totalExpense ?? 0,
          refund: monthlyData?.totalRefund ?? 0,
          transfer: monthlyData?.totalTransfer ?? 0,
          savings: monthlyData?.savings ?? 0,
          isLoading: monthlyLoading || !monthlyData,
        };

  const ratioTotal = currentTotals.income + currentTotals.expense;
  const incomePct = ratioTotal > 0 ? (currentTotals.income / ratioTotal) * 100 : 50;
  const expensePct = ratioTotal > 0 ? (currentTotals.expense / ratioTotal) * 100 : 50;
  const activeSavingsRate =
    currentTotals.income > 0
      ? Math.round((currentTotals.savings / currentTotals.income) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Period Switchers */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181a20]">
            Insights
          </h1>
          <p className="text-[#6b7280] text-xs mt-0.5">
            Cashflow ratios and spending breakdown
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeView === 'yearly' ? (
            <div className="inline-flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-full p-1">
              <button
                onClick={() => navigateYear('prev')}
                aria-label="Previous year"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] cursor-pointer"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-[#181a20] font-medium text-xs px-2.5 tabular-nums">
                {year}
              </span>
              <button
                onClick={() => navigateYear('next')}
                aria-label="Next year"
                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] cursor-pointer"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center gap-1 bg-white border border-[#e5e7eb] rounded-full p-1">
                <button
                  onClick={() => setMonthlyYear((prev) => prev - 1)}
                  aria-label="Previous year"
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] cursor-pointer"
                >
                  <ChevronLeft size={15} />
                </button>
                <span className="text-[#181a20] font-medium text-xs px-2 tabular-nums">
                  {monthlyYear}
                </span>
                <button
                  onClick={() => setMonthlyYear((prev) => prev + 1)}
                  aria-label="Next year"
                  className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#5e6472] hover:text-[#181a20] hover:bg-[#f3f4f6] cursor-pointer"
                >
                  <ChevronRight size={15} />
                </button>
              </div>

              <FancySelect
                pill
                ariaLabel="Select month"
                value={String(selectedMonth)}
                onValueChange={(val) => setSelectedMonth(parseInt(val, 10))}
                options={MONTHS_LIST.map((m) => ({
                  value: String(m.value),
                  label: m.label,
                }))}
              />
            </div>
          )}
        </div>
      </div>

      {/* Underline Tabs + Compact Type Select */}
      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-[#e5e7eb]">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveView('monthly')}
            className={cn(
              'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
              activeView === 'monthly'
                ? 'border-[#00b386] text-[#181a20]'
                : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setActiveView('yearly')}
            className={cn(
              'pb-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer -mb-px',
              activeView === 'yearly'
                ? 'border-[#00b386] text-[#181a20]'
                : 'border-transparent text-[#6b7280] hover:text-[#181a20]',
            )}
          >
            Yearly
          </button>
        </div>

        <div className="pb-2">
          <FancySelect
            pill
            ariaLabel="Filter transaction type"
            value={transactionFilter}
            onValueChange={(val) => setTransactionFilter(val as any)}
            options={[
              { value: 'expense', label: 'Expenses' },
              { value: 'income', label: 'Income' },
              { value: 'refund', label: 'Refunds' },
              { value: 'transfer', label: 'Self Transfers' },
              { value: 'all', label: 'All Types' },
            ]}
          />
        </div>
      </div>

      {/* ── Unified Cashflow Ratio Hero Card ────────────────────────────────── */}
      <section className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-start justify-between flex-wrap gap-6">
          <div>
            <p className="text-xs font-medium text-[#6b7280]">
              {transactionFilter === 'transfer'
                ? 'Self Transfers'
                : transactionFilter === 'refund'
                  ? 'Total Refunds'
                  : transactionFilter === 'income'
                    ? 'Total Income'
                    : 'Net Savings'}
            </p>
            {currentTotals.isLoading ? (
              <Skeleton className="h-9 w-40 mt-1" />
            ) : (
              <div className="flex items-baseline gap-3 mt-1 flex-wrap">
                <p
                  className={cn(
                    'text-3xl font-semibold tracking-tight tabular-nums',
                    transactionFilter === 'expense' || transactionFilter === 'all'
                      ? currentTotals.savings >= 0
                        ? 'text-[#181a20]'
                        : 'text-[#df473c]'
                      : 'text-[#181a20]',
                  )}
                >
                  {formatCurrency(
                    transactionFilter === 'transfer'
                      ? currentTotals.transfer
                      : transactionFilter === 'refund'
                        ? currentTotals.refund
                        : transactionFilter === 'income'
                          ? currentTotals.income
                          : currentTotals.savings,
                  )}
                </p>
                {(transactionFilter === 'expense' || transactionFilter === 'all') && (
                  <span
                    className={cn(
                      'px-2.5 py-0.5 rounded-full text-xs font-medium tabular-nums',
                      activeSavingsRate >= 0
                        ? 'bg-[#00b386]/10 text-[#008f6b]'
                        : 'bg-[#df473c]/10 text-[#df473c]',
                    )}
                  >
                    {activeSavingsRate}% saved
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-6 sm:gap-8">
            <div>
              <p className="text-xs text-[#6b7280]">Income</p>
              {currentTotals.isLoading ? (
                <Skeleton className="h-6 w-20 mt-1" />
              ) : (
                <p className="text-base font-semibold text-[#009e76] tabular-nums whitespace-nowrap mt-0.5">
                  {`+${formatCurrency(currentTotals.income)}`}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-[#6b7280]">Expenses</p>
              {currentTotals.isLoading ? (
                <Skeleton className="h-6 w-20 mt-1" />
              ) : (
                <p className="text-base font-semibold text-[#df473c] tabular-nums whitespace-nowrap mt-0.5">
                  {`-${formatCurrency(currentTotals.expense)}`}
                </p>
              )}
            </div>
            {transactionFilter === 'all' && (
              <>
                <div>
                  <p className="text-xs text-[#6b7280]">Refunds</p>
                  <p className="text-base font-semibold text-[#d97706] tabular-nums mt-0.5">
                    {formatCurrency(currentTotals.refund)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#6b7280]">Transfers</p>
                  <p className="text-base font-semibold text-[#5367ff] tabular-nums mt-0.5">
                    {formatCurrency(currentTotals.transfer)}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>

        {(transactionFilter === 'expense' || transactionFilter === 'all') &&
          !currentTotals.isLoading && (
            <div className="mt-5 pt-4 border-t border-[#f0f2f5]">
              <div className="h-2 w-full rounded-full overflow-hidden flex bg-[#f3f4f6]">
                <div
                  className="h-full bg-[#00b386] transition-all duration-500"
                  style={{ width: `${incomePct}%` }}
                />
                <div
                  className="h-full bg-[#df473c] transition-all duration-500"
                  style={{ width: `${expensePct}%` }}
                />
              </div>
              <div className="flex justify-between text-[11px] text-[#8b92a0] mt-1.5 tabular-nums">
                <span>Inflow {Math.round(incomePct)}%</span>
                <span>Outflow {Math.round(expensePct)}%</span>
              </div>
            </div>
          )}
      </section>

      {/* ── Yearly Overview Grid ───────────────────────────────────────────── */}
      {activeView === 'yearly' && (
        <div className="space-y-6">
          {transactionFilter !== 'all' && (
            <div className="rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
                <h3 className="text-[#181a20] text-sm font-semibold">
                  {yearlyChartMode === 'bars'
                    ? transactionFilter === 'expense'
                      ? `Income vs Expense — ${year}`
                      : `${categoryLabel} Activity — ${year}`
                    : `Monthly ${trendLabel} Trend — ${year}`}
                </h3>

                <div className="inline-flex p-0.5 rounded-full bg-[#f3f4f6] border border-[#e5e7eb]">
                  <button
                    type="button"
                    onClick={() => setYearlyChartMode('bars')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors',
                      yearlyChartMode === 'bars'
                        ? 'bg-white text-[#181a20] shadow-xs'
                        : 'text-[#6b7280] hover:text-[#181a20]',
                    )}
                  >
                    Bars
                  </button>
                  <button
                    type="button"
                    onClick={() => setYearlyChartMode('curve')}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-colors',
                      yearlyChartMode === 'curve'
                        ? 'bg-white text-[#009e76] shadow-xs'
                        : 'text-[#6b7280] hover:text-[#181a20]',
                    )}
                  >
                    Curve
                  </button>
                </div>
              </div>

              {isYearlyLoading ? (
                <Skeleton className="h-72 w-full" />
              ) : yearlyChartMode === 'bars' ? (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={data.monthly} barGap={4}>
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="3 3"
                      stroke="#eef0f4"
                    />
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
                      tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                    />
                    <Tooltip
                      content={<CUSTOM_TOOLTIP />}
                      cursor={{ fill: 'rgba(0,0,0,0.03)' }}
                    />
                    {(transactionFilter === 'expense' ||
                      transactionFilter === 'income') && (
                      <Bar
                        dataKey="income"
                        name="Income"
                        fill="#00b386"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={20}
                      />
                    )}
                    {transactionFilter === 'expense' && (
                      <Bar
                        dataKey="expense"
                        name="Expense"
                        fill="#df473c"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={20}
                      />
                    )}
                    {transactionFilter === 'refund' && (
                      <Bar
                        dataKey="refund"
                        name="Refund"
                        fill="#d97706"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={20}
                      />
                    )}
                    {transactionFilter === 'transfer' && (
                      <Bar
                        dataKey="transfer"
                        name="Self Transfer"
                        fill="#5367ff"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={20}
                      />
                    )}
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart
                    data={data.monthly.map((m) => ({
                      ...m,
                      trendValue:
                        transactionFilter === 'refund'
                          ? m.refund
                          : transactionFilter === 'transfer'
                            ? m.transfer
                            : transactionFilter === 'income'
                              ? m.income
                              : m.income + m.refund - m.expense,
                    }))}
                  >
                    <defs>
                      <linearGradient id="trendGradLight" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#00b386" stopOpacity={0.18} />
                        <stop offset="100%" stopColor="#00b386" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      strokeDasharray="3 3"
                      stroke="#eef0f4"
                    />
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
                      tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`}
                    />
                    <Tooltip content={<CUSTOM_TOOLTIP />} />
                    <Area
                      type="monotone"
                      dataKey="trendValue"
                      name={trendLabel}
                      stroke="#00b386"
                      strokeWidth={2}
                      fill="url(#trendGradLight)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          )}

          {transactionFilter !== 'transfer' && transactionFilter !== 'all' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-7 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <h3 className="text-[#181a20] text-sm font-semibold mb-4">
                  {categoryLabel} Allocation — {year}
                </h3>
                {isYearlyLoading ? (
                  <Skeleton className="h-60 w-full" />
                ) : pieData.length === 0 ? (
                  <div className="h-56 flex items-center justify-center text-[#8b92a0] text-xs">
                    No {categoryLabel.toLowerCase()} data for {year}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                    <div className="md:col-span-5">
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie
                            data={pieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={56}
                            outerRadius={80}
                            paddingAngle={2}
                            strokeWidth={0}
                            dataKey="value"
                          >
                            {pieData.map((entry, i) => (
                              <Cell key={i} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value: any) => formatCurrency(value)}
                            contentStyle={{
                              background: '#ffffff',
                              border: '1px solid #e5e7eb',
                              borderRadius: '10px',
                              fontSize: '12px',
                            }}
                            labelStyle={{ color: '#6b7280' }}
                            itemStyle={{ color: '#181a20' }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="md:col-span-7 space-y-3 max-h-60 overflow-y-auto overflow-x-hidden pr-1">
                      {yearlyCategoryBreakdown.map((cat) => {
                        const pct =
                          yearlyCategoryTotal > 0
                            ? (cat.amount / yearlyCategoryTotal) * 100
                            : 0;
                        return (
                          <div key={cat.name}>
                            <div className="flex items-center justify-between mb-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ background: cat.color }}
                                />
                                <span className="text-[#374151] text-xs truncate">
                                  {cat.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[#8b92a0] text-[11px] tabular-nums">
                                  {pct.toFixed(0)}%
                                </span>
                                <span className="text-[#181a20] text-xs font-semibold tabular-nums">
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
                  </div>
                )}
              </div>

              {categoryTransactionType !== 'income' && (
                <div className="xl:col-span-5 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                  <h3 className="text-[#181a20] text-sm font-semibold mb-4">
                    Top {categoryLabel} Payees
                  </h3>
                  {isYearlyLoading ? (
                    <Skeleton className="h-60 w-full" />
                  ) : yearlyMerchantBreakdown.length === 0 ? (
                    <div className="h-56 flex items-center justify-center text-[#8b92a0] text-xs">
                      No merchant data
                    </div>
                  ) : (
                    <div className="space-y-3.5 max-h-60 overflow-y-auto pr-1">
                      {yearlyMerchantBreakdown.map((merchant, idx) => {
                        const pct =
                          yearlyCategoryTotal > 0
                            ? (merchant.amount / yearlyCategoryTotal) * 100
                            : 0;
                        return (
                          <div key={merchant.name} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-5 h-5 rounded-full bg-[#f3f4f6] text-[10px] font-semibold text-[#6b7280] flex items-center justify-center tabular-nums shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="text-[#181a20] font-medium truncate">
                                  {merchant.name}
                                </span>
                              </div>
                              <span className="text-[#181a20] font-semibold tabular-nums shrink-0">
                                {formatCurrency(merchant.amount)}
                              </span>
                            </div>
                            <div className="h-1 bg-[#f3f4f6] rounded-full overflow-hidden ml-7">
                              <div
                                className="h-full bg-[#00b386] rounded-full"
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Monthly Breakdown Grid ─────────────────────────────────────────── */}
      {activeView === 'monthly' &&
        transactionFilter !== 'transfer' &&
        transactionFilter !== 'all' &&
        (monthlyLoading || !monthlyData ? (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <Skeleton className="h-80 xl:col-span-7 rounded-2xl" />
            <Skeleton className="h-80 xl:col-span-5 rounded-2xl" />
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-7 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-[#181a20] text-sm font-semibold">
                    {categoryLabel} Allocation
                  </h3>
                  <p className="text-[11px] text-[#8b92a0] mt-0.5">
                    Click any category to view entries
                  </p>
                </div>
              </div>

              {monthlyCategoryBreakdown.length === 0 ? (
                <div className="py-16 text-center text-[#8b92a0] text-xs">
                  No {categoryLabel.toLowerCase()} categories this month
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                  <div className="md:col-span-5 relative">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart onClick={() => setActiveCategorySlice(null)}>
                        <Pie
                          data={monthlyCategoryBreakdown.map((c: any) => ({
                            name: c.name,
                            value: c.amount,
                            color: c.color,
                          }))}
                          cx="50%"
                          cy="50%"
                          innerRadius={62}
                          outerRadius={86}
                          paddingAngle={2}
                          strokeWidth={0}
                          dataKey="value"
                          onClick={(eventData, _index, e) => {
                            if (e && e.stopPropagation) e.stopPropagation();
                            if (eventData && eventData.payload) {
                              const payload = eventData.payload;
                              if (activeCategorySlice?.name === payload.name) {
                                setActiveCategorySlice(null);
                              } else {
                                setActiveCategorySlice({
                                  name: payload.name,
                                  amount: payload.value,
                                  color: payload.color || '#181a20',
                                });
                              }
                            }
                          }}
                          onMouseEnter={(eventData) => {
                            if (eventData && eventData.payload) {
                              const payload = eventData.payload;
                              setActiveCategorySlice({
                                name: payload.name,
                                amount: payload.value,
                                color: payload.color || '#181a20',
                              });
                            }
                          }}
                          onMouseLeave={() => setActiveCategorySlice(null)}
                        >
                          {monthlyCategoryBreakdown.map((c: any, i: number) => {
                            const isSelected = activeCategorySlice?.name === c.name;
                            const hasSelection = activeCategorySlice !== null;
                            return (
                              <Cell
                                key={i}
                                fill={c.color}
                                opacity={hasSelection && !isSelected ? 0.25 : 1}
                                style={{ cursor: 'pointer' }}
                              />
                            );
                          })}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>

                    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center justify-center text-center w-28 h-28 rounded-full select-none">
                      {activeCategorySlice ? (
                        <div className="px-2">
                          <span
                            className="text-[10px] uppercase font-semibold tracking-wider block truncate max-w-24"
                            style={{ color: activeCategorySlice.color }}
                          >
                            {activeCategorySlice.name}
                          </span>
                          <span className="text-sm font-semibold text-[#181a20] tabular-nums mt-1 block">
                            {formatCurrency(activeCategorySlice.amount)}
                          </span>
                        </div>
                      ) : (
                        <div className="px-2">
                          <span className="text-[10px] text-[#8b92a0] uppercase font-medium tracking-wider block">
                            Total {categoryLabel}
                          </span>
                          <span className="text-sm font-semibold text-[#181a20] tabular-nums mt-1 block">
                            {formatCurrency(monthlyCategoryTotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-7 space-y-2.5 max-h-64 overflow-y-auto overflow-x-hidden pr-1">
                    {monthlyCategoryBreakdown.map((cat: any) => {
                      const pct =
                        monthlyCategoryTotal > 0
                          ? (cat.amount / monthlyCategoryTotal) * 100
                          : 0;
                      return (
                        <div
                          key={cat.name}
                          onClick={() => {
                            const catId = cat._id;
                            const filteredTxs = (
                              monthlyData.transactions || []
                            ).filter((tx: any) => {
                              const tCatId =
                                tx.categoryId?._id?.toString() ||
                                tx.categoryId?.toString();
                              return (
                                tCatId === catId && tx.type === categoryTransactionType
                              );
                            });
                            setSelectedCategoryTxs({
                              id: catId,
                              name: cat.name,
                              color: cat.color,
                              txs: filteredTxs,
                            });
                          }}
                          className="group cursor-pointer hover:bg-[#f7f8fa] p-2 rounded-xl transition-colors"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ background: cat.color }}
                              />
                              <span className="text-[#374151] text-xs font-medium group-hover:text-[#181a20] truncate">
                                {cat.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[#8b92a0] text-[11px] tabular-nums">
                                {pct.toFixed(0)}%
                              </span>
                              <span className="text-[#181a20] text-xs font-semibold tabular-nums group-hover:text-[#009e76]">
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
                </div>
              )}
            </div>

            {categoryTransactionType !== 'income' && (
              <div className="xl:col-span-5 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <h3 className="text-[#181a20] text-sm font-semibold mb-4">
                  Top {categoryLabel} Payees
                </h3>
                {monthlyMerchantBreakdown.length === 0 ? (
                  <div className="py-16 text-center text-[#8b92a0] text-xs">
                    No {categoryLabel.toLowerCase()} merchants
                  </div>
                ) : (
                  <div className="space-y-3.5 max-h-64 overflow-y-auto pr-1">
                    {monthlyMerchantBreakdown.map((m: any, idx: number) => {
                      const pct =
                        monthlyCategoryTotal > 0
                          ? (m.amount / monthlyCategoryTotal) * 100
                          : 0;
                      return (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-[#f3f4f6] text-[10px] font-semibold text-[#6b7280] flex items-center justify-center tabular-nums shrink-0">
                                {idx + 1}
                              </span>
                              <span className="text-[#181a20] font-medium truncate">
                                {m.name}
                              </span>
                            </div>
                            <span className="text-[#181a20] font-semibold tabular-nums shrink-0">
                              {formatCurrency(m.amount)}
                            </span>
                          </div>
                          <div className="h-1 bg-[#f3f4f6] rounded-full overflow-hidden ml-7">
                            <div
                              className="h-full bg-[#00b386] rounded-full"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

      {/* Slide-Over Category Drilldown Sheet */}
      <Sheet
        open={!!selectedCategoryTxs}
        onOpenChange={() => {
          setSelectedCategoryTxs(null);
          setTxSortOption('date-desc');
        }}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              {selectedCategoryTxs && (
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: selectedCategoryTxs.color }}
                />
              )}
              {selectedCategoryTxs?.name} Entries
            </SheetTitle>
            <SheetDescription>
              {selectedCategoryTxs?.txs.length ?? 0} transactions in this category
            </SheetDescription>
          </SheetHeader>

          {selectedCategoryTxs && (
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#6b7280]">Sort by</span>
                <FancySelect
                  pill
                  ariaLabel="Sort transactions"
                  value={txSortOption}
                  onValueChange={(val) => setTxSortOption(val as any)}
                  options={[
                    { value: 'date-desc', label: 'Date: Latest first' },
                    { value: 'date-asc', label: 'Date: Oldest first' },
                    { value: 'amount-desc', label: 'Amount: High to Low' },
                    { value: 'amount-asc', label: 'Amount: Low to High' },
                  ]}
                />
              </div>

              <div className="rounded-2xl border border-[#e5e7eb] bg-white divide-y divide-[#f0f2f5]">
                {[...selectedCategoryTxs.txs]
                  .sort((a, b) => {
                    if (txSortOption === 'date-desc')
                      return new Date(b.date).getTime() - new Date(a.date).getTime();
                    if (txSortOption === 'date-asc')
                      return new Date(a.date).getTime() - new Date(b.date).getTime();
                    if (txSortOption === 'amount-desc') return b.amount - a.amount;
                    if (txSortOption === 'amount-asc') return a.amount - b.amount;
                    return 0;
                  })
                  .map((tx: any) => (
                    <div
                      key={tx._id}
                      className="flex justify-between items-center px-4 py-3.5 gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-[#181a20] truncate">
                          {tx.merchantName || tx.notes || 'Expense'}
                        </p>
                        <p className="text-[11px] text-[#8b92a0] mt-0.5 tabular-nums">
                          {new Date(tx.date).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#df473c] tabular-nums shrink-0">
                        -{formatCurrency(tx.amount)}
                      </span>
                    </div>
                  ))}
                {selectedCategoryTxs.txs.length === 0 && (
                  <p className="text-center text-[#8b92a0] py-10 text-xs">
                    No transactions found in this category.
                  </p>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
