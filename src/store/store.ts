import { configureStore } from '@reduxjs/toolkit';
import financeReducer from './financeSlice';

export function makeStore() {
  return configureStore({
    reducer: {
      finance: financeReducer,
    },
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
