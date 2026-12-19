import { getMonthlyAccountStatements } from '@/actions/transactions';
import MonthlyBalancesClient from './MonthlyBalancesClient';

export default async function MonthlyBalancesPage() {
  const initialData = await getMonthlyAccountStatements();
  return <MonthlyBalancesClient initialData={initialData} />;
}
