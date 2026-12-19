import { auth } from "@clerk/nextjs/server";
import ExcelJS from "exceljs";
import connectToDatabase from "@/lib/mongoose";
import { Transaction } from "@/models/Transaction";
import { Account } from "@/models/Account";
import { Category } from "@/models/Category";
import { Merchant } from "@/models/Merchant";

export const runtime = "nodejs";

function styleSheetHeader(sheet: ExcelJS.Worksheet) {
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FF181A20" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFF3F4F6" },
    };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });
}

export async function GET() {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });

  await connectToDatabase();

  const [transactions, accounts, categories, merchants] = await Promise.all([
    Transaction.find({ userId })
      .sort({ date: 1, createdAt: 1 })
      .populate({ path: "accountId", model: Account, select: "name" })
      .populate({ path: "toAccountId", model: Account, select: "name" })
      .populate({ path: "categoryId", model: Category, select: "name" })
      .populate({ path: "merchantId", model: Merchant, select: "canonicalName" })
      .lean(),
    Account.find({ userId }).sort({ isDefault: -1, createdAt: 1 }).lean(),
    Category.find({ userId }).sort({ type: 1, name: 1 }).lean(),
    Merchant.find({ userId })
      .sort({ usageCount: -1, canonicalName: 1 })
      .populate({ path: "categoryId", model: Category, select: "name" })
      .lean(),
  ]);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Fintrack";
  workbook.created = new Date();

  // 1. Transactions Sheet
  const txSheet = workbook.addWorksheet("Transactions");
  txSheet.columns = [
    { header: "ID", key: "id", width: 26 },
    { header: "Date", key: "date", width: 26 },
    { header: "Type", key: "type", width: 14 },
    { header: "Amount", key: "amount", width: 14 },
    { header: "Account", key: "account", width: 20 },
    { header: "Account ID", key: "accountId", width: 26 },
    { header: "Transfer To", key: "toAccount", width: 20 },
    { header: "Transfer To ID", key: "toAccountId", width: 26 },
    { header: "Category", key: "category", width: 22 },
    { header: "Category ID", key: "categoryId", width: 26 },
    { header: "Merchant", key: "merchant", width: 24 },
    { header: "Merchant ID", key: "merchantId", width: 26 },
    { header: "Notes", key: "notes", width: 32 },
    { header: "Tags", key: "tags", width: 24 },
  ];

  for (const tx of transactions) {
    const account = tx.accountId as unknown as { _id?: unknown; name?: string } | undefined;
    const toAccount = tx.toAccountId as unknown as { _id?: unknown; name?: string } | undefined;
    const category = tx.categoryId as unknown as { _id?: unknown; name?: string } | undefined;
    const merchant = tx.merchantId as unknown as {
      _id?: unknown;
      canonicalName?: string;
    } | undefined;

    txSheet.addRow({
      id: String(tx._id),
      date: new Date(tx.date).toISOString(),
      type: tx.type,
      amount: tx.amount,
      account: account?.name ?? "",
      accountId: account?._id ? String(account._id) : "",
      toAccount: toAccount?.name ?? "",
      toAccountId: toAccount?._id ? String(toAccount._id) : "",
      category: category?.name ?? "",
      categoryId: category?._id ? String(category._id) : "",
      merchant: tx.merchantName || merchant?.canonicalName || "",
      merchantId: merchant?._id ? String(merchant._id) : "",
      notes: tx.notes ?? "",
      tags: Array.isArray(tx.tags) ? tx.tags.join(", ") : "",
    });
  }
  styleSheetHeader(txSheet);

  // 2. Accounts Sheet
  const accSheet = workbook.addWorksheet("Accounts");
  accSheet.columns = [
    { header: "ID", key: "id", width: 26 },
    { header: "Name", key: "name", width: 24 },
    { header: "Type", key: "type", width: 16 },
    { header: "Balance", key: "balance", width: 16 },
    { header: "Color", key: "color", width: 14 },
    { header: "Is Default", key: "isDefault", width: 12 },
  ];
  for (const acc of accounts) {
    accSheet.addRow({
      id: String(acc._id),
      name: acc.name,
      type: acc.type,
      balance: acc.balance,
      color: acc.color,
      isDefault: Boolean(acc.isDefault),
    });
  }
  styleSheetHeader(accSheet);

  // 3. Categories Sheet
  const catSheet = workbook.addWorksheet("Categories");
  catSheet.columns = [
    { header: "ID", key: "id", width: 26 },
    { header: "Name", key: "name", width: 24 },
    { header: "Type", key: "type", width: 14 },
    { header: "Color", key: "color", width: 14 },
    { header: "Icon", key: "icon", width: 18 },
    { header: "Is System", key: "isSystem", width: 12 },
  ];
  for (const cat of categories) {
    catSheet.addRow({
      id: String(cat._id),
      name: cat.name,
      type: cat.type,
      color: cat.color,
      icon: cat.icon,
      isSystem: Boolean(cat.isSystem),
    });
  }
  styleSheetHeader(catSheet);

  // 4. Merchants Sheet
  const merchantSheet = workbook.addWorksheet("Merchants");
  merchantSheet.columns = [
    { header: "ID", key: "id", width: 26 },
    { header: "Canonical Name", key: "canonicalName", width: 26 },
    { header: "Aliases", key: "aliases", width: 32 },
    { header: "Category", key: "category", width: 22 },
    { header: "Category ID", key: "categoryId", width: 26 },
    { header: "Usage Count", key: "usageCount", width: 14 },
  ];
  for (const m of merchants) {
    const cat = m.categoryId as unknown as { _id?: unknown; name?: string } | undefined;
    merchantSheet.addRow({
      id: String(m._id),
      canonicalName: m.canonicalName,
      aliases: Array.isArray(m.aliases) ? m.aliases.join(", ") : "",
      category: cat?.name ?? "",
      categoryId: cat?._id ? String(cat._id) : "",
      usageCount: m.usageCount ?? 0,
    });
  }
  styleSheetHeader(merchantSheet);

  const buffer = await workbook.xlsx.writeBuffer();
  const filename = `fintrack-export-${new Date().toISOString().slice(0, 10)}.xlsx`;

  return new Response(Buffer.from(buffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
