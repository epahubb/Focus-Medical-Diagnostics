import React from 'react';
import {
  Archive,
  Ban,
  Banknote,
  Check,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileText,
  Link2,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  X
} from 'lucide-react';

type RowActionVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'ghost';

interface RowActionProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: RowActionVariant;
  icon?: React.ReactNode;
  'data-no-confirm'?: string;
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

const iconClass = 'h-3.5 w-3.5';

function defaultIconForLabel(label: string): React.ReactNode {
  if (/delete|remove|discard|void|purge/i.test(label)) return <Trash2 className={iconClass} />;
  if (/revoke|disable|deactivate|block|suspend/i.test(label)) return <Ban className={iconClass} />;
  if (/archive/i.test(label)) return <Archive className={iconClass} />;
  if (/edit|amend|modify|update/i.test(label)) return <Pencil className={iconClass} />;
  if (/view|open|preview|inspect|details/i.test(label)) return <Eye className={iconClass} />;
  if (/print/i.test(label)) return <Printer className={iconClass} />;
  if (/add|new|create|register/i.test(label)) return <Plus className={iconClass} />;
  if (/upload/i.test(label)) return <Upload className={iconClass} />;
  if (/send|dispatch|notify|payout/i.test(label)) return <Send className={iconClass} />;
  if (/download|export|extract/i.test(label)) return <Download className={iconClass} />;
  if (/verify|approve|accept|complete|settle|confirm|check|activate|enable/i.test(label)) return <Check className={iconClass} />;
  if (/reject|cancel|close|fail|decline/i.test(label)) return <X className={iconClass} />;
  if (/refresh|retry|sync|reload/i.test(label)) return <RefreshCw className={iconClass} />;
  if (/reset|refund|reverse|restore|undo/i.test(label)) return <RotateCcw className={iconClass} />;
  if (/assign|clinician|radiologist|impersonate|worker/i.test(label)) return <UserCheck className={iconClass} />;
  if (/receipt|invoice|bill|payment|pay/i.test(label)) return <Receipt className={iconClass} />;
  if (/collect|cash|deposit/i.test(label)) return <Banknote className={iconClass} />;
  if (/card|gateway/i.test(label)) return <CreditCard className={iconClass} />;
  if (/report|document|file|result/i.test(label)) return <FileText className={iconClass} />;
  if (/security|shield|permission/i.test(label)) return <ShieldCheck className={iconClass} />;
  if (/share|link/i.test(label)) return <Share2 className={iconClass} />;
  if (/copy|duplicate/i.test(label)) return <Copy className={iconClass} />;
  if (/connect|attach/i.test(label)) return <Link2 className={iconClass} />;
  if (/save|apply/i.test(label)) return <Save className={iconClass} />;
  if (/undo|back/i.test(label)) return <Undo2 className={iconClass} />;
  return <MoreHorizontal className={iconClass} />;
}

/**
 * Consistent compact action used in table rows.
 *
 * The visible label is hidden inside portal tables (see index.css), leaving a
 * clean icon-only action with an accessible tooltip. Callers keep passing the
 * human label so screen readers and hover titles remain descriptive.
 */
export const RowAction = React.forwardRef<HTMLButtonElement, RowActionProps>(
  ({ variant = 'secondary', icon, className = '', children, type = 'button', ...props }, ref) => {
    const textLabel = typeof children === 'string' ? children : undefined;
    const resolvedIcon = icon || defaultIconForLabel(textLabel || '');
    return (
      <button
        ref={ref}
        type={type}
        title={props.title || textLabel}
        aria-label={props['aria-label'] || textLabel}
        className={`row-action inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2589FF]/40 disabled:cursor-not-allowed disabled:opacity-40 ${variantStyles[variant]} ${className}`}
        {...props}
      >
        <span className="row-action-icon inline-flex shrink-0 items-center justify-center">
          {resolvedIcon}
        </span>
        {children !== undefined && children !== null && children !== '' ? (
          <span className="row-action-label">{children}</span>
        ) : null}
      </button>
    );
  }
);

RowAction.displayName = 'RowAction';
