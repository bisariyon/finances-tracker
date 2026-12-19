"use server";

import { auth } from "@clerk/nextjs/server";
import connectToDatabase from "@/lib/mongoose";
import { getAccounts, getCategories } from "./accounts-categories";
import { getMerchants } from "./merchants";
import {
  getAnalyticsData,
  getDashboardData,
  getMonthlyAccountStatements,
  getMonthlyBreakdown,
  getTransactions,
} from "./transactions";

export type BootstrapRequest = {
  accounts?: boolean;
  categories?: boolean;
  merchants?: boolean;
  transactions?: boolean;
  dashboard?: boolean;
  analytics?: boolean;
  monthlyBreakdown?: boolean;
  statements?: boolean;
  month?: number;
  year?: number;
};

export async function getAppBootstrapData(req: BootstrapRequest = {}) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  await connectToDatabase();

  const now = new Date();
  const month = req.month ?? now.getMonth() + 1;
  const year = req.year ?? now.getFullYear();

  const [
    accounts,
    categories,
    merchants,
    transactionsDefault,
    dashboard,
    analytics,
    monthlyBreakdown,
    statements,
  ] = await Promise.all([
    req.accounts ? getAccounts() : Promise.resolve(undefined),
    req.categories ? getCategories() : Promise.resolve(undefined),
    req.merchants ? getMerchants() : Promise.resolve(undefined),
    req.transactions
      ? getTransactions({ page: 1, limit: 30 })
      : Promise.resolve(undefined),
    req.dashboard ? getDashboardData(month, year) : Promise.resolve(undefined),
    req.analytics ? getAnalyticsData(year) : Promise.resolve(undefined),
    req.monthlyBreakdown
      ? getMonthlyBreakdown(year, month)
      : Promise.resolve(undefined),
    req.statements
      ? getMonthlyAccountStatements()
      : Promise.resolve(undefined),
  ]);

  return {
    month,
    year,
    accounts,
    categories,
    merchants,
    transactionsDefault: transactionsDefault
      ? {
          transactions: transactionsDefault.transactions,
          total: transactionsDefault.total,
        }
      : undefined,
    dashboard,
    analytics,
    monthlyBreakdown,
    statements,
  };
}
