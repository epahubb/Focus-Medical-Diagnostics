import React from 'react';

interface RightDrawerProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  widthClassName?: string;
  zClassName?: string;
}

/**
 * Full-height right-side slide-over used for view/detail screens.
 *
 * Unlike a centered dialog, the header and body stay anchored to the right edge
 * and the body scrolls independently. The component does not impose a header so
 * callers can keep their existing title and action bar.
 */
export const RightDrawer: React.FC<RightDrawerProps> = ({
  open,
  onClose,
  children,
  widthClassName = 'max-w-3xl',
  zClassName = 'z-[80]'
}) => {
  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 ${zClassName} flex justify-end`}
      role="dialog"
      aria-modal="true"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close panel"
        className="flex-1 bg-slate-950/60 backdrop-blur-[2px]"
      />
      <div
        className={`tc-drawer-right flex h-full w-full ${widthClassName} flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#131924]`}
      >
        {children}
      </div>
    </div>
  );
};

export default RightDrawer;
