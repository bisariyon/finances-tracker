import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date));
}

export function formatDateShort(date: Date | string): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(date));
}

export function getMonthYear(date: Date | string): { month: number; year: number } {
  const d = new Date(date);
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

export function startOfMonth(year: number, month: number): Date {
  return new Date(year, month - 1, 1);
}

export function endOfMonth(year: number, month: number): Date {
  return new Date(year, month, 0, 23, 59, 59, 999);
}

export function serializeDocument<T>(doc: T): T {
  return JSON.parse(JSON.stringify(doc));
}

export function evaluateAmountExpression(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned) return null;
  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)([+-](\d+(\.\d+)?|\.\d+))*$/.test(cleaned)) {
    return null;
  }
  const tokens = cleaned.match(/[+-]?(\d+(\.\d+)?|\.\d+)/g);
  if (!tokens) return null;
  let sum = 0;
  for (const token of tokens) {
    const val = Number(token);
    if (!Number.isFinite(val)) return null;
    sum += val;
  }
  const rounded = Math.round((sum + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}
