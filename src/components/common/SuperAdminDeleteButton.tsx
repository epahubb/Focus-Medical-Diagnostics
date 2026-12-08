import React from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RowAction } from './RowAction';

interface SuperAdminDeleteButtonProps {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  title?: string;
  className?: string;
  /** Let the caller show its own confirmation instead of the global guard. */
  confirmLocally?: boolean;
}

/**
 * Destructive row action restricted to the two administrator roles that are
 * allowed to delete records: the Facility Administrator and the Platform Super
 * Administrator. Keeping the gate here prevents every other role from
 * receiving a delete control, even if a parent table forgets to check.
 */
export const SuperAdminDeleteButton: React.FC<SuperAdminDeleteButtonProps> = ({
  onClick,
  disabled,
  label = 'Delete',
  title = 'Permanently delete this record',
  className,
  confirmLocally = false
}) => {
  const { authenticatedUser, currentUser } = useApp();
  const role = (authenticatedUser || currentUser)?.role;
  if (role !== 'super_admin' && role !== 'org_admin') return null;

  return (
    <RowAction
      variant="danger"
      className={className}
      disabled={disabled}
      onClick={onClick}
      title={title}
      data-no-confirm={confirmLocally ? 'true' : undefined}
      icon={<Trash2 className="h-3 w-3" />}
    >
      {label}
    </RowAction>
  );
};
