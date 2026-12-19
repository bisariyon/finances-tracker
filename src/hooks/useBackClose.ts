'use client';

import { useEffect, useRef } from 'react';

let dialogTokenCounter = 0;
const activeDialogStack: string[] = [];

export function hasActiveDialog(): boolean {
  return activeDialogStack.length > 0;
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

    dialogTokenCounter += 1;
    const token = `dlg-${dialogTokenCounter}`;
    activeDialogStack.push(token);

    const prevState = window.history.state;
    window.history.pushState({ ...prevState, __fintrackDialog: token }, '');

    let closedByBack = false;
    const handlePopState = () => {
      if (activeDialogStack[activeDialogStack.length - 1] !== token) return;
      activeDialogStack.pop();
      closedByBack = true;
      onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      const idx = activeDialogStack.indexOf(token);
      if (idx >= 0) {
        activeDialogStack.splice(idx, 1);
      }
      if (!closedByBack && window.history.state?.__fintrackDialog === token) {
        window.history.back();
      }
    };
  }, [isOpen]);
}
