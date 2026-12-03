import React from 'react';
import { Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RowAction } from './RowAction';

interface SuperAdminDeleteButtonProps {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  title?: string;
}

/**
 * Destructive row action that renders only for the Platform Super
 * Administrator. Keeping the gate here prevents a facility administrator from
 * ever receiving a delete control, even if a parent table forgets to check.
 */
export const SuperAdminDeleteButton: React.FC<SuperAdminDeleteButtonProps> = ({
  onClick,
  disabled,
  label = 'Delete',
  title = 'Permanently delete this record'
}) => {
  const { authenticatedUser, currentUser } = useApp();
  const role = (authenticatedUser || currentUser)?.role;
  if (role !== 'super_admin') return null;

  return (
    <RowAction
      variant="danger"
      disabled={disabled}
      onClick={onClick}
      title={title}
      icon={<Trash2 className="h-3 w-3" />}
    >
      {label}
    </RowAction>
  );
};
