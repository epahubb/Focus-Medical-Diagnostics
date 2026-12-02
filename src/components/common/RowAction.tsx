import React from 'react';

type RowActionVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'ghost';

interface RowActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: RowActionVariant;
  icon?: React.ReactNode;
}

const variantStyles: Record<RowActionVariant, string> = {
  primary:
    'border-[#2589FF] bg-[#2589FF] text-white hover:border-blue-600 hover:bg-blue-600',
  secondary:
    'border-slate-200 bg-white text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]',
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100',
  warning:
    'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-300 hover:bg-amber-100',
  danger:
    'border-rose-200 bg-rose-50 text-rose-700 hover:border-rose-300 hover:bg-rose-100',
  ghost: 'border-transparent bg-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
};

/**
 * Consistent compact action used in table rows.
 *
 * Every workspace uses the same height, typography, focus state and colour
 * semantics so row actions feel predictable across the application.
 */
export const RowAction = React.forwardRef<HTMLButtonElement, RowActionProps>(
  ({ variant = 'secondary', icon, className = '', children, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2589FF]/40 disabled:cursor-not-allowed disabled:opacity-40 ${variantStyles[variant]} ${className}`}
      {...props}
    >
      {icon}
      {children}
    </button>
  )
);

RowAction.displayName = 'RowAction';
