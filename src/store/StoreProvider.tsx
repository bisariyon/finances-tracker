'use client';

import { useEffect, useState } from 'react';
import { Provider } from 'react-redux';
import { makeStore } from './store';
import {
  applyBootstrapData,
  syncDirtyFinanceData,
  type BootstrapResponse,
} from './financeSlice';

export default function StoreProvider({
  initialData,
  children,
}: {
  initialData?: Partial<BootstrapResponse>;
  children: React.ReactNode;
}) {
  const [store] = useState(() => {
    const s = makeStore();
    if (initialData) {
      s.dispatch(applyBootstrapData(initialData));
    }
    return s;
  });

  useEffect(() => {
    void store.dispatch(syncDirtyFinanceData());
  }, [store]);

  return <Provider store={store}>{children}</Provider>;
}
