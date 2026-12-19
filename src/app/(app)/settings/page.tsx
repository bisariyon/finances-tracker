import { getAccounts, getCategories } from '@/actions/accounts-categories';
import { getMerchants } from '@/actions/merchants';
import SettingsClient from './SettingsClient';

export default async function SettingsPage() {
  const [accounts, categories, merchants] = await Promise.all([
    getAccounts(),
    getCategories(),
    getMerchants(),
  ]);

  const defaultAccount =
    accounts.find((a: { isDefault?: boolean }) => a.isDefault === true) ?? accounts[0];

  return (
    <SettingsClient
      accounts={accounts}
      categories={categories}
      merchants={merchants}
      defaultAccountId={defaultAccount?._id ?? accounts[0]?._id ?? ''}
    />
  );
}
