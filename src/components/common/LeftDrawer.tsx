import React from 'react';
import { X } from 'lucide-react';

interface LeftDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClassName?: string;
  /** Slide in from the left or right edge. Defaults to the right. */
  side?: 'left' | 'right';
}

/**
 * Standard right-side slide-over for add, edit and view panels.
 * The page behind remains visible but dimmed and can be clicked to close.
 */
export const LeftDrawer: React.FC<LeftDrawerProps> = ({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
  widthClassName = 'max-w-2xl',
  side = 'right'
}) => {
  if (!open) return null;

  const isLeft = side === 'left';
  const backdrop = (
    <button
      key="drawer-backdrop"
      type="button"
      onClick={onClose}
      aria-label="Close panel"
      className="flex-1 bg-slate-950/55 backdrop-blur-[2px]"
    />
  );

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={title}>
      {!isLeft && backdrop}
      <div
        className={`${
          isLeft
            ? 'tc-drawer-left rounded-r-2xl border-r'
            : 'tc-drawer-right rounded-l-2xl border-l'
        } flex h-full w-full ${widthClassName} flex-col border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131924]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-black text-slate-900 dark:text-white">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="border-t border-slate-200 px-5 py-3 dark:border-slate-800">
            {footer}
          </div>
        )}
      </div>
      {isLeft && backdrop}
    </div>
  );
};

export default LeftDrawer;
