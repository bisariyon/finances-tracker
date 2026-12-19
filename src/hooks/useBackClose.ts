'use client';

import { useEffect, useRef } from 'react';

type DialogEntry = {
  token: string;
  close: () => void;
};

let dialogTokenCounter = 0;
const activeDialogStack: DialogEntry[] = [];
let closingTokenViaUi: string | null = null;
let ledgerGuardPath: string | null = null;
let listenerAttached = false;

export function hasActiveDialog(): boolean {
  return activeDialogStack.length > 0;
}

function armLedgerGuard(targetPath: string) {
  if (typeof window === 'undefined' || activeDialogStack.length > 0) return;

  const baseState =
    window.history.state && typeof window.history.state === 'object'
      ? window.history.state
      : {};
  const level = baseState.__fintrackGuardLevel as number | undefined;

  if (level !== 1 && level !== 2) {
    window.history.pushState(
      { ...baseState, __fintrackGuardLevel: 1 },
      '',
      targetPath,
    );
    window.history.pushState(
      { ...baseState, __fintrackGuardLevel: 2 },
      '',
      targetPath,
    );
  } else if (level === 1) {
    window.history.pushState(
      { ...baseState, __fintrackGuardLevel: 2 },
      '',
      targetPath,
    );
  }
}

function handleGlobalPopState(e: PopStateEvent) {
  if (closingTokenViaUi) {
    closingTokenViaUi = null;
    e.stopImmediatePropagation();
    return;
  }

  if (activeDialogStack.length > 0) {
    const top = activeDialogStack.pop();
    e.stopImmediatePropagation();
    top?.close();
    if (ledgerGuardPath && activeDialogStack.length === 0) {
      armLedgerGuard(ledgerGuardPath);
    }
    return;
  }

  if (ledgerGuardPath) {
    e.stopImmediatePropagation();
    armLedgerGuard(ledgerGuardPath);
  }
}

function ensureGlobalListener() {
  if (typeof window === 'undefined' || listenerAttached) return;
  window.addEventListener('popstate', handleGlobalPopState, true);
  listenerAttached = true;
}

/**
 * Intercepts browser / Android Back presses while on a guarded route (e.g. `/transactions`)
 * so pressing Back any number of times keeps the user on the page and never exits or goes back.
 */
export function useLedgerBackGuard(path: string) {
  useEffect(() => {
    ensureGlobalListener();
    ledgerGuardPath = path;
    armLedgerGuard(path);

    const onUserInteraction = () => {
      if (ledgerGuardPath === path && activeDialogStack.length === 0) {
        armLedgerGuard(path);
      }
    };

    window.addEventListener('pointerdown', onUserInteraction, { passive: true });
    window.addEventListener('keydown', onUserInteraction, { passive: true });

    return () => {
      if (ledgerGuardPath === path) {
        ledgerGuardPath = null;
      }
      window.removeEventListener('pointerdown', onUserInteraction);
      window.removeEventListener('keydown', onUserInteraction);
    };
  }, [path]);
}

/**
 * Intercepts browser / Android Back button while `isOpen` is true so only the
 * topmost open sheet or dialog closes instead of navigating away from the page.
 */
export function useBackClose(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;

    ensureGlobalListener();
    dialogTokenCounter += 1;
    const token = `dlg-${dialogTokenCounter}`;
    activeDialogStack.push({
      token,
      close: () => onCloseRef.current(),
    });

    const prevState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    window.history.pushState({ ...prevState, __fintrackDialog: token }, '');

    return () => {
      const idx = activeDialogStack.findIndex((item) => item.token === token);
      if (idx >= 0) {
        activeDialogStack.splice(idx, 1);
      }
      queueMicrotask(() => {
        if (window.history.state?.__fintrackDialog === token) {
          closingTokenViaUi = token;
          window.history.back();
        }
      });
    };
  }, [isOpen]);
}
