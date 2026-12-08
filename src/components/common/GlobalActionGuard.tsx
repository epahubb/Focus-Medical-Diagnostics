import React, { useEffect, useRef } from 'react';
import { confirmMessage } from '../../utils/confirmDialog';

export type GuardedActionKind = 'delete' | 'edit' | 'add' | null;

const DELETE_PATTERN = /\b(delete|remove|discard|void|revoke|deactivate|archive|purge)\b/i;
const EDIT_PATTERN = /\b(edit|modify|update|change)\b/i;
const ADD_PATTERN =
  /\b(add|create|new|register|invite|upload|import|onboard|book|schedule|assign)\b/i;
const NON_ACTION_PREFIX =
  /^(cancel|close|back|next|previous|view|open|preview|print|download|export|search|filter|refresh|save|submit|sign in|log in|logout|sign out|confirm|ok|yes|no)\b/i;

/**
 * Classifies a visible control label as a mutating action that must be
 * confirmed before it runs. Navigation, search, print, download and other
 * read-only controls are deliberately excluded.
 */
export function classifyGuardedAction(rawLabel: string): GuardedActionKind {
  const label = rawLabel.replace(/\s+/g, ' ').trim();
  if (!label) return null;

  const deletes = DELETE_PATTERN.test(label);
  const edits = EDIT_PATTERN.test(label);
  const adds = ADD_PATTERN.test(label);
  if (!deletes && !edits && !adds) return null;

  // "Save changes" and "Open edit" are not the primary mutation controls.
  if (NON_ACTION_PREFIX.test(label) && !deletes && !adds) return null;
  if (deletes) return 'delete';
  if (edits) return 'edit';
  return 'add';
}

export function confirmationMessage(
  kind: Exclude<GuardedActionKind, null>,
  rawLabel: string
): string {
  const label = rawLabel.replace(/\s+/g, ' ').trim();
  const generic = /^(delete|edit|remove|add|create|new|update|change|save|upload|invite|register)$/i.test(
    label
  );
  const subject = label && !generic ? ` "${label}"` : '';
  if (kind === 'delete') return `Delete${subject || ' this item'}? This action cannot be undone.`;
  if (kind === 'edit') return `Edit${subject || ' this item'}?`;
  return `Create${subject || ' a new record'}?`;
}

function controlLabel(control: HTMLElement): string {
  const explicit = control.getAttribute('data-confirm-label');
  if (explicit) return explicit;
  const aria = control.getAttribute('aria-label');
  if (aria) return aria;
  const title = control.getAttribute('title');
  if (title) return title;
  if (control instanceof HTMLInputElement) return control.value;
  return control.textContent || '';
}

/** Icon-only controls still get a confirmation when their Lucide icon is known. */
function iconActionHint(control: HTMLElement): GuardedActionKind {
  if (control.querySelector('.lucide-trash2, .lucide-trash')) return 'delete';
  if (control.querySelector('.lucide-pencil, .lucide-pencil-line, .lucide-square-pen')) return 'edit';
  if (control.querySelector('.lucide-plus, .lucide-plus-circle')) return 'add';
  return null;
}

/**
 * App-wide confirmation guard for destructive controls.
 *
 * Add and edit controls open forms and are reviewed there, so they do not
 * interrupt navigation. Delete controls show the app's message box instead of
 * a native browser alert and are allowed to run only after confirmation.
 */
export const GlobalActionGuard: React.FC = () => {
  const suppressUntilRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const nativeConfirm = window.confirm.bind(window);

    const wrappedConfirm: typeof window.confirm = (message?: string) => {
      if (Date.now() < suppressUntilRef.current) {
        suppressUntilRef.current = 0;
        return true;
      }
      return nativeConfirm(message);
    };
    window.confirm = wrappedConfirm;

    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (Date.now() < suppressUntilRef.current) return;
      const target = event.target as HTMLElement | null;
      const control = target?.closest<HTMLElement>(
        'button, a, [role="button"], input[type="submit"], input[type="button"]'
      );
      if (!control) return;
      if (control.closest('[data-no-confirm]')) return;
      if (control instanceof HTMLButtonElement && control.disabled) return;
      if (control instanceof HTMLInputElement && control.disabled) return;

      const isSubmit =
        control instanceof HTMLButtonElement
          ? control.type === 'submit'
          : control instanceof HTMLInputElement &&
            (control.type === 'submit' || control.type === 'image');
      // Form submissions are already reviewed inside their own form or modal.
      if (isSubmit && control.closest('form')) return;

      const label = controlLabel(control);
      const kind = classifyGuardedAction(label) || iconActionHint(control);
      if (kind !== 'delete') return;

      event.preventDefault();
      event.stopImmediatePropagation();
      void confirmMessage({
        title: 'Confirm deletion',
        message: confirmationMessage('delete', label),
        confirmLabel: 'Delete',
        cancelLabel: 'Cancel',
        tone: 'danger'
      }).then((confirmed) => {
        if (!confirmed) return;
        suppressUntilRef.current = Date.now() + 1500;
        control.click();
      });
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      window.confirm = nativeConfirm;
    };
  }, []);

  return null;
};
