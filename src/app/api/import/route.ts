import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import mongoose from "mongoose";
import connectToDatabase from "@/lib/mongoose";
import { Transaction } from "@/models/Transaction";
import { Account } from "@/models/Account";
import { Category } from "@/models/Category";
import { Merchant } from "@/models/Merchant";
import { ACCOUNT_COLORS, CATEGORY_COLORS } from "@/lib/constants";

export const runtime = "nodejs";

const TX_TYPES = [
  "expense",
  "income",
  "transfer",
  "investment",
  "refund",
  "loan",
  "repayment",
] as const;
type TxType = (typeof TX_TYPES)[number];

const ACC_TYPES = [
  "bank",
  "wallet",
  "cash",
  "credit_card",
  "meal_card",
  "investment",
] as const;
type AccType = (typeof ACC_TYPES)[number];

const CAT_TYPES = ["income", "expense"] as const;
type CatType = (typeof CAT_TYPES)[number];

function parseAccType(raw: string): AccType {
  const normalized = raw.toLowerCase() as AccType;
  return ACC_TYPES.includes(normalized) ? normalized : "bank";
}

function parseCatType(raw: string): CatType {
  const normalized = raw.toLowerCase() as CatType;
  return CAT_TYPES.includes(normalized) ? normalized : "expense";
}

function parseTxType(raw: string): TxType {
  const normalized = raw.toLowerCase() as TxType;
  return TX_TYPES.includes(normalized) ? normalized : "expense";
}

function cellToString(val: ExcelJS.CellValue): string {
  if (val == null) return "";
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    if ("text" in val && typeof val.text === "string") return val.text.trim();
    if ("result" in val) return cellToString(val.result as ExcelJS.CellValue);
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("").trim();
    }
  }
  return String(val).trim();
}

function cellToNumber(val: ExcelJS.CellValue): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "object" && val !== null && "result" in val) {
    return cellToNumber(val.result as ExcelJS.CellValue);
  }
  const num = Number(cellToString(val).replace(/,/g, ""));
  return Number.isFinite(num) ? num : NaN;
}

function cellToBoolean(val: ExcelJS.CellValue): boolean {
  if (typeof val === "boolean") return val;
  const s = cellToString(val).toLowerCase();
  return s === "true" || s === "yes" || s === "1";
}

function cellToDate(val: ExcelJS.CellValue): Date | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === "number" && Number.isFinite(val)) {
    // Excel serial date fallback
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const s = cellToString(val);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sheetToRows(sheet: ExcelJS.Worksheet | undefined) {
  if (!sheet || sheet.rowCount < 2) return [];
  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = cellToString(cell.value).toLowerCase();
  });

  const rows: Record<string, ExcelJS.CellValue>[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const record: Record<string, ExcelJS.CellValue> = {};
    let hasAnyValue = false;
    for (let c = 1; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const value = row.getCell(c).value;
      if (value != null && cellToString(value) !== "") {
        hasAnyValue = true;
      }
      record[key] = value;
    }
    if (hasAnyValue) rows.push(record);
  }
  return rows;
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const formData = await request.formData();
  const file = formData.get("file");
  const mode = formData.get("mode") === "replace" ? "replace" : "merge";
  const preview = formData.get("preview") === "true";

  if (!(file instanceof File)) {
    return Response.json({ error: "Please upload an .xlsx file" }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(arrayBuffer);
  } catch {
    return Response.json(
      { error: "Could not read workbook. Please upload a valid .xlsx export file." },
      { status: 400 },
    );
  }

  const txRows = sheetToRows(
    workbook.getWorksheet("Transactions") ?? workbook.worksheets[0],
  );
  const accRows = sheetToRows(workbook.getWorksheet("Accounts"));
  const catRows = sheetToRows(workbook.getWorksheet("Categories"));
  const merchantRows = sheetToRows(workbook.getWorksheet("Merchants"));

  if (preview) {
    return Response.json({
      preview: true,
      counts: {
        transactions: txRows.length,
        accounts: accRows.length,
        categories: catRows.length,
        merchants: merchantRows.length,
      },
    });
  }

  await connectToDatabase();
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    if (mode === "replace") {
      // MongoDB transactions require sequential operations per ClientSession (no Promise.all).
      await Transaction.deleteMany({ userId }, { session });
      await Merchant.deleteMany({ userId }, { session });
      await Category.deleteMany({ userId }, { session });
      await Account.deleteMany({ userId }, { session });
    }

    const existingAccounts =
      mode === "merge" ? await Account.find({ userId }).session(session).lean() : [];
    const existingCategories =
      mode === "merge" ? await Category.find({ userId }).session(session).lean() : [];
    const existingMerchants =
      mode === "merge" ? await Merchant.find({ userId }).session(session).lean() : [];
    const existingTxs =
      mode === "merge"
        ? await Transaction.find({ userId }).select("_id").session(session).lean()
        : [];

    // ── 1. Accounts ──────────────────────────────────────────────────────────
    const oldAccIdToNew = new Map<string, string>();
    const accNameToId = new Map<string, string>();
    const balanceRestoredAccountIds = new Set<string>();

    for (const acc of existingAccounts) {
      const idStr = String(acc._id);
      oldAccIdToNew.set(idStr, idStr);
      accNameToId.set(acc.name.trim().toLowerCase(), idStr);
    }

    let accountsAdded = 0;
    for (const row of accRows) {
      const oldId = cellToString(row["id"]);
      const name = cellToString(row["name"]);
      if (!name) continue;

      const existingId =
        (oldId && oldAccIdToNew.get(oldId)) || accNameToId.get(name.toLowerCase());
      if (existingId) {
        if (oldId) oldAccIdToNew.set(oldId, existingId);
        continue;
      }

      const type = parseAccType(cellToString(row["type"]));
      const parsedBalance = cellToNumber(row["balance"]);
      const balance = Number.isFinite(parsedBalance) ? parsedBalance : 0;
      const color =
        cellToString(row["color"]) ||
        ACCOUNT_COLORS[accountsAdded % ACCOUNT_COLORS.length];
      const isDefault = cellToBoolean(row["is default"]);

      const [created] = await Account.create(
        [{ userId, name, type, balance, color, isDefault }],
        { session },
      );
      const newId = String(created._id);
      if (oldId) oldAccIdToNew.set(oldId, newId);
      accNameToId.set(name.toLowerCase(), newId);
      balanceRestoredAccountIds.add(newId);
      accountsAdded += 1;
    }

    // ── 2. Categories ────────────────────────────────────────────────────────
    const oldCatIdToNew = new Map<string, string>();
    const catKeyToId = new Map<string, string>();
    const catNameToId = new Map<string, string>();

    for (const cat of existingCategories) {
      const idStr = String(cat._id);
      oldCatIdToNew.set(idStr, idStr);
      catKeyToId.set(`${cat.name.trim().toLowerCase()}::${cat.type}`, idStr);
      catNameToId.set(cat.name.trim().toLowerCase(), idStr);
    }

    let categoriesAdded = 0;
    for (const row of catRows) {
      const oldId = cellToString(row["id"]);
      const name = cellToString(row["name"]);
      if (!name) continue;

      const type = parseCatType(cellToString(row["type"]));
      const key = `${name.toLowerCase()}::${type}`;

      const existingId =
        (oldId && oldCatIdToNew.get(oldId)) || catKeyToId.get(key);
      if (existingId) {
        if (oldId) oldCatIdToNew.set(oldId, existingId);
        continue;
      }

      const color =
        cellToString(row["color"]) ||
        CATEGORY_COLORS[categoriesAdded % CATEGORY_COLORS.length];
      const icon = cellToString(row["icon"]) || "Circle";
      const isSystem = cellToBoolean(row["is system"]);

      const [created] = await Category.create(
        [{ userId, name, type, color, icon, isSystem }],
        { session },
      );
      const newId = String(created._id);
      if (oldId) oldCatIdToNew.set(oldId, newId);
      catKeyToId.set(key, newId);
      if (!catNameToId.has(name.toLowerCase())) {
        catNameToId.set(name.toLowerCase(), newId);
      }
      categoriesAdded += 1;
    }

    // ── 3. Merchants ─────────────────────────────────────────────────────────
    const oldMerchantIdToNew = new Map<string, string>();
    const merchantNameToId = new Map<string, string>();

    for (const m of existingMerchants) {
      const idStr = String(m._id);
      oldMerchantIdToNew.set(idStr, idStr);
      merchantNameToId.set(m.canonicalName.trim().toLowerCase(), idStr);
    }

    let merchantsAdded = 0;
    for (const row of merchantRows) {
      const oldId = cellToString(row["id"]);
      const canonicalName = cellToString(row["canonical name"]);
      if (!canonicalName) continue;

      const existingId =
        (oldId && oldMerchantIdToNew.get(oldId)) ||
        merchantNameToId.get(canonicalName.toLowerCase());
      if (existingId) {
        if (oldId) oldMerchantIdToNew.set(oldId, existingId);
        continue;
      }

      const oldCatId = cellToString(row["category id"]);
      const catName = cellToString(row["category"]);
      const resolvedCatId =
        (oldCatId && oldCatIdToNew.get(oldCatId)) ||
        (catName && catNameToId.get(catName.toLowerCase()));
      if (!resolvedCatId) continue;

      const aliasesRaw = cellToString(row["aliases"]);
      const aliases = aliasesRaw
        ? aliasesRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const parsedUsage = cellToNumber(row["usage count"]);
      const usageCount = Number.isFinite(parsedUsage) ? parsedUsage : 1;

      const [created] = await Merchant.create(
        [
          {
            userId,
            canonicalName,
            aliases,
            categoryId: new mongoose.Types.ObjectId(resolvedCatId),
            usageCount,
          },
        ],
        { session },
      );
      const newId = String(created._id);
      if (oldId) oldMerchantIdToNew.set(oldId, newId);
      merchantNameToId.set(canonicalName.toLowerCase(), newId);
      merchantsAdded += 1;
    }

    // ── 4. Transactions ──────────────────────────────────────────────────────
    const existingTxIds = new Set(existingTxs.map((t) => String(t._id)));
    const accountDeltas = new Map<string, number>();
    const addDelta = (accId: string, delta: number) => {
      if (balanceRestoredAccountIds.has(accId)) return;
      accountDeltas.set(accId, (accountDeltas.get(accId) ?? 0) + delta);
    };

    const txDocsToInsert: Record<string, unknown>[] = [];
    let transactionsSkipped = 0;

    for (const row of txRows) {
      const oldTxId = cellToString(row["id"]);
      if (mode === "merge" && oldTxId && existingTxIds.has(oldTxId)) {
        transactionsSkipped += 1;
        continue;
      }

      const type = parseTxType(cellToString(row["type"]));
      const amount = cellToNumber(row["amount"]);
      const date = cellToDate(row["date"]);

      if (!Number.isFinite(amount) || amount <= 0 || !date) {
        transactionsSkipped += 1;
        continue;
      }

      const oldAccId = cellToString(row["account id"]);
      const accName = cellToString(row["account"]);
      let resolvedAccId =
        (oldAccId && oldAccIdToNew.get(oldAccId)) ||
        (accName && accNameToId.get(accName.toLowerCase()));

      if (!resolvedAccId && accName) {
        const [createdAcc] = await Account.create(
          [
            {
              userId,
              name: accName,
              type: "bank",
              balance: 0,
              color: ACCOUNT_COLORS[accountsAdded % ACCOUNT_COLORS.length],
              isDefault: false,
            },
          ],
          { session },
        );
        resolvedAccId = String(createdAcc._id);
        accNameToId.set(accName.toLowerCase(), resolvedAccId);
        accountsAdded += 1;
      }

      if (!resolvedAccId) {
        transactionsSkipped += 1;
        continue;
      }

      const oldToAccId = cellToString(row["transfer to id"]);
      const toAccName = cellToString(row["transfer to"]);
      let resolvedToAccId =
        (oldToAccId && oldAccIdToNew.get(oldToAccId)) ||
        (toAccName && accNameToId.get(toAccName.toLowerCase()));

      if (type === "transfer" && !resolvedToAccId && toAccName) {
        const [createdAcc] = await Account.create(
          [
            {
              userId,
              name: toAccName,
              type: "bank",
              balance: 0,
              color: ACCOUNT_COLORS[accountsAdded % ACCOUNT_COLORS.length],
              isDefault: false,
            },
          ],
          { session },
        );
        resolvedToAccId = String(createdAcc._id);
        accNameToId.set(toAccName.toLowerCase(), resolvedToAccId);
        accountsAdded += 1;
      }

      const oldCatId = cellToString(row["category id"]);
      const catName = cellToString(row["category"]);
      const catLookupType = type === "income" ? "income" : "expense";
      const resolvedCatId =
        (oldCatId && oldCatIdToNew.get(oldCatId)) ||
        (catName && catKeyToId.get(`${catName.toLowerCase()}::${catLookupType}`)) ||
        (catName && catNameToId.get(catName.toLowerCase()));

      const oldMerchantId = cellToString(row["merchant id"]);
      const merchantName = cellToString(row["merchant"]);
      const resolvedMerchantId =
        (oldMerchantId && oldMerchantIdToNew.get(oldMerchantId)) ||
        (merchantName && merchantNameToId.get(merchantName.toLowerCase()));

      const notes = cellToString(row["notes"]);
      const tagsRaw = cellToString(row["tags"]);
      const tags = tagsRaw
        ? tagsRaw
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [];

      if (type === "expense" || type === "investment" || type === "loan") {
        addDelta(resolvedAccId, -amount);
      } else if (type === "income" || type === "refund" || type === "repayment") {
        addDelta(resolvedAccId, amount);
      } else if (type === "transfer" && resolvedToAccId) {
        addDelta(resolvedAccId, -amount);
        addDelta(resolvedToAccId, amount);
      }

      txDocsToInsert.push({
        userId,
        amount,
        type,
        date,
        accountId: new mongoose.Types.ObjectId(resolvedAccId),
        toAccountId: resolvedToAccId
          ? new mongoose.Types.ObjectId(resolvedToAccId)
          : undefined,
        categoryId: resolvedCatId
          ? new mongoose.Types.ObjectId(resolvedCatId)
          : undefined,
        merchantId: resolvedMerchantId
          ? new mongoose.Types.ObjectId(resolvedMerchantId)
          : undefined,
        merchantName: merchantName || undefined,
        tags,
        notes: notes || undefined,
      });
    }

    if (txDocsToInsert.length > 0) {
      await Transaction.insertMany(txDocsToInsert, { session });
    }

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

    revalidatePath("/");
    revalidatePath("/dashboard");
    revalidatePath("/transactions");
    revalidatePath("/accounts");
    revalidatePath("/categories");
    revalidatePath("/analytics");
    revalidatePath("/monthly-balances");
    revalidatePath("/settings");

    return Response.json({
      success: true,
      accountsAdded,
      categoriesAdded,
      merchantsAdded,
      transactionsAdded: txDocsToInsert.length,
      transactionsSkipped,
    });
  } catch (err: unknown) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    return Response.json(
      { error: err instanceof Error ? err.message : "Import failed" },
      { status: 500 },
    );
  } finally {
    session.endSession();
  }
}
