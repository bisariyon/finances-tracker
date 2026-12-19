import {
  Landmark,
  Wallet,
  Banknote,
  CreditCard,
  Utensils,
  TrendingUp,
} from 'lucide-react';

const ICON_MAP = {
  bank: Landmark,
  wallet: Wallet,
  cash: Banknote,
  credit_card: CreditCard,
  meal_card: Utensils,
  investment: TrendingUp,
} as const;

export function AccountTypeIcon({
  type,
  size = 16,
  className,
}: {
  type: string;
  size?: number;
  className?: string;
}) {
  const Icon = ICON_MAP[type as keyof typeof ICON_MAP] ?? Wallet;
  return <Icon size={size} className={className} />;
}
