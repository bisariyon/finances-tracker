"use server";

import { auth } from "@clerk/nextjs/server";
import connectToDatabase from "@/lib/mongoose";
import { Transaction } from "@/models/Transaction";
import { Account } from "@/models/Account";
import { Merchant } from "@/models/Merchant";
import "@/models/Category";
import { incrementMerchantUsage } from "./merchants";
import { serializeDocument, startOfMonth, endOfMonth } from "@/lib/utils";
import { unstable_cache } from "next/cache";
import {
  ALL_APP_PATHS,
  CACHE_REVALIDATE_SECONDS,
  invalidateTagsAndPaths,
  userCacheTags,
} from "@/lib/cache";
import mongoose from "mongoose";

export async function getTransactions(filters?: {
  month?: number;
  year?: number;
  date?: string;
  startDate?: string;
  endDate?: string;
  accountId?: string;
  categoryId?: string;
  type?: string;
  search?: string;
  tags?: string[];
  page?: number;
  limit?: number;
}) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  const page = filters?.page ?? 1;
  const limit = filters?.limit ?? 20;
  const normalizedFilters = {
    month: filters?.month ?? null,
    year: filters?.year ?? null,
    date: filters?.date || "",
    startDate: filters?.startDate || "",
    endDate: filters?.endDate || "",
    accountId: filters?.accountId || "",
    categoryId: filters?.categoryId || "",
    type: filters?.type || "",
    search: filters?.search || "",
    tags: filters?.tags?.length ? [...filters.tags].sort() : [],
    page,
    limit,
  };
  const tags = userCacheTags(userId);

  return unstable_cache(
    async () => {
      await connectToDatabase();

      const query: any = { userId };

      if (normalizedFilters.startDate && normalizedFilters.endDate) {
        query.date = {
          $gte: new Date(normalizedFilters.startDate),
          $lte: new Date(normalizedFilters.endDate),
        };
      } else if (normalizedFilters.date) {
        const [y, m, d] = normalizedFilters.date.split("-").map(Number);
        if (y && m && d) {
          query.date = {
            $gte: new Date(y, m - 1, d, 0, 0, 0, 0),
            $lte: new Date(y, m - 1, d, 23, 59, 59, 999),
          };
        }
      } else if (normalizedFilters.month && normalizedFilters.year) {
        query.date = {
          $gte: startOfMonth(normalizedFilters.year, normalizedFilters.month),
          $lte: endOfMonth(normalizedFilters.year, normalizedFilters.month),
        };
      } else if (normalizedFilters.year) {
        query.date = {
          $gte: new Date(normalizedFilters.year, 0, 1),
          $lte: new Date(normalizedFilters.year, 11, 31, 23, 59, 59, 999),
        };
      }

      if (normalizedFilters.accountId)
        query.accountId = new mongoose.Types.ObjectId(normalizedFilters.accountId);
      if (normalizedFilters.categoryId)
        query.categoryId = new mongoose.Types.ObjectId(normalizedFilters.categoryId);
      if (normalizedFilters.type) query.type = normalizedFilters.type;
      if (normalizedFilters.tags.length) query.tags = { $in: normalizedFilters.tags };
      if (normalizedFilters.search) {
        const regex = new RegExp(normalizedFilters.search, "i");
        query.$or = [{ merchantName: regex }, { notes: regex }, { tags: regex }];
      }

      const [transactions, total] = await Promise.all([
        Transaction.find(query)
          .sort({ date: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate("accountId", "name type color")
          .populate("toAccountId", "name type color")
          .populate("categoryId", "name color icon")
          .populate("merchantId", "canonicalName aliases")
          .lean(),
        Transaction.countDocuments(query),
      ]);

      return { transactions: serializeDocument(transactions), total, page, limit };
    },
    ["transactions", userId, JSON.stringify(normalizedFilters)],
    { tags: [tags.transactions], revalidate: CACHE_REVALIDATE_SECONDS },
  )();
}

export async function createTransaction(data: {
  amount: number;
  type: string;
  date: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  merchantId?: string;
  merchantName?: string;
  tags: string[];
  notes?: string;
  receiptUrl?: string;
}) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  await connectToDatabase();

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const txData = {
      ...data,
      userId,
      date: new Date(data.date),
      accountId: new mongoose.Types.ObjectId(data.accountId),
      toAccountId: data.toAccountId
        ? new mongoose.Types.ObjectId(data.toAccountId)
        : undefined,
      categoryId: data.categoryId
        ? new mongoose.Types.ObjectId(data.categoryId)
        : undefined,
      merchantId: data.merchantId
        ? new mongoose.Types.ObjectId(data.merchantId)
        : undefined,
      merchantName: data.merchantName?.trim() || undefined,
    };

    const [transaction] = await Transaction.create([txData], { session });

    // Update account balances
    if (
      data.type === "expense" ||
      data.type === "investment" ||
      data.type === "loan"
    ) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: -data.amount } },
        { session },
      );
    } else if (
      data.type === "income" ||
      data.type === "refund" ||
      data.type === "repayment"
    ) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: data.amount } },
        { session },
      );
    } else if (data.type === "transfer" && data.toAccountId) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: -data.amount } },
        { session },
      );
      await Account.findByIdAndUpdate(
        data.toAccountId,
        { $inc: { balance: data.amount } },
        { session },
      );
    }

    await session.commitTransaction();

    // Increment merchant usage outside the transaction
    if (data.merchantId) {
      await incrementMerchantUsage(data.merchantId).catch(() => {});
    }

    const tags = userCacheTags(userId);
    invalidateTagsAndPaths([tags.transactions, tags.accounts], ALL_APP_PATHS);

    return serializeDocument(transaction.toObject());
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
}

export type BatchTransactionInput = {
  amount: number;
  type: string;
  date: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  merchantId?: string;
  merchantName?: string;
  tags?: string[];
  notes?: string;
};

export async function createTransactionsBatch(items: BatchTransactionInput[]) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("No transactions to save");
  }
  if (items.length > 200) {
    throw new Error("Maximum 200 transactions per batch");
  }

  await connectToDatabase();
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const accountDeltas = new Map<string, number>();
    const merchantCounts = new Map<string, number>();

    const addDelta = (accId: string, delta: number) => {
      accountDeltas.set(accId, (accountDeltas.get(accId) ?? 0) + delta);
    };

    const docs = items.map((item) => {
      if (!item.amount || item.amount <= 0) {
        throw new Error("All transactions must have a positive amount");
      }
      if (!item.accountId || !item.date) {
        throw new Error("Account and date are required for all transactions");
      }

      if (
        item.type === "expense" ||
        item.type === "investment" ||
        item.type === "loan"
      ) {
        addDelta(item.accountId, -item.amount);
      } else if (
        item.type === "income" ||
        item.type === "refund" ||
        item.type === "repayment"
      ) {
        addDelta(item.accountId, item.amount);
      } else if (item.type === "transfer" && item.toAccountId) {
        addDelta(item.accountId, -item.amount);
        addDelta(item.toAccountId, item.amount);
      }

      if (item.merchantId) {
        merchantCounts.set(
          item.merchantId,
          (merchantCounts.get(item.merchantId) ?? 0) + 1,
        );
      }

      return {
        userId,
        amount: item.amount,
        type: item.type,
        date: new Date(item.date),
        accountId: new mongoose.Types.ObjectId(item.accountId),
        toAccountId: item.toAccountId
          ? new mongoose.Types.ObjectId(item.toAccountId)
          : undefined,
        categoryId: item.categoryId
          ? new mongoose.Types.ObjectId(item.categoryId)
          : undefined,
        merchantId: item.merchantId
          ? new mongoose.Types.ObjectId(item.merchantId)
          : undefined,
        merchantName: item.merchantName?.trim() || undefined,
        tags: item.tags ?? [],
        notes: item.notes?.trim() || undefined,
      };
    });

    await Transaction.insertMany(docs, { session });

    for (const [accId, delta] of accountDeltas.entries()) {
      if (delta !== 0) {
        await Account.findOneAndUpdate(
          { _id: accId, userId },
          { $inc: { balance: delta } },
          { session },
        );
      }
    }

    await session.commitTransaction();

    for (const [mId, count] of merchantCounts.entries()) {
      await Merchant.findOneAndUpdate(
        { _id: mId, userId },
        { $inc: { usageCount: count }, $set: { lastUsedAt: new Date() } },
      ).catch(() => {});
    }

    const tags = userCacheTags(userId);
    const affectedTags =
      merchantCounts.size > 0
        ? [tags.transactions, tags.accounts, tags.merchants]
        : [tags.transactions, tags.accounts];
    invalidateTagsAndPaths(affectedTags, ALL_APP_PATHS);

    return { insertedCount: docs.length };
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
}

export async function updateTransaction(
  id: string,
  data: {
    amount: number;
    type: string;
    date: string;
    accountId: string;
    toAccountId?: string;
    categoryId?: string;
    merchantId?: string;
    merchantName?: string;
    tags: string[];
    notes?: string;
  },
) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  await connectToDatabase();

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // Reverse old transaction
    const old = await Transaction.findOne({ _id: id, userId });
    if (!old) throw new Error("Transaction not found");

    // Reverse old balance changes
    if (
      old.type === "expense" ||
      old.type === "investment" ||
      old.type === "loan"
    ) {
      await Account.findByIdAndUpdate(
        old.accountId,
        { $inc: { balance: old.amount } },
        { session },
      );
    } else if (
      old.type === "income" ||
      old.type === "refund" ||
      old.type === "repayment"
    ) {
      await Account.findByIdAndUpdate(
        old.accountId,
        { $inc: { balance: -old.amount } },
        { session },
      );
    } else if (old.type === "transfer" && old.toAccountId) {
      await Account.findByIdAndUpdate(
        old.accountId,
        { $inc: { balance: old.amount } },
        { session },
      );
      await Account.findByIdAndUpdate(
        old.toAccountId,
        { $inc: { balance: -old.amount } },
        { session },
      );
    }

    // Apply new changes
    const updated = await Transaction.findByIdAndUpdate(
      id,
      {
        ...data,
        date: new Date(data.date),
        accountId: new mongoose.Types.ObjectId(data.accountId),
        toAccountId: data.toAccountId
          ? new mongoose.Types.ObjectId(data.toAccountId)
          : undefined,
        categoryId: data.categoryId
          ? new mongoose.Types.ObjectId(data.categoryId)
          : undefined,
        merchantId: data.merchantId
          ? new mongoose.Types.ObjectId(data.merchantId)
          : undefined,
        merchantName: data.merchantName?.trim() || undefined,
      },
      { new: true, session },
    );

    if (
      data.type === "expense" ||
      data.type === "investment" ||
      data.type === "loan"
    ) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: -data.amount } },
        { session },
      );
    } else if (
      data.type === "income" ||
      data.type === "refund" ||
      data.type === "repayment"
    ) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: data.amount } },
        { session },
      );
    } else if (data.type === "transfer" && data.toAccountId) {
      await Account.findByIdAndUpdate(
        data.accountId,
        { $inc: { balance: -data.amount } },
        { session },
      );
      await Account.findByIdAndUpdate(
        data.toAccountId,
        { $inc: { balance: data.amount } },
        { session },
      );
    }

    await session.commitTransaction();
    const tags = userCacheTags(userId);
    invalidateTagsAndPaths([tags.transactions, tags.accounts], ALL_APP_PATHS);
    return serializeDocument(updated?.toObject());
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
}

export async function deleteTransaction(id: string) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  await connectToDatabase();

  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const tx = await Transaction.findOne({ _id: id, userId });
    if (!tx) throw new Error("Transaction not found");

    // Reverse balance
    if (
      tx.type === "expense" ||
      tx.type === "investment" ||
      tx.type === "loan"
    ) {
      await Account.findByIdAndUpdate(
        tx.accountId,
        { $inc: { balance: tx.amount } },
        { session },
      );
    } else if (
      tx.type === "income" ||
      tx.type === "refund" ||
      tx.type === "repayment"
    ) {
      await Account.findByIdAndUpdate(
        tx.accountId,
        { $inc: { balance: -tx.amount } },
        { session },
      );
    } else if (tx.type === "transfer" && tx.toAccountId) {
      await Account.findByIdAndUpdate(
        tx.accountId,
        { $inc: { balance: tx.amount } },
        { session },
      );
      await Account.findByIdAndUpdate(
        tx.toAccountId,
        { $inc: { balance: -tx.amount } },
        { session },
      );
    }

    await Transaction.findByIdAndDelete(id, { session });
    await session.commitTransaction();
    const tags = userCacheTags(userId);
    invalidateTagsAndPaths([tags.transactions, tags.accounts], ALL_APP_PATHS);
    return { success: true };
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    throw error;
  } finally {
    session.endSession();
  }
}

export async function getDashboardData(month: number, year: number) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  const tags = userCacheTags(userId);

  return unstable_cache(
    async () => {
      await connectToDatabase();

      const start = startOfMonth(year, month);
      const end = endOfMonth(year, month);
      const trendStartDate = new Date(year, month - 1 - 5, 1);
      const trendRangeStart = startOfMonth(
        trendStartDate.getFullYear(),
        trendStartDate.getMonth() + 1,
      );

      const [monthlyTx, accounts, recentTx, trendRangeTx] = await Promise.all([
        Transaction.find({ userId, date: { $gte: start, $lte: end } })
          .populate("categoryId", "name color icon")
          .populate("accountId", "name type color")
          .lean(),
        Account.find({ userId }).lean(),
        Transaction.find({ userId })
          .sort({ date: -1, createdAt: -1 })
          .limit(10)
          .populate("categoryId", "name color icon")
          .populate("accountId", "name type color")
          .populate("toAccountId", "name type color")
          .lean(),
        Transaction.find({
          userId,
          date: { $gte: trendRangeStart, $lte: end },
        })
          .select("amount type date")
          .lean(),
      ]);

      const totalIncome = monthlyTx
        .filter((t) => t.type === "income" || t.type === "refund")
        .reduce((s, t) => s + t.amount, 0);

      const totalExpense = monthlyTx
        .filter((t) => t.type === "expense" || t.type === "investment")
        .reduce((s, t) => s + t.amount, 0);

      const totalBalance = accounts.reduce((s, a) => s + a.balance, 0);

      // Category breakdown
      const categoryMap: Record<
        string,
        { name: string; color: string; icon: string; amount: number }
      > = {};
      for (const tx of monthlyTx) {
        if (tx.type === "expense" && tx.categoryId) {
          const cat = tx.categoryId as any;
          const key = cat._id.toString();
          if (!categoryMap[key]) {
            categoryMap[key] = {
              name: cat.name,
              color: cat.color,
              icon: cat.icon,
              amount: 0,
            };
          }
          categoryMap[key].amount += tx.amount;
        }
      }

      // Merchant breakdown
      const merchantMap: Record<string, { name: string; amount: number }> = {};
      for (const tx of monthlyTx) {
        if (tx.type === "expense" && tx.merchantName) {
          const key = tx.merchantName;
          if (!merchantMap[key]) merchantMap[key] = { name: key, amount: 0 };
          merchantMap[key].amount += tx.amount;
        }
      }

      // Monthly trend (last 6 months bucketed from single range query)
      const trendBuckets = new Map<string, { income: number; expense: number }>();
      for (const tx of trendRangeTx) {
        const dt = new Date(tx.date);
        const key = `${dt.getFullYear()}-${dt.getMonth() + 1}`;
        let bucket = trendBuckets.get(key);
        if (!bucket) {
          bucket = { income: 0, expense: 0 };
          trendBuckets.set(key, bucket);
        }
        if (tx.type === "income" || tx.type === "refund") {
          bucket.income += tx.amount;
        } else if (tx.type === "expense" || tx.type === "investment") {
          bucket.expense += tx.amount;
        }
      }

      const trendData: { month: string; income: number; expense: number }[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(year, month - 1 - i, 1);
        const m = d.getMonth() + 1;
        const y = d.getFullYear();
        const bucket = trendBuckets.get(`${y}-${m}`);
        trendData.push({
          month: d.toLocaleString("default", { month: "short" }),
          income: bucket?.income ?? 0,
          expense: bucket?.expense ?? 0,
        });
      }

      return serializeDocument({
        totalBalance,
        totalIncome,
        totalExpense,
        savings: totalIncome - totalExpense,
        accounts,
        recentTransactions: recentTx,
        categoryBreakdown: Object.values(categoryMap).sort(
          (a, b) => b.amount - a.amount,
        ),
        merchantBreakdown: Object.values(merchantMap)
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 5),
        monthlyTrend: trendData,
      });
    },
    ["dashboard", userId, String(year), String(month)],
    {
      tags: [tags.transactions, tags.accounts],
      revalidate: CACHE_REVALIDATE_SECONDS,
    },
  )();
}

export async function getAnalyticsData(year: number) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  const tags = userCacheTags(userId);

  return unstable_cache(
    async () => {
      await connectToDatabase();

      const start = new Date(year, 0, 1);
      const end = new Date(year, 11, 31, 23, 59, 59, 999);

      const allTx = await Transaction.find({
        userId,
        date: { $gte: start, $lte: end },
      })
        .populate("categoryId", "name color icon")
        .populate("accountId", "name type color")
        .lean();

      // Monthly breakdown
      const monthly = Array.from({ length: 12 }, (_, i) => {
        const monthTx = allTx.filter((t) => new Date(t.date).getMonth() === i);
        return {
          month: new Date(year, i).toLocaleString("default", { month: "short" }),
          income: monthTx
            .filter((t) => t.type === "income")
            .reduce((s, t) => s + t.amount, 0),
          expense: monthTx
            .filter((t) => t.type === "expense")
            .reduce((s, t) => s + t.amount, 0),
          transfer: monthTx
            .filter((t) => t.type === "transfer")
            .reduce((s, t) => s + t.amount, 0),
          refund: monthTx
            .filter((t) => t.type === "refund")
            .reduce((s, t) => s + t.amount, 0),
        };
      });

      // Category breakdown for year
      const categoryMaps: Record<
        "expense" | "income" | "refund",
        Record<string, { name: string; color: string; icon: string; amount: number }>
      > = { expense: {}, income: {}, refund: {} };
      const merchantMaps: Record<
        "expense" | "refund",
        Record<string, { name: string; amount: number }>
      > = { expense: {}, refund: {} };
      for (const tx of allTx) {
        if ((tx.type === "expense" || tx.type === "refund") && tx.merchantName) {
          const merchantMap = merchantMaps[tx.type];
          if (!merchantMap[tx.merchantName]) {
            merchantMap[tx.merchantName] = { name: tx.merchantName, amount: 0 };
          }
          merchantMap[tx.merchantName].amount += tx.amount;
        }
        if (
          (tx.type === "expense" || tx.type === "income" || tx.type === "refund") &&
          tx.categoryId
        ) {
          const cat = tx.categoryId as any;
          const key = cat._id.toString();
          const categoryMap = categoryMaps[tx.type];
          if (!categoryMap[key])
            categoryMap[key] = {
              name: cat.name,
              color: cat.color,
              icon: cat.icon,
              amount: 0,
            };
          categoryMap[key].amount += tx.amount;
        }
      }

      const totalIncome = allTx
        .filter((t) => t.type === "income")
        .reduce((s, t) => s + t.amount, 0);
      const totalExpense = allTx
        .filter((t) => t.type === "expense")
        .reduce((s, t) => s + t.amount, 0);
      const totalTransfer = allTx
        .filter((t) => t.type === "transfer")
        .reduce((s, t) => s + t.amount, 0);
      const totalRefund = allTx
        .filter((t) => t.type === "refund")
        .reduce((s, t) => s + t.amount, 0);

      return serializeDocument({
        monthly,
        categoryBreakdown: Object.values(categoryMaps.expense).sort(
          (a, b) => b.amount - a.amount,
        ),
        incomeCategoryBreakdown: Object.values(categoryMaps.income).sort(
          (a, b) => b.amount - a.amount,
        ),
        refundCategoryBreakdown: Object.values(categoryMaps.refund).sort(
          (a, b) => b.amount - a.amount,
        ),
        merchantBreakdown: Object.values(merchantMaps.expense).sort(
          (a, b) => b.amount - a.amount,
        ),
        refundMerchantBreakdown: Object.values(merchantMaps.refund).sort(
          (a, b) => b.amount - a.amount,
        ),
        totalIncome,
        totalExpense,
        totalTransfer,
        totalRefund,
        savings: totalIncome + totalRefund - totalExpense,
      });
    },
    ["analytics", userId, String(year)],
    { tags: [tags.transactions], revalidate: CACHE_REVALIDATE_SECONDS },
  )();
}

export async function getMonthlyBreakdown(year: number, month: number) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  const tags = userCacheTags(userId);

  return unstable_cache(
    async () => {
      await connectToDatabase();

      const start = startOfMonth(year, month);
      const end = endOfMonth(year, month);

      const txs = await Transaction.find({
        userId,
        date: { $gte: start, $lte: end },
      })
        .populate("categoryId", "name color icon")
        .populate("accountId", "name type color")
        .lean();

      const categoryMap: Record<
        string,
        { _id?: string; name: string; color: string; icon: string; amount: number }
      > = {};
      const incomeCategoryMap: typeof categoryMap = {};
      const refundCategoryMap: typeof categoryMap = {};

      const merchantMap: Record<string, { name: string; amount: number }> = {};
      const refundMerchantMap: Record<string, { name: string; amount: number }> = {};

      let totalIncome = 0;
      let totalExpense = 0;
      let totalTransfer = 0;
      let totalRefund = 0;

      for (const tx of txs) {
        if (tx.type === "income") {
          totalIncome += tx.amount;
          if (tx.categoryId) {
            const cat = tx.categoryId as any;
            const catId = cat._id.toString();
            if (!incomeCategoryMap[catId]) {
              incomeCategoryMap[catId] = {
                _id: catId,
                name: cat.name,
                color: cat.color,
                icon: cat.icon,
                amount: 0,
              };
            }
            incomeCategoryMap[catId].amount += tx.amount;
          }
        } else if (tx.type === "refund") {
          totalRefund += tx.amount;
          if (tx.categoryId) {
            const cat = tx.categoryId as any;
            const catId = cat._id.toString();
            if (!refundCategoryMap[catId]) {
              refundCategoryMap[catId] = {
                _id: catId,
                name: cat.name,
                color: cat.color,
                icon: cat.icon,
                amount: 0,
              };
            }
            refundCategoryMap[catId].amount += tx.amount;
          }
          if (tx.merchantName) {
            if (!refundMerchantMap[tx.merchantName]) {
              refundMerchantMap[tx.merchantName] = { name: tx.merchantName, amount: 0 };
            }
            refundMerchantMap[tx.merchantName].amount += tx.amount;
          }
        } else if (tx.type === "transfer") {
          totalTransfer += tx.amount;
        } else if (tx.type === "expense") {
          totalExpense += tx.amount;

          if (tx.categoryId) {
            const cat = tx.categoryId as any;
            const catId = cat._id.toString();
            if (!categoryMap[catId]) {
              categoryMap[catId] = {
                _id: catId,
                name: cat.name,
                color: cat.color,
                icon: cat.icon,
                amount: 0,
              };
            }
            categoryMap[catId].amount += tx.amount;
          }

          if (tx.merchantName) {
            const mKey = tx.merchantName;
            if (!merchantMap[mKey]) {
              merchantMap[mKey] = { name: mKey, amount: 0 };
            }
            merchantMap[mKey].amount += tx.amount;
          }
        }
      }

      return serializeDocument({
        totalIncome,
        totalExpense,
        totalTransfer,
        totalRefund,
        savings: totalIncome + totalRefund - totalExpense,
        categoryBreakdown: Object.values(categoryMap).sort((a, b) => b.amount - a.amount),
        incomeCategoryBreakdown: Object.values(incomeCategoryMap).sort((a, b) => b.amount - a.amount),
        refundCategoryBreakdown: Object.values(refundCategoryMap).sort((a, b) => b.amount - a.amount),
        merchantBreakdown: Object.values(merchantMap).sort((a, b) => b.amount - a.amount),
        refundMerchantBreakdown: Object.values(refundMerchantMap).sort((a, b) => b.amount - a.amount),
        transactions: txs,
      });
    },
    ["monthly-breakdown", userId, String(year), String(month)],
    { tags: [tags.transactions], revalidate: CACHE_REVALIDATE_SECONDS },
  )();
}

const STATEMENT_MIN_YEAR = 2027;
const STATEMENT_MIN_MONTH = 1;

function roundAmount(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function compareYearMonth(y1: number, m1: number, y2: number, m2: number): number {
  if (y1 !== y2) return y1 - y2;
  return m1 - m2;
}

function getAccountTransactionDelta(
  tx: {
    amount: number;
    type: string;
    accountId?: unknown;
    toAccountId?: unknown;
  },
  accountId: string,
): { inflow: number; outflow: number; touched: boolean } {
  let inflow = 0;
  let outflow = 0;
  let touched = false;
  const fromId = tx.accountId ? String(tx.accountId) : "";
  const toId = tx.toAccountId ? String(tx.toAccountId) : "";

  if (fromId === accountId) {
    if (tx.type === "expense" || tx.type === "investment" || tx.type === "loan") {
      outflow += tx.amount;
      touched = true;
    } else if (tx.type === "income" || tx.type === "refund" || tx.type === "repayment") {
      inflow += tx.amount;
      touched = true;
    } else if (tx.type === "transfer" && toId) {
      outflow += tx.amount;
      touched = true;
    }
  }

  if (tx.type === "transfer" && toId === accountId) {
    inflow += tx.amount;
    touched = true;
  }

  return { inflow, outflow, touched };
}

export async function getMonthlyAccountStatements(year?: number, month?: number) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const defaultIsBeforeStart =
    compareYearMonth(currentYear, currentMonth, STATEMENT_MIN_YEAR, STATEMENT_MIN_MONTH) < 0;
  let targetYear = year ?? (defaultIsBeforeStart ? STATEMENT_MIN_YEAR : currentYear);
  let targetMonth = month ?? (defaultIsBeforeStart ? STATEMENT_MIN_MONTH : currentMonth);

  if (targetMonth < 1 || targetMonth > 12) {
    targetYear = STATEMENT_MIN_YEAR;
    targetMonth = STATEMENT_MIN_MONTH;
  }
  if (compareYearMonth(targetYear, targetMonth, STATEMENT_MIN_YEAR, STATEMENT_MIN_MONTH) < 0) {
    targetYear = STATEMENT_MIN_YEAR;
    targetMonth = STATEMENT_MIN_MONTH;
  }

  const isFutureMonth =
    compareYearMonth(targetYear, targetMonth, currentYear, currentMonth) > 0;
  const hasTrackingStarted =
    compareYearMonth(currentYear, currentMonth, STATEMENT_MIN_YEAR, STATEMENT_MIN_MONTH) >= 0;

  if (!hasTrackingStarted) {
    return serializeDocument({
      year: targetYear,
      month: targetMonth,
      currentYear,
      currentMonth,
      minYear: STATEMENT_MIN_YEAR,
      minMonth: STATEMENT_MIN_MONTH,
      isFutureMonth: true,
      hasTrackingStarted: false,
      totals: null,
      accounts: [],
      timelineAccounts: [],
      timelineMonths: [],
    });
  }

  const tags = userCacheTags(userId);
  return unstable_cache(
    async () => {
      await connectToDatabase();

      const trackingStart = startOfMonth(STATEMENT_MIN_YEAR, STATEMENT_MIN_MONTH);
      const selectedStart = startOfMonth(targetYear, targetMonth);
      const selectedEnd = endOfMonth(targetYear, targetMonth);

      const [accounts, txs] = await Promise.all([
        Account.find({ userId }).sort({ isDefault: -1, createdAt: 1 }).lean(),
        Transaction.find({ userId, date: { $gte: trackingStart } })
          .select("amount type date accountId toAccountId")
          .lean(),
      ]);

      const txBuckets = new Map<string, typeof txs>();
      for (const tx of txs) {
        const d = new Date(tx.date);
        const ty = d.getFullYear();
        const tm = d.getMonth() + 1;
        if (
          compareYearMonth(ty, tm, STATEMENT_MIN_YEAR, STATEMENT_MIN_MONTH) >= 0 &&
          compareYearMonth(ty, tm, currentYear, currentMonth) <= 0
        ) {
          const key = `${ty}-${tm}`;
          const bucket = txBuckets.get(key);
          if (bucket) bucket.push(tx);
          else txBuckets.set(key, [tx]);
        }
      }

      const timelineMonths: { year: number; month: number; label: string; shortLabel: string }[] = [];
      let cursorY = STATEMENT_MIN_YEAR;
      let cursorM = STATEMENT_MIN_MONTH;
      while (compareYearMonth(cursorY, cursorM, currentYear, currentMonth) <= 0) {
        const dateRef = new Date(cursorY, cursorM - 1, 1);
        timelineMonths.push({
          year: cursorY,
          month: cursorM,
          label: dateRef.toLocaleString("en-IN", { month: "long", year: "numeric" }),
          shortLabel: dateRef.toLocaleString("en-IN", { month: "short", year: "numeric" }),
        });
        cursorM += 1;
        if (cursorM > 12) {
          cursorM = 1;
          cursorY += 1;
        }
      }

      const timelineAccounts = accounts.map((acc) => {
        const accId = String(acc._id);
        let netFromTrackingStart = 0;
        let netFromSelectedStart = 0;
        let selectedInflows = 0;
        let selectedOutflows = 0;
        let selectedTxCount = 0;

        for (const tx of txs) {
          const txDate = new Date(tx.date);
          if (txDate < trackingStart) continue;
          const { inflow, outflow, touched } = getAccountTransactionDelta(tx, accId);
          if (!touched) continue;

          const delta = inflow - outflow;
          netFromTrackingStart += delta;

          if (!isFutureMonth && txDate >= selectedStart) {
            netFromSelectedStart += delta;
            if (txDate <= selectedEnd) {
              selectedInflows += inflow;
              selectedOutflows += outflow;
              selectedTxCount += 1;
            }
          }
        }

        const startingBalance = isFutureMonth ? 0 : roundAmount(acc.balance - netFromSelectedStart);
        const inflows = isFutureMonth ? 0 : roundAmount(selectedInflows);
        const outflows = isFutureMonth ? 0 : roundAmount(selectedOutflows);
        const netChange = isFutureMonth ? 0 : roundAmount(inflows - outflows);
        const endingBalance = isFutureMonth ? 0 : roundAmount(startingBalance + netChange);

        let runningBalance = roundAmount(acc.balance - netFromTrackingStart);
        const history = timelineMonths.map((m) => {
          const monthTxs = txBuckets.get(`${m.year}-${m.month}`) ?? [];
          let mInflows = 0;
          let mOutflows = 0;
          let mTxCount = 0;
          for (const tx of monthTxs) {
            const { inflow, outflow, touched } = getAccountTransactionDelta(tx, accId);
            if (!touched) continue;
            mInflows += inflow;
            mOutflows += outflow;
            mTxCount += 1;
          }
          const mStart = roundAmount(runningBalance);
          const rInflows = roundAmount(mInflows);
          const rOutflows = roundAmount(mOutflows);
          const mNet = roundAmount(rInflows - rOutflows);
          const mEnd = roundAmount(mStart + mNet);
          runningBalance = mEnd;

          return {
            year: m.year,
            month: m.month,
            label: m.label,
            shortLabel: m.shortLabel,
            startingBalance: mStart,
            inflows: rInflows,
            outflows: rOutflows,
            netChange: mNet,
            endingBalance: mEnd,
            transactionCount: mTxCount,
          };
        });

        return {
          _id: accId,
          name: acc.name,
          type: acc.type,
          color: acc.color,
          isDefault: Boolean(acc.isDefault),
          currentBalance: roundAmount(acc.balance),
          startingBalance,
          inflows,
          outflows,
          netChange,
          endingBalance,
          transactionCount: selectedTxCount,
          history,
        };
      });

      const accountStatements = isFutureMonth ? [] : timelineAccounts;

      const totals = isFutureMonth
        ? null
        : accountStatements.reduce(
            (acc, item) => ({
              startingBalance: roundAmount(acc.startingBalance + item.startingBalance),
              inflows: roundAmount(acc.inflows + item.inflows),
              outflows: roundAmount(acc.outflows + item.outflows),
              netChange: roundAmount(acc.netChange + item.netChange),
              endingBalance: roundAmount(acc.endingBalance + item.endingBalance),
            }),
            { startingBalance: 0, inflows: 0, outflows: 0, netChange: 0, endingBalance: 0 },
          );

      return serializeDocument({
        year: targetYear,
        month: targetMonth,
        currentYear,
        currentMonth,
        minYear: STATEMENT_MIN_YEAR,
        minMonth: STATEMENT_MIN_MONTH,
        isFutureMonth,
        hasTrackingStarted: true,
        totals,
        accounts: accountStatements,
        timelineAccounts,
        timelineMonths,
      });
    },
    [
      "monthly-statements",
      userId,
      String(targetYear),
      String(targetMonth),
      String(currentYear),
      String(currentMonth),
    ],
    {
      tags: [tags.transactions, tags.accounts],
      revalidate: CACHE_REVALIDATE_SECONDS,
    },
  )();
}

