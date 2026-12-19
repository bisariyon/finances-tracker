import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { getAppBootstrapData, BootstrapRequest } from '@/actions/bootstrap';
import { getAppBootstrapData as fetchBootstrapServer } from '@/actions/bootstrap';
import type {
  getAnalyticsData,
  getMonthlyBreakdown,
  getMonthlyAccountStatements,
} from '@/actions/transactions';

export type AccountRecord = {
  _id: string;
  name: string;
  type: string;
  balance: number;
  color: string;
  isDefault?: boolean;
};

export type CategoryRecord = {
  _id: string;
  name: string;
  type: 'income' | 'expense';
  color: string;
  icon: string;
  isSystem?: boolean;
};

export type MerchantRecord = {
  _id: string;
  canonicalName: string;
  aliases: string[];
  categoryId: { _id: string; name?: string; color?: string; icon?: string } | string;
  usageCount?: number;
};

export type TransactionRecord = {
  _id: string;
  amount: number;
  type: string;
  date: string;
  accountId: { _id: string; name: string; type: string; color: string } | null;
  toAccountId?: { _id: string; name: string; type: string; color: string } | null;
  categoryId?: { _id: string; name: string; color: string; icon: string } | null;
  merchantId?: { _id: string; canonicalName: string; aliases: string[] } | null;
  merchantName?: string;
  tags: string[];
  notes?: string;
  _pending?: boolean;
};

export type DashboardData = {
  totalBalance: number;
  totalIncome: number;
  totalExpense: number;
  savings: number;
  accounts: AccountRecord[];
  recentTransactions: TransactionRecord[];
  categoryBreakdown: { name: string; color: string; icon: string; amount: number }[];
  merchantBreakdown: { name: string; amount: number }[];
  monthlyTrend: { month: string; income: number; expense: number }[];
};
export type AnalyticsData = Awaited<ReturnType<typeof getAnalyticsData>>;
export type MonthlyBreakdownData = Awaited<ReturnType<typeof getMonthlyBreakdown>>;
export type StatementsData = Awaited<ReturnType<typeof getMonthlyAccountStatements>>;
export type BootstrapResponse = Awaited<ReturnType<typeof getAppBootstrapData>>;

export type DirtyFlags = {
  accounts: boolean;
  categories: boolean;
  merchants: boolean;
  transactions: boolean;
  dashboard: boolean;
  analytics: boolean;
  monthlyBreakdown: boolean;
  statements: boolean;
};

export type LedgerViewState = {
  page: number;
  search: string;
  filterType: string;
  filterAccount: string;
  filterCategory: string;
  filterDate: string;
  usingFiltered: boolean;
  filteredRows: TransactionRecord[];
  filteredTotal: number;
};

export type FinanceState = {
  accounts: AccountRecord[] | null;
  categories: CategoryRecord[] | null;
  merchants: MerchantRecord[] | null;
  transactionsDefault: { transactions: TransactionRecord[]; total: number } | null;
  ledgerView: LedgerViewState;
  dashboardByPeriod: Record<string, DashboardData>;
  analyticsByYear: Record<string, AnalyticsData>;
  monthlyBreakdownByPeriod: Record<string, MonthlyBreakdownData>;
  statementsByPeriod: Record<string, StatementsData>;
  defaultStatementKey: string | null;
  dirty: DirtyFlags;
  isBootstrapping: boolean;
};

const initialState: FinanceState = {
  accounts: null,
  categories: null,
  merchants: null,
  transactionsDefault: null,
  ledgerView: {
    page: 1,
    search: '',
    filterType: '',
    filterAccount: '',
    filterCategory: '',
    filterDate: '',
    usingFiltered: false,
    filteredRows: [],
    filteredTotal: 0,
  },
  dashboardByPeriod: {},
  analyticsByYear: {},
  monthlyBreakdownByPeriod: {},
  statementsByPeriod: {},
  defaultStatementKey: null,
  dirty: {
    accounts: false,
    categories: false,
    merchants: false,
    transactions: false,
    dashboard: false,
    analytics: false,
    monthlyBreakdown: false,
    statements: false,
  },
  isBootstrapping: false,
};

export const syncDirtyFinanceData = createAsyncThunk<
  BootstrapResponse | null,
  { forceAll?: boolean } | undefined,
  { state: { finance: FinanceState } }
>('finance/syncDirtyFinanceData', async (opts, { getState }) => {
  const s = getState().finance;
  const forceAll = opts?.forceAll ?? false;
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const periodKey = `${year}-${month}`;
  const yearKey = String(year);

  const req: BootstrapRequest = {
    month,
    year,
    accounts: forceAll || s.accounts === null || s.dirty.accounts,
    categories: forceAll || s.categories === null || s.dirty.categories,
    merchants: forceAll || s.merchants === null || s.dirty.merchants,
    transactions: forceAll || s.transactionsDefault === null || s.dirty.transactions,
    dashboard: forceAll || !s.dashboardByPeriod[periodKey] || s.dirty.dashboard,
    analytics: forceAll || !s.analyticsByYear[yearKey] || s.dirty.analytics,
    monthlyBreakdown:
      forceAll || !s.monthlyBreakdownByPeriod[periodKey] || s.dirty.monthlyBreakdown,
    statements: forceAll || !s.defaultStatementKey || s.dirty.statements,
  };

  if (
    !req.accounts &&
    !req.categories &&
    !req.merchants &&
    !req.transactions &&
    !req.dashboard &&
    !req.analytics &&
    !req.monthlyBreakdown &&
    !req.statements
  ) {
    return null;
  }

  return fetchBootstrapServer(req);
});

const financeSlice = createSlice({
  name: 'finance',
  initialState,
  reducers: {
    applyBootstrapData(state, action: PayloadAction<Partial<BootstrapResponse>>) {
      const p = action.payload;
      const now = new Date();
      const month = p.month ?? now.getMonth() + 1;
      const year = p.year ?? now.getFullYear();
      const periodKey = `${year}-${month}`;
      const yearKey = String(year);

      if (p.accounts !== undefined) {
        state.accounts = p.accounts as AccountRecord[];
        state.dirty.accounts = false;
      }
      if (p.categories !== undefined) {
        state.categories = p.categories as CategoryRecord[];
        state.dirty.categories = false;
      }
      if (p.merchants !== undefined) {
        state.merchants = p.merchants as MerchantRecord[];
        state.dirty.merchants = false;
      }
      if (p.transactionsDefault !== undefined) {
        const existingPending = (state.transactionsDefault?.transactions ?? []).filter(
          (t) => t._pending && t._id.startsWith('temp-'),
        );
        const serverRows = p.transactionsDefault.transactions as TransactionRecord[];
        const merged = [...existingPending, ...serverRows].sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
        );
        state.transactionsDefault = {
          transactions: merged,
          total: p.transactionsDefault.total + existingPending.length,
        };
        state.dirty.transactions = false;
      }
      if (p.dashboard !== undefined) {
        state.dashboardByPeriod = {
          [periodKey]: p.dashboard as unknown as DashboardData,
        };
        state.dirty.dashboard = false;
      }
      if (p.analytics !== undefined) {
        state.analyticsByYear = {
          [yearKey]: p.analytics,
        };
        state.dirty.analytics = false;
      }
      if (p.monthlyBreakdown !== undefined) {
        state.monthlyBreakdownByPeriod = {
          [periodKey]: p.monthlyBreakdown,
        };
        state.dirty.monthlyBreakdown = false;
      }
      if (p.statements !== undefined) {
        const stKey = `${p.statements.year}-${p.statements.month}`;
        state.statementsByPeriod = {
          [stKey]: p.statements,
        };
        state.defaultStatementKey = stKey;
        state.dirty.statements = false;
      }
    },

    setTransactionsDefault(
      state,
      action: PayloadAction<{ transactions: TransactionRecord[]; total: number }>,
    ) {
      state.transactionsDefault = action.payload;
      state.dirty.transactions = false;
    },

    setLedgerView(state, action: PayloadAction<Partial<LedgerViewState>>) {
      state.ledgerView = { ...state.ledgerView, ...action.payload };
    },

    setDashboardPeriod(
      state,
      action: PayloadAction<{ key: string; data: DashboardData }>,
    ) {
      state.dashboardByPeriod[action.payload.key] = action.payload.data;
    },

    setAnalyticsYear(
      state,
      action: PayloadAction<{ key: string; data: AnalyticsData }>,
    ) {
      state.analyticsByYear[action.payload.key] = action.payload.data;
    },

    setMonthlyBreakdownPeriod(
      state,
      action: PayloadAction<{ key: string; data: MonthlyBreakdownData }>,
    ) {
      state.monthlyBreakdownByPeriod[action.payload.key] = action.payload.data;
    },

    setStatementsPeriod(
      state,
      action: PayloadAction<{ key: string; data: StatementsData }>,
    ) {
      state.statementsByPeriod[action.payload.key] = action.payload.data;
      if (!state.defaultStatementKey) {
        state.defaultStatementKey = action.payload.key;
      }
    },

    upsertAccount(state, action: PayloadAction<{ account: AccountRecord; isEdit?: boolean }>) {
      const { account, isEdit } = action.payload;
      if (!state.accounts) {
        state.accounts = [account];
      } else {
        const idx = state.accounts.findIndex((a) => a._id === account._id);
        if (idx >= 0) state.accounts[idx] = { ...state.accounts[idx], ...account };
        else state.accounts.push(account);
      }
      state.dirty.dashboard = true;
      state.dirty.statements = true;
      if (isEdit) {
        state.dirty.transactions = true;
        state.dirty.analytics = true;
        state.dirty.monthlyBreakdown = true;
      }
    },

    removeAccount(state, action: PayloadAction<string>) {
      if (state.accounts) {
        state.accounts = state.accounts.filter((a) => a._id !== action.payload);
      }
      state.dirty.transactions = true;
      state.dirty.dashboard = true;
      state.dirty.analytics = true;
      state.dirty.monthlyBreakdown = true;
      state.dirty.statements = true;
    },

    setPrimaryAccount(state, action: PayloadAction<string>) {
      if (state.accounts) {
        state.accounts = state.accounts.map((a) => ({
          ...a,
          isDefault: a._id === action.payload,
        }));
      }
      state.dirty.statements = true;
    },

    upsertCategory(state, action: PayloadAction<{ category: CategoryRecord; isEdit?: boolean }>) {
      const { category, isEdit } = action.payload;
      if (!state.categories) {
        state.categories = [category];
      } else {
        const idx = state.categories.findIndex((c) => c._id === category._id);
        if (idx >= 0) state.categories[idx] = { ...state.categories[idx], ...category };
        else {
          state.categories.push(category);
          state.categories.sort((a, b) => a.name.localeCompare(b.name));
        }
      }
      if (isEdit) {
        state.dirty.merchants = true;
        state.dirty.transactions = true;
        state.dirty.dashboard = true;
        state.dirty.analytics = true;
        state.dirty.monthlyBreakdown = true;
      }
    },

    removeCategory(state, action: PayloadAction<string>) {
      if (state.categories) {
        state.categories = state.categories.filter((c) => c._id !== action.payload);
      }
      state.dirty.merchants = true;
      state.dirty.transactions = true;
      state.dirty.dashboard = true;
      state.dirty.analytics = true;
      state.dirty.monthlyBreakdown = true;
    },

    upsertMerchant(state, action: PayloadAction<{ merchant: MerchantRecord; isEdit?: boolean }>) {
      const { merchant, isEdit } = action.payload;
      // Preserve populated category object in local store when categories already exist
      const resolvedCatObj =
        typeof merchant.categoryId === 'string' && state.categories
          ? state.categories.find((c) => c._id === merchant.categoryId)
          : undefined;
      const enriched: MerchantRecord = resolvedCatObj
        ? {
            ...merchant,
            categoryId: {
              _id: resolvedCatObj._id,
              name: resolvedCatObj.name,
              color: resolvedCatObj.color,
              icon: resolvedCatObj.icon,
            },
          }
        : merchant;

      if (!state.merchants) {
        state.merchants = [enriched];
      } else {
        const idx = state.merchants.findIndex((m) => m._id === enriched._id);
        if (idx >= 0) state.merchants[idx] = { ...state.merchants[idx], ...enriched };
        else state.merchants.unshift(enriched);
      }
      if (isEdit) {
        state.dirty.transactions = true;
      }
    },

    removeMerchant(state, action: PayloadAction<string>) {
      if (state.merchants) {
        state.merchants = state.merchants.filter((m) => m._id !== action.payload);
      }
      state.dirty.transactions = true;
    },

    markTransactionsMutated(
      state,
      action: PayloadAction<{ merchantTouched?: boolean } | undefined>,
    ) {
      state.dirty.transactions = true;
      state.dirty.accounts = true;
      state.dirty.dashboard = true;
      state.dirty.analytics = true;
      state.dirty.monthlyBreakdown = true;
      state.dirty.statements = true;
      if (action.payload?.merchantTouched) {
        state.dirty.merchants = true;
      }
    },

    markAllDirty(state) {
      state.dirty = {
        accounts: true,
        categories: true,
        merchants: true,
        transactions: true,
        dashboard: true,
        analytics: true,
        monthlyBreakdown: true,
        statements: true,
      };
    },

    addOptimisticTransaction(state, action: PayloadAction<TransactionRecord>) {
      const current = state.transactionsDefault?.transactions ?? [];
      const next = [action.payload, ...current].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      );
      state.transactionsDefault = {
        transactions: next,
        total: (state.transactionsDefault?.total ?? 0) + 1,
      };
      if (state.ledgerView.usingFiltered) {
        state.ledgerView.filteredRows = [action.payload, ...state.ledgerView.filteredRows].sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
        );
        state.ledgerView.filteredTotal += 1;
      }
    },

    resolveOptimisticTransaction(
      state,
      action: PayloadAction<{ tempId: string; savedId: string }>,
    ) {
      if (state.transactionsDefault) {
        state.transactionsDefault.transactions = state.transactionsDefault.transactions.map(
          (tx) =>
            tx._id === action.payload.tempId
              ? { ...tx, _id: action.payload.savedId, _pending: false }
              : tx,
        );
      }
      if (state.ledgerView.usingFiltered) {
        state.ledgerView.filteredRows = state.ledgerView.filteredRows.map((tx) =>
          tx._id === action.payload.tempId
            ? { ...tx, _id: action.payload.savedId, _pending: false }
            : tx,
        );
      }
    },

    rollbackOptimisticTransaction(state, action: PayloadAction<string>) {
      if (state.transactionsDefault) {
        state.transactionsDefault.transactions = state.transactionsDefault.transactions.filter(
          (tx) => tx._id !== action.payload,
        );
        state.transactionsDefault.total = Math.max(0, state.transactionsDefault.total - 1);
      }
      if (state.ledgerView.usingFiltered) {
        state.ledgerView.filteredRows = state.ledgerView.filteredRows.filter(
          (tx) => tx._id !== action.payload,
        );
        state.ledgerView.filteredTotal = Math.max(0, state.ledgerView.filteredTotal - 1);
      }
    },

    updateOptimisticTransaction(state, action: PayloadAction<TransactionRecord>) {
      const applyUpdate = (list: TransactionRecord[]) => {
        const idx = list.findIndex((t) => t._id === action.payload._id);
        if (idx >= 0) {
          list[idx] = action.payload;
          list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          return false;
        }
        list.unshift(action.payload);
        list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        return true;
      };

      if (state.transactionsDefault) {
        const added = applyUpdate(state.transactionsDefault.transactions);
        if (added) state.transactionsDefault.total += 1;
      }
      if (state.ledgerView.usingFiltered) {
        const added = applyUpdate(state.ledgerView.filteredRows);
        if (added) state.ledgerView.filteredTotal += 1;
      }
    },

    removeOptimisticTransaction(state, action: PayloadAction<string>) {
      if (state.transactionsDefault) {
        state.transactionsDefault.transactions = state.transactionsDefault.transactions.filter(
          (tx) => tx._id !== action.payload,
        );
        state.transactionsDefault.total = Math.max(0, state.transactionsDefault.total - 1);
      }
      if (state.ledgerView.usingFiltered) {
        state.ledgerView.filteredRows = state.ledgerView.filteredRows.filter(
          (tx) => tx._id !== action.payload,
        );
        state.ledgerView.filteredTotal = Math.max(0, state.ledgerView.filteredTotal - 1);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(syncDirtyFinanceData.pending, (state) => {
        state.isBootstrapping = true;
      })
      .addCase(syncDirtyFinanceData.fulfilled, (state, action) => {
        state.isBootstrapping = false;
        if (action.payload) {
          financeSlice.caseReducers.applyBootstrapData(state, {
            type: 'finance/applyBootstrapData',
            payload: action.payload,
          });
        }
      })
      .addCase(syncDirtyFinanceData.rejected, (state) => {
        state.isBootstrapping = false;
      });
  },
});

export const {
  applyBootstrapData,
  setTransactionsDefault,
  setLedgerView,
  setDashboardPeriod,
  setAnalyticsYear,
  setMonthlyBreakdownPeriod,
  setStatementsPeriod,
  upsertAccount,
  removeAccount,
  setPrimaryAccount,
  upsertCategory,
  removeCategory,
  upsertMerchant,
  removeMerchant,
  markTransactionsMutated,
  markAllDirty,
  addOptimisticTransaction,
  resolveOptimisticTransaction,
  rollbackOptimisticTransaction,
  updateOptimisticTransaction,
  removeOptimisticTransaction,
} = financeSlice.actions;

export default financeSlice.reducer;
