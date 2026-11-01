import { useSyncExternalStore } from 'react';

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

let items: ToastItem[] = [];
let counter = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((notify) => {
    notify();
  });
}

function push(kind: ToastKind, message: string): void {
  counter += 1;
  items = [...items, { id: counter, kind, message }];
  emit();
}

export const toast = {
  success: (message: string) => {
    push('success', message);
  },
  error: (message: string) => {
    push('error', message);
  },
  info: (message: string) => {
    push('info', message);
  },
};

export function dismissToast(id: number): void {
  items = items.filter((item) => item.id !== id);
  emit();
}

export function clearToasts(): void {
  items = [];
  emit();
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    () => items,
  );
}
