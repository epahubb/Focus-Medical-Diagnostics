export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger' | 'warning';
}

type ConfirmHandler = (options: ConfirmOptions) => Promise<boolean>;

let handler: ConfirmHandler | null = null;
let suppressUntil = 0;

export function registerConfirmHandler(next: ConfirmHandler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

export function suppressNextConfirmation(ms = 1500): void {
  suppressUntil = Date.now() + ms;
}

/**
 * Shows the app's standard message box instead of a native browser alert.
 * Falls back to the browser only when the host has not mounted yet.
 */
export async function confirmMessage(input: string | ConfirmOptions): Promise<boolean> {
  const options: ConfirmOptions = typeof input === 'string' ? { message: input } : input;
  if (Date.now() < suppressUntil) {
    suppressUntil = 0;
    return true;
  }
  if (!handler) return window.confirm(options.message);
  return handler(options);
}
