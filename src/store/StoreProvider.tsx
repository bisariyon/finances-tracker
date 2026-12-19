'use client';

import { useEffect, useState } from 'react';
import { Provider } from 'react-redux';
import { useAuth } from '@clerk/nextjs';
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
  const { isLoaded, isSignedIn } = useAuth();

  const [store] = useState(() => {
    const s = makeStore();
    if (initialData) {
      s.dispatch(applyBootstrapData(initialData));
    }
    return s;
  });

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      process.env.NODE_ENV === 'production'
    ) {
      navigator.serviceWorker.register('/sw.js').catch(() => { });
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      window.location.href = '/sign-in';
      return;
    }
    void store.dispatch(syncDirtyFinanceData());
  }, [isLoaded, isSignedIn, store]);

  return <Provider store={store}>{children}</Provider>;
}
