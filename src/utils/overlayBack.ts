import { useEffect, useRef } from 'react';

type CloseHandler = () => void;

const stack: { id: number; close: CloseHandler }[] = [];
let nextId = 1;

/** Register a closable overlay in LIFO order for Android hardware Back handling. */
export function registerOverlayBack(close: CloseHandler): () => void {
  const id = nextId++;
  stack.push({ id, close });
  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/** Close the topmost active overlay, returning true if one consumed the Back press. */
export function dispatchOverlayBack(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

export function clearOverlayBackForTest(): void {
  stack.length = 0;
}

/** Keep an overlay registered on the Back stack while `open` is true. */
export function useOverlayBack(open: boolean, onClose: CloseHandler): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    return registerOverlayBack(() => closeRef.current());
  }, [open]);
}
