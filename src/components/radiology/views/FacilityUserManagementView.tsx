import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { ACCESS_DENIED_MESSAGE } from '../../../config/accessControl';
import { useRadiology } from '../../../context/RadiologyContext';
import type { Tenant, User, UserRole } from '../../../types';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useTableSelection
} from '../../common/TableSelection';
import { LeftDrawer } from '../../common/LeftDrawer';
import { RowAction } from '../../common/RowAction';
import { TableSummaryCards } from '../../common/TableSummaryCards';

const STAFF_ROLES: Array<{ value: UserRole; label: string; description: string }> = [
  { value: 'org_admin', label: 'Facility Administrator', description: 'Full control of the facility, staff and settings.' },
  { value: 'branch_admin', label: 'Radiology / Branch Administrator', description: 'Departments, modalities, staff and branch workflows.' },
  { value: 'radiologist', label: 'Radiologist', description: 'DICOM viewing, reporting and report verification.' },
  { value: 'cardiologist', label: 'Cardiologist', description: 'Cardiac worklist, echocardiography/ECG reporting and verification.' },
  { value: 'radiographer', label: 'Radiographer', description: 'Worklist, acquisition and study uploads.' },
  { value: 'sonographer', label: 'Sonographer', description: 'Ultrasound acquisition, reporting and verification.' },
  { value: 'sonography_technician', label: 'Sonography Technician', description: 'Ultrasound worklist, capture and measurements.' },
  { value: 'lab_scientist', label: 'Laboratory Scientist / Technician', description: 'Laboratory requests, results and bench work.' },
  { value: 'lab_manager', label: 'Laboratory Manager', description: 'Laboratory validation, QC, catalogue and worklists.' },
  { value: 'lab_quality_officer', label: 'Laboratory Quality Officer', description: 'Quality control, verification and critical alerts.' },
  { value: 'pharmacist', label: 'Pharmacist', description: 'Prescription verification, dispensing and stock viewing.' },
  { value: 'pharmacy_manager', label: 'Pharmacy Manager', description: 'Pharmacy stock, procurement, pricing and dispensing.' },
  { value: 'receptionist', label: 'Receptionist', description: 'Patients, requests, appointments and check-ins.' },
  { value: 'finance_officer', label: 'Finance Officer', description: 'Invoices, payments, refunds and revenue reports.' },
  { value: 'cashier', label: 'Cashier', description: 'Payments, receipts and daily settlement.' },
  { value: 'physician', label: 'Referring Physician', description: 'Referrals, reports and shared images.' }
];

const STAFF_ROLE_VALUES = new Set<string>(STAFF_ROLES.map((role) => role.value));
const CUSTOM_ROLE_OPTION = '__custom__';

const slugifyRole = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Platform Super Administrator',
  platform_support: 'Platform Support',
  org_admin: 'Facility Administrator',
  branch_admin: 'Radiology / Branch Administrator',
  radiologist: 'Radiologist',
  cardiologist: 'Cardiologist',
  radiographer: 'Radiographer',
  sonographer: 'Sonographer',
  sonography_technician: 'Sonography Technician',
  receptionist: 'Receptionist',
  finance_officer: 'Finance Officer',
  cashier: 'Cashier',
  physician: 'Referring Physician',
  lab_scientist: 'Laboratory Scientist',
  lab_manager: 'Laboratory Manager',
  lab_quality_officer: 'Laboratory Quality Officer',
  pharmacist: 'Pharmacist',
  pharmacy_manager: 'Pharmacy Manager',
  patient: 'Patient'
};

const DEFAULT_DESIGNATIONS: Partial<Record<UserRole, string>> = {
  org_admin: 'Facility Administrator',
  branch_admin: 'Radiology Administrator',
  radiologist: 'Consultant Radiologist',
  cardiologist: 'Consultant Cardiologist',
  radiographer: 'Radiographer',
  sonographer: 'Sonographer',
  sonography_technician: 'Sonography Technician',
  receptionist: 'Reception & Scheduling',
  finance_officer: 'Finance Officer',
  cashier: 'Cashier',
  physician: 'Referring Physician'
};

function generatePassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = upper + lower + digits + symbols;
  const bytes = new Uint32Array(20);
  crypto.getRandomValues(bytes);
  const pick = (set: string, value: number) => set[value % set.length];
  const chars = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(symbols, bytes[3]),
    ...Array.from(bytes.slice(4), (value) => pick(all, value))
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = bytes[i % bytes.length] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

interface FormState {
  mode: 'create' | 'edit';
  id?: string;
  tenantId: string;
  branchId: string;
  name: string;
  email: string;
  role: UserRole | typeof CUSTOM_ROLE_OPTION;
  customRoleName: string;
  baseRole: UserRole;
  designation: string;
  phone: string;
  password: string;
  confirmPassword: string;
  status: 'active' | 'suspended';
  mfaEnabled: boolean;
}

const emptyForm = (tenant: Tenant): FormState => ({
  mode: 'create',
  tenantId: tenant.id,
  branchId: tenant.activeBranchId || tenant.branches[0]?.id || 'br-main',
  name: '',
  email: '',
  role: 'org_admin',
  customRoleName: '',
  baseRole: 'branch_admin',
  designation: DEFAULT_DESIGNATIONS.org_admin || 'Facility Administrator',
  phone: '',
  password: '',
  confirmPassword: '',
  status: 'active',
  mfaEnabled: false
});

interface MfaProvisioning {
  userName: string;
  userEmail: string;
  secret: string;
  otpauthUrl: string;
  issuer: string;
  recoveryCodes: string[];
}

export const FacilityUserManagementView: React.FC = () => {
  const {
    availableUsers,
    createStaffUser,
    updateStaffUser,
    toggleUserStatus,
    deleteReferralPhysician,
    impersonateUser,
    facilityInvitations,
    createFacilityInvitation,
    revokeFacilityInvitation,
    physicianAffiliations,
    updatePhysicianAffiliationStatus,
    currentTenant,
    tenants,
    authenticatedUser,
    currentUser
  } = useApp();
  const { pushToast } = useRadiology();
  const activeUser = authenticatedUser || currentUser;
  const isSuperAdmin = activeUser.role === 'super_admin';
  const canManage = isSuperAdmin || activeUser.role === 'org_admin';
  // Facility administrators may switch into non-platform staff accounts for
  // audited support. The Platform Super Administrator account is never a valid
  // impersonation target (enforced here and by the API).
  const canSwitchAccounts = isSuperAdmin || activeUser.role === 'org_admin';
  const canDelete = canManage;

  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [success, setSuccess] = useState('');
  const [mfaProvisioning, setMfaProvisioning] = useState<MfaProvisioning | null>(null);
  const [copiedField, setCopiedField] = useState<'secret' | 'link' | 'codes' | null>(null);
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<'patient' | 'physician'>('physician');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteSuccess, setInviteSuccess] = useState('');
  const [latestInviteUrl, setLatestInviteUrl] = useState('');
  const [affiliationBusy, setAffiliationBusy] = useState<string | null>(null);
  const [affiliationError, setAffiliationError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteStatusFilter, setInviteStatusFilter] = useState<
    'all' | 'pending' | 'accepted' | 'revoked' | 'expired'
  >('all');
  const [inviteRoleFilter, setInviteRoleFilter] = useState<'all' | 'patient' | 'physician'>('all');
  const [inviteSort, setInviteSort] = useState<'newest' | 'oldest' | 'name_asc' | 'expiry_asc'>('newest');
  const [affiliationSearch, setAffiliationSearch] = useState('');
  const [affiliationStatusFilter, setAffiliationStatusFilter] = useState<
    'all' | 'approved' | 'pending' | 'rejected' | 'suspended'
  >('all');
  const [affiliationSort, setAffiliationSort] = useState<'newest' | 'oldest' | 'name_asc'>('newest');

  const tenantById = useMemo(() => {
    const map = new Map<string, Tenant>();
    tenants.forEach((tenant) => map.set(tenant.id, tenant));
    map.set(currentTenant.id, currentTenant);
    return map;
  }, [tenants, currentTenant]);

  const selectedTenant = form ? tenantById.get(form.tenantId) || currentTenant : currentTenant;
  const editingSelf = Boolean(form?.mode === 'edit' && form.id === activeUser.id);

  const staffUsers = useMemo(() => {
    const directory = availableUsers.some((user) => user.id === activeUser.id)
      ? availableUsers
      : [activeUser, ...availableUsers];
    return directory
      .filter(
        (user) =>
          user.status !== 'deleted' &&
          user.role !== 'patient'
      )
      .filter((user) => isSuperAdmin || user.role !== 'super_admin')
      .filter((user) => isSuperAdmin || user.tenantId === activeUser.tenantId)
      .sort((a, b) => {
        const rank = (role: string) => (role === 'super_admin' ? 0 : role === 'org_admin' ? 1 : role === 'branch_admin' ? 2 : 3);
        return rank(a.role) - rank(b.role) || a.name.localeCompare(b.name);
      });
  }, [availableUsers, activeUser, activeUser.tenantId, isSuperAdmin]);

  const editingStaffUser =
    form?.mode === 'edit' ? staffUsers.find((user) => user.id === form.id) : undefined;
  const mfaStatusChanged = Boolean(
    form?.mode === 'edit' &&
      editingStaffUser &&
      form.mfaEnabled !== Boolean(editingStaffUser.mfaEnabled)
  );

  const roleOptions = useMemo(
    () =>
      Array.from(new Set(staffUsers.map((user) => user.role)))
        .map((role) => ({ value: role, label: ROLE_LABELS[role] || role }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [staffUsers]
  );

  const filteredStaff = useMemo(() => {
    const term = search.trim().toLowerCase();
    return staffUsers.filter((user) => {
      if (roleFilter !== 'all' && user.role !== roleFilter) return false;
      const status = user.status === 'suspended' ? 'suspended' : 'active';
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!term) return true;
      return [
        ...(user.role === "patient" ? [] : [user.publicId]),
        user.name,
        user.email,
        user.phone,
        user.status,
        ROLE_LABELS[user.role] || user.role,
        user.designation,
        user.licenseNumber,
        tenantById.get(user.tenantId)?.name
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [staffUsers, roleFilter, statusFilter, search, tenantById]);

  const staffPagination = useTablePagination(filteredStaff, 10);

  const invitationDisplayStatus = (invitation: (typeof facilityInvitations)[number]) =>
    invitation.status === 'pending' && new Date(invitation.expiresAt).getTime() <= Date.now()
      ? 'expired'
      : invitation.status;

  const tenantInvitations = useMemo(
    () => facilityInvitations.filter((invitation) => invitation.tenantId === currentTenant.id),
    [facilityInvitations, currentTenant.id]
  );

  const filteredInvitations = useMemo(() => {
    const term = inviteSearch.trim().toLowerCase();
    const rows = tenantInvitations.filter((invitation) => {
      if (inviteRoleFilter !== 'all' && invitation.role !== inviteRoleFilter) return false;
      if (
        inviteStatusFilter !== 'all' &&
        invitationDisplayStatus(invitation) !== inviteStatusFilter
      ) {
        return false;
      }
      if (!term) return true;
      return [
        invitation.inviteeName,
        invitation.inviteeEmail,
        invitation.inviteePhone,
        invitation.role,
        invitation.status,
        invitation.invitedByName,
        invitation.token
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    return [...rows].sort((a, b) => {
      switch (inviteSort) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'name_asc':
          return a.inviteeName.localeCompare(b.inviteeName);
        case 'expiry_asc':
          return new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime();
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantInvitations, inviteSearch, inviteRoleFilter, inviteStatusFilter, inviteSort]);

  const invitationPagination = useTablePagination(filteredInvitations, 10);

  const tenantAffiliations = useMemo(
    () => physicianAffiliations.filter((affiliation) => affiliation.tenantId === currentTenant.id),
    [physicianAffiliations, currentTenant.id]
  );

  const filteredAffiliations = useMemo(() => {
    const term = affiliationSearch.trim().toLowerCase();
    const rows = tenantAffiliations.filter((affiliation) => {
      if (affiliationStatusFilter !== 'all' && affiliation.status !== affiliationStatusFilter) {
        return false;
      }
      if (!term) return true;
      return [
        affiliation.physicianName,
        affiliation.physicianPublicId || '',
        affiliation.physicianEmail,
        affiliation.licenseNumber,
        affiliation.specialty,
        affiliation.phone,
        affiliation.status
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
    return [...rows].sort((a, b) => {
      switch (affiliationSort) {
        case 'oldest':
          return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        case 'name_asc':
          return a.physicianName.localeCompare(b.physicianName);
        case 'newest':
        default:
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
    });
  }, [tenantAffiliations, affiliationSearch, affiliationStatusFilter, affiliationSort]);

  const affiliationPagination = useTablePagination(filteredAffiliations, 10);
  const selectableStaff = staffPagination.paged.filter(
    (user) =>
      user.id !== activeUser.id &&
      user.role !== 'super_admin' &&
      (isSuperAdmin || !['super_admin', 'platform_support'].includes(user.role)) &&
      (isSuperAdmin || user.tenantId === activeUser.tenantId)
  );
  const selection = useTableSelection(selectableStaff);

  const openCreate = () => {
    setError('');
    setSuccess('');
    setShowPassword(false);
    setForm(emptyForm(currentTenant));
  };

  const openEdit = (user: User) => {
    setError('');
    setSuccess('');
    setShowPassword(false);
    setForm({
      mode: 'edit',
      id: user.id,
      tenantId: user.tenantId,
      branchId: user.branchId,
      name: user.name,
      email: user.email,
      role: user.role as UserRole,
      customRoleName: '',
      baseRole: 'branch_admin',
      designation: user.designation || DEFAULT_DESIGNATIONS[user.role] || '',
      phone: user.phone || '',
      password: '',
      confirmPassword: '',
      status: user.status === 'suspended' ? 'suspended' : 'active',
      mfaEnabled: Boolean(user.mfaEnabled)
    });
  };

  const update = (patch: Partial<FormState>) => {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    setError('');
    setSuccess('');

    if (form.name.trim().length < 2) {
      setError('Enter the full name of the administrator.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (form.password || form.mode === 'create') {
      if (form.password !== form.confirmPassword) {
        setError('The password confirmation does not match.');
        return;
      }
      if (form.password.length < 12) {
        setError('Password must be at least 12 characters with uppercase, lowercase, a number and a symbol.');
        return;
      }
    }

    let roleForSubmit: UserRole = form.role as UserRole;
    let baseRoleForSubmit: UserRole | undefined;
    if (form.mode === 'create' && form.role === CUSTOM_ROLE_OPTION) {
      const customName = form.customRoleName.trim();
      const customKey = slugifyRole(customName);
      if (customName.length < 2 || customKey.length < 2) {
        setError('Enter a custom role name with at least two letters.');
        return;
      }
      if (
        ['super_admin', 'platform_support', 'org_admin', 'patient'].includes(customKey) ||
        customKey.startsWith('platform_')
      ) {
        setError('That custom role name is reserved. Choose another name.');
        return;
      }
      if (!STAFF_ROLE_VALUES.has(form.baseRole)) {
        setError('Select the base role whose permissions the custom role should inherit.');
        return;
      }
      roleForSubmit = customKey as UserRole;
      baseRoleForSubmit = form.baseRole;
    }

    setBusy(true);
    const payload = {
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      role: roleForSubmit,
      ...(baseRoleForSubmit ? { baseRole: baseRoleForSubmit } : {}),
      designation:
        form.designation.trim() ||
        (form.role === CUSTOM_ROLE_OPTION
          ? form.customRoleName.trim()
          : DEFAULT_DESIGNATIONS[form.role as UserRole]) ||
        'Clinical Specialist',
      phone: form.phone.trim(),
      branchId: form.branchId,
      ...(form.password ? { password: form.password } : {}),
      ...(form.mode === 'edit' ? { mfaEnabled: form.mfaEnabled } : {})
    };

    const result =
      form.mode === 'create'
        ? await createStaffUser({
            ...payload,
            tenantId: form.tenantId
          })
        : await updateStaffUser({
            id: form.id!,
            ...payload,
            status: form.status
          });

    setBusy(false);
    if (!result.ok) {
      setError(result.error || 'The account could not be saved.');
      return;
    }

    const label = form.mode === 'create' ? 'created' : 'updated';
    setSuccess(`${result.user?.name || form.name} was ${label} successfully.`);
    pushToast('success', `Account ${label} · ${result.user?.email || form.email}`);
    const mfaSetup = (
      result as {
        mfaSetup?: {
          secret: string;
          otpauthUrl: string;
          issuer: string;
          recoveryCodes: string[];
        };
      }
    ).mfaSetup;
    if (mfaSetup) {
      setMfaProvisioning({
        userName: result.user?.name || form.name,
        userEmail: result.user?.email || form.email,
        ...mfaSetup
      });
    }
    setForm(null);
    setShowPassword(false);
  };

  const handleToggleStatus = async (user: User) => {
    if (!canManage) return;
    if (user.id === activeUser.id) {
      setActionError('You cannot suspend your own account.');
      return;
    }
    setActionError('');
    await toggleUserStatus(user.id);
  };

  const generateInvitation = async (event: React.FormEvent) => {
    event.preventDefault();
    setInviteBusy(true);
    setInviteError('');
    setInviteSuccess('');
    const result = await createFacilityInvitation({
      role: inviteRole,
      inviteeName: inviteName.trim(),
      inviteeEmail: inviteEmail.trim() || undefined,
      inviteePhone: invitePhone.trim() || undefined,
      tenantId: currentTenant.id,
      branchId: currentTenant.activeBranchId
    });
    setInviteBusy(false);
    if (!result.ok) {
      setInviteError(result.error || 'The secure invitation could not be generated.');
      return;
    }
    const url = result.inviteUrl || (result.invitation?.token ? `${window.location.origin}/?invite=${result.invitation.token}` : '');
    setLatestInviteUrl(url);
    setInviteSuccess(`Secure ${inviteRole} registration link generated.`);
    setInviteName('');
    setInviteEmail('');
    setInvitePhone('');
  };

  const copyInvite = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setInviteSuccess('Registration link copied to the clipboard.');
    } catch {
      setInviteError('Copy failed. Select the link and copy it manually.');
    }
  };

  const confirmDeleteUser = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    const result = await deleteReferralPhysician(deleteTarget.id);
    setDeleting(false);
    if (!result.ok) {
      setDeleteError(result.error || 'The user account could not be deleted.');
      return;
    }
    setDeleteTarget(null);
    setSuccess(`${deleteTarget.name} was removed. Clinical and audit history is retained.`);
  };

  const bulkDeleteUsers = async () => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;
    if (!window.confirm(`Delete ${ids.length} selected user account(s)? Access is revoked immediately.`)) {
      return;
    }
    setBulkDeleting(true);
    setError('');
    setSuccess('');
    let deleted = 0;
    let firstError = '';
    for (const id of ids) {
      const result = await deleteReferralPhysician(id);
      if (result.ok) deleted += 1;
      else if (!firstError) firstError = result.error || 'One user account could not be deleted.';
    }
    setBulkDeleting(false);
    selection.clear();
    if (deleted > 0) setSuccess(`Deleted ${deleted} user account(s).`);
    if (firstError) setError(firstError);
  };

  const setAffiliationStatus = async (
    affiliationId: string,
    status: 'approved' | 'rejected' | 'suspended'
  ) => {
    setAffiliationBusy(affiliationId);
    setAffiliationError('');
    const result = await updatePhysicianAffiliationStatus(affiliationId, status);
    setAffiliationBusy(null);
    if (!result.ok) {
      setAffiliationError(result.error || 'Affiliation status could not be updated.');
    }
  };

  const handleImpersonate = async (user: User) => {
    if (!canSwitchAccounts || impersonatingId) return;
    setActionError('');
    setSuccess('');
    const reason = window.prompt(
      `Reason for impersonating ${user.name}. This reason is written to the audit trail and the user is notified:`
    );
    if (!reason || reason.trim().length < 5) {
      setActionError('A written reason of at least 5 characters is required to impersonate a user.');
      return;
    }
    setImpersonatingId(user.id);
    const result = await impersonateUser(user.id, reason.trim());
    setImpersonatingId(null);
    if (!result.ok) {
      setActionError(result.error || 'Unable to start the impersonation session.');
    }
  };

  const copyMfaValue = async (field: 'secret' | 'link' | 'codes', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1500);
    } catch {
      setActionError('Clipboard access is blocked. Select and copy the value manually.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Users className="h-5 w-5 text-[#2589FF]" /> Users &amp; Impersonation
          </h2>
          <p className="text-xs text-slate-500">
            Create facility administrators, change staff email addresses, reset passwords and control access.
            {canSwitchAccounts && (
              <>
                {' '}Use <strong>Impersonate</strong> for audited access to another staff role&apos;s
                workspace. The Platform Super Administrator account cannot be impersonated.
              </>
            )}
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
          >
            <Plus className="h-3.5 w-3.5" /> Create admin
          </button>
        )}
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          {ACCESS_DENIED_MESSAGE}
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <TableSummaryCards
        cards={[
          {
            label: 'Total accounts',
            value: staffUsers.length,
            hint: 'Staff in scope',
            tone: 'brand'
          },
          {
            label: 'Active',
            value: staffUsers.filter((user) => user.status !== 'suspended').length,
            hint: 'Can sign in',
            tone: 'success'
          },
          {
            label: 'Suspended',
            value: staffUsers.filter((user) => user.status === 'suspended').length,
            hint: 'Access disabled',
            tone: 'danger'
          },
          {
            label: 'MFA enabled',
            value: staffUsers.filter((user) => user.mfaEnabled).length,
            hint: 'Two-factor protected',
            tone: 'info'
          }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search user, email, role, facility or phone…"
        filters={[
          {
            key: 'role',
            label: 'Staff role',
            value: roleFilter,
            onChange: setRoleFilter,
            options: [{ value: 'all', label: 'All roles' }, ...roleOptions]
          },
          {
            key: 'status',
            label: 'Account status',
            value: statusFilter,
            onChange: (value) => setStatusFilter(value as 'all' | 'active' | 'suspended'),
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' }
            ]
          }
        ]}
        resultCount={filteredStaff.length}
        resultLabel="staff account"
        onClear={() => {
          setSearch('');
          setRoleFilter('all');
          setStatusFilter('all');
        }}
      />

      {canDelete && (
        <BulkDeleteBar
          count={selection.selectedCount}
          noun="user"
          busy={bulkDeleting}
          onClear={selection.clear}
          onDelete={() => void bulkDeleteUsers()}
        />
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={selection.allSelected}
                      indeterminate={selection.someSelected}
                      onChange={selection.toggleAll}
                      label="Select all users on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">ID</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Facility</th>
                <th className="px-4 py-3 text-center font-semibold">MFA</th>
                <th className="px-4 py-3 text-right font-semibold">Status</th>
                <th className="sticky right-0 bg-slate-50 px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                    No staff accounts match the current search or filter.
                  </td>
                </tr>
              ) : (
                staffPagination.paged.map((user) => {
                  const tenant = tenantById.get(user.tenantId);
                  const isSelf = user.id === activeUser.id;
                  const platformAccount = ['super_admin', 'platform_support'].includes(user.role);
                  const rowCanManage = canManage && (isSuperAdmin || !platformAccount);
                  const rowSelectable =
                    !isSelf &&
                    user.role !== 'super_admin' &&
                    (isSuperAdmin || !platformAccount) &&
                    (isSuperAdmin || user.tenantId === activeUser.tenantId);
                  const canImpersonate =
                    canSwitchAccounts &&
                    !isSelf &&
                    user.status !== 'suspended' &&
                    user.role !== 'super_admin' &&
                    user.role !== 'platform_support' &&
                    !platformAccount;
                  return (
                    <tr
                      key={user.id}
                      className={`hover:bg-slate-50/70 ${
                        selection.selectedIds.has(user.id) ? 'bg-rose-50/40' : ''
                      }`}
                    >
                      {canDelete && (
                        <td className="px-4 py-3">
                          {rowSelectable && (
                            <SelectionCheckbox
                              checked={selection.selectedIds.has(user.id)}
                              onChange={() => selection.toggle(user.id)}
                              label={`Select user ${user.name}`}
                            />
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[11px] font-bold text-white">
                            {user.name
                              .split(' ')
                              .filter(Boolean)
                              .map((part) => part[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-bold text-slate-900">
                              <span className="truncate">{user.name}</span>
                              {isSelf && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-500">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-slate-500">{user.email}</div>
                            {user.phone && <div className="truncate text-[11px] text-slate-400">{user.phone}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-bold tabular-nums text-slate-700">
                          {user.role === 'patient' ? '-' : user.publicId || '-'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-800">{ROLE_LABELS[user.role] || user.role}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {user.licenseNumber || user.designation || 'Staff'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-700">{tenant?.name || currentTenant.name}</div>
                        <div className="text-[11px] font-mono text-slate-400">{tenant?.code || currentTenant.code}</div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                            user.mfaEnabled
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <ShieldCheck className="h-3 w-3" />
                          {user.mfaEnabled ? 'On' : 'Off'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={`inline-flex rounded-lg px-2 py-1 text-[10px] font-bold ${
                            user.status === 'suspended'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {user.status === 'suspended' ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="sticky right-0 bg-white px-4 py-3 text-right">
                        {rowCanManage ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {canImpersonate && (
                              <RowAction
                                variant="warning"
                                disabled={Boolean(impersonatingId)}
                                onClick={() => void handleImpersonate(user)}
                                title="Start an audited impersonation session"
                                icon={
                                  impersonatingId === user.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <UserCheck className="h-3 w-3" />
                                  )
                                }
                              >
                                Impersonate
                              </RowAction>
                            )}
                            <RowAction
                              variant="secondary"
                              onClick={() => openEdit(user)}
                              icon={<Pencil className="h-3 w-3" />}
                            >
                              Edit
                            </RowAction>
                            {!isSelf && (
                              <RowAction
                                variant={user.status === 'suspended' ? 'success' : 'danger'}
                                onClick={() => void handleToggleStatus(user)}
                              >
                                {user.status === 'suspended' ? 'Activate' : 'Suspend'}
                              </RowAction>
                            )}
                            {!isSelf && user.role !== 'super_admin' && (
                              <SuperAdminDeleteButton
                                onClick={() => {
                                  setDeleteTarget(user);
                                  setDeleteError('');
                                }}
                              />
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Read only</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={staffPagination.page}
          pageSize={staffPagination.pageSize}
          total={filteredStaff.length}
          onPageChange={staffPagination.setPage}
          onPageSizeChange={staffPagination.setPageSize}
        />
      </div>

      {canManage && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Link2 className="h-4 w-4 text-[#2589FF]" /> Secure Registration Links
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Generate a one-time invitation for a referring physician or patient. The link expires automatically and
              can be revoked at any time.
            </p>
          </div>

          {inviteError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
              {inviteError}
            </div>
          )}
          {inviteSuccess && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-semibold text-emerald-800">
              {inviteSuccess}
            </div>
          )}

          <form onSubmit={generateInvitation} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as 'patient' | 'physician')}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="physician">Referring physician</option>
              <option value="patient">Patient</option>
            </select>
            <input
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Invitee name"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
            />
            <input
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Email (optional)"
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900"
            />
            <input
              value={invitePhone}
              onChange={(e) => setInvitePhone(e.target.value)}
              placeholder="Phone (optional)"
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900"
            />
            <button
              type="submit"
              disabled={inviteBusy}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {inviteBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              Generate link
            </button>
          </form>

          {latestInviteUrl && (
            <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:flex-row sm:items-center">
              <input
                readOnly
                value={latestInviteUrl}
                className="min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 font-mono text-[11px] text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copyInvite(latestInviteUrl)}
                className="rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-800"
              >
                Copy link
              </button>
            </div>
          )}

          <TableToolbar
            search={inviteSearch}
            onSearchChange={setInviteSearch}
            placeholder="Search invitee, email, phone, status, creator or token…"
            resultCount={filteredInvitations.length}
            resultLabel="registration link"
            onClear={() => {
              setInviteSearch('');
              setInviteStatusFilter('all');
              setInviteRoleFilter('all');
              setInviteSort('newest');
            }}
            filters={[
              {
                key: 'invite-status',
                label: 'Filter registration links by status',
                value: inviteStatusFilter,
                onChange: (value: string) =>
                  setInviteStatusFilter(value as typeof inviteStatusFilter),
                options: [
                  { value: 'all', label: 'All statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'accepted', label: 'Accepted' },
                  { value: 'revoked', label: 'Revoked' },
                  { value: 'expired', label: 'Expired' }
                ]
              },
              {
                key: 'invite-role',
                label: 'Filter registration links by role',
                value: inviteRoleFilter,
                onChange: (value: string) => setInviteRoleFilter(value as typeof inviteRoleFilter),
                options: [
                  { value: 'all', label: 'All roles' },
                  { value: 'physician', label: 'Referring physician' },
                  { value: 'patient', label: 'Patient' }
                ]
              },
              {
                key: 'invite-sort',
                label: 'Sort registration links',
                value: inviteSort,
                onChange: (value: string) => setInviteSort(value as typeof inviteSort),
                options: [
                  { value: 'newest', label: 'Newest first' },
                  { value: 'oldest', label: 'Oldest first' },
                  { value: 'name_asc', label: 'Invitee name A–Z' },
                  { value: 'expiry_asc', label: 'Expiring soon' }
                ]
              }
            ]}
          />

          <div className="overflow-hidden rounded-xl border border-slate-200">
            {filteredInvitations.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-slate-400">
                {tenantInvitations.length === 0
                  ? 'No registration links generated yet.'
                  : 'No registration links match the current search or filters.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {invitationPagination.paged.map((invitation) => {
                  const url = `${window.location.origin}/?invite=${invitation.token}`;
                  const displayStatus = invitationDisplayStatus(invitation);
                  return (
                    <div key={invitation.id} className="flex flex-col gap-2 px-3 py-2.5 text-[11px] sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="font-bold text-slate-800">
                          {invitation.role === 'physician' ? 'Referring physician' : 'Patient'} · {invitation.inviteeName}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {displayStatus} · expires {new Date(invitation.expiresAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void copyInvite(url)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF]"
                        >
                          Copy
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => void revokeFacilityInvitation(invitation.id)}
                            className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <TablePagination
              page={invitationPagination.page}
              pageSize={invitationPagination.pageSize}
              total={filteredInvitations.length}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={invitationPagination.setPage}
              onPageSizeChange={invitationPagination.setPageSize}
            />
          </div>
        </div>
      )}

      {canManage && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-[#2589FF]" /> Referring Physician Network
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Approve a physician&apos;s facility affiliation before they can submit referrals and earn procedure-linked
              commissions.
            </p>
          </div>
          {affiliationError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
              {affiliationError}
            </div>
          )}
          <TableToolbar
            search={affiliationSearch}
            onSearchChange={setAffiliationSearch}
            placeholder="Search physician, physician ID, licence, specialty, email or phone…"
            resultCount={filteredAffiliations.length}
            resultLabel="referring physician"
            onClear={() => {
              setAffiliationSearch('');
              setAffiliationStatusFilter('all');
              setAffiliationSort('newest');
            }}
            filters={[
              {
                key: 'affiliation-status',
                label: 'Filter physician network by status',
                value: affiliationStatusFilter,
                onChange: (value: string) =>
                  setAffiliationStatusFilter(value as typeof affiliationStatusFilter),
                options: [
                  { value: 'all', label: 'All statuses' },
                  { value: 'approved', label: 'Approved' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'rejected', label: 'Rejected' },
                  { value: 'suspended', label: 'Suspended' }
                ]
              },
              {
                key: 'affiliation-sort',
                label: 'Sort referring physicians',
                value: affiliationSort,
                onChange: (value: string) => setAffiliationSort(value as typeof affiliationSort),
                options: [
                  { value: 'newest', label: 'Newest first' },
                  { value: 'oldest', label: 'Oldest first' },
                  { value: 'name_asc', label: 'Physician name A–Z' }
                ]
              }
            ]}
          />
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {filteredAffiliations.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-slate-400">
                {tenantAffiliations.length === 0
                  ? 'No referring physicians have requested affiliation yet.'
                  : 'No referring physicians match the current search or filters.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {affiliationPagination.paged.map((affiliation) => (
                  <div key={affiliation.id} className="flex flex-col gap-2 px-3 py-2.5 text-[11px] sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="font-bold text-slate-800">
                        {affiliation.physicianName}
                        {affiliation.physicianPublicId && (
                          <span className="ml-2 font-mono text-[10px] font-bold text-slate-400">
                            ID {affiliation.physicianPublicId}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {affiliation.licenseNumber || 'Licence pending'} · {affiliation.specialty} ·{' '}
                        {affiliation.physicianEmail}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-lg px-2 py-1 text-[9px] font-bold uppercase ${
                          affiliation.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : affiliation.status === 'pending'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {affiliation.status}
                      </span>
                      {affiliation.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={affiliationBusy === affiliation.id}
                          onClick={() => void setAffiliationStatus(affiliation.id, 'approved')}
                          className="rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
                        >
                          Approve
                        </button>
                      )}
                      {affiliation.status !== 'rejected' && (
                        <button
                          type="button"
                          disabled={affiliationBusy === affiliation.id}
                          onClick={() => void setAffiliationStatus(affiliation.id, 'rejected')}
                          className="rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <TablePagination
              page={affiliationPagination.page}
              pageSize={affiliationPagination.pageSize}
              total={filteredAffiliations.length}
              pageSizeOptions={[10, 25, 50, 100]}
              onPageChange={affiliationPagination.setPage}
              onPageSizeChange={affiliationPagination.setPageSize}
            />
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-rose-50 p-2 text-rose-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete user account?</h3>
                <p className="mt-1 text-[11px] text-slate-500">
                  {deleteTarget.name} ({deleteTarget.email}) will lose access immediately. Clinical, referral and
                  audit history remains available, but the account and its facility affiliation will be removed. This
                  action is restricted to administrators.
                </p>
              </div>
            </div>
            {deleteError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                {deleteError}
              </div>
            )}
            <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-no-confirm
                disabled={deleting}
                onClick={() => void confirmDeleteUser()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete account
              </button>
            </div>
          </div>
        </div>
      )}

      <LeftDrawer
        open={Boolean(form)}
        title={form ? (form.mode === 'create' ? 'Create Facility Admin' : 'Edit Account') : 'Account'}
        subtitle={
          form
            ? form.mode === 'create'
              ? 'Set the administrator email and a strong temporary password.'
              : 'Change the email address, role, status, password or multi-factor authentication for this account.'
            : undefined
        }
        onClose={() => setForm(null)}
      >
        {form && (
          <form onSubmit={submit} className="space-y-4">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full name</label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => update({ name: e.target.value })}
                    placeholder="e.g. Dr. Ama Mensah"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email address</label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      required
                      type="email"
                      value={form.email}
                      onChange={(e) => update({ email: e.target.value })}
                      placeholder="admin@facility.com"
                      className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                    />
                  </div>
                </div>

                {isSuperAdmin && form.mode === 'create' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Facility</label>
                    <select
                      value={form.tenantId}
                      onChange={(e) => {
                        const tenantId = e.target.value;
                        const tenant = tenantById.get(tenantId);
                        update({
                          tenantId,
                          branchId: tenant?.activeBranchId || tenant?.branches[0]?.id || 'br-main'
                        });
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                    >
                      {[currentTenant, ...tenants.filter((t) => t.id !== currentTenant.id)].map((tenant) => (
                        <option key={tenant.id} value={tenant.id}>
                          {tenant.name} ({tenant.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
                  <select
                    value={form.role}
                    disabled={editingSelf}
                    onChange={(e) => {
                      const role = e.target.value as UserRole | typeof CUSTOM_ROLE_OPTION;
                      update({
                        role,
                        designation:
                          role === CUSTOM_ROLE_OPTION
                            ? form.designation
                            : DEFAULT_DESIGNATIONS[role as UserRole] || form.designation
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    {!STAFF_ROLES.some((role) => role.value === form.role) &&
                      form.role !== CUSTOM_ROLE_OPTION && (
                        <option value={form.role}>
                          {ROLE_LABELS[form.role] || String(form.role).replace(/_/g, ' ')}
                        </option>
                      )}
                    {STAFF_ROLES.map((role) => (
                      <option key={role.value} value={role.value}>
                        {role.label}
                      </option>
                    ))}
                    {form.mode === 'create' && (
                      <option value={CUSTOM_ROLE_OPTION}>Add a custom role…</option>
                    )}
                  </select>
                  {form.mode === 'create' && form.role === CUSTOM_ROLE_OPTION && (
                    <div className="mt-2 space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-2.5">
                      <label className="block text-[10px] font-semibold text-sky-900">
                        Custom role name
                        <input
                          value={form.customRoleName}
                          onChange={(e) => update({ customRoleName: e.target.value })}
                          placeholder="e.g. Radiology Assistant"
                          className="mt-1 w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-900"
                        />
                      </label>
                      <label className="block text-[10px] font-semibold text-sky-900">
                        Inherit permissions from
                        <select
                          value={form.baseRole}
                          onChange={(e) => update({ baseRole: e.target.value as UserRole })}
                          className="mt-1 w-full rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-900"
                        >
                          {STAFF_ROLES.filter((role) => role.value !== 'org_admin').map((role) => (
                            <option key={role.value} value={role.value}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p className="text-[9px] text-sky-800">
                        The role starts with the selected role&apos;s permissions. You can adjust them later in
                        Access Control (RBAC).
                      </p>
                    </div>
                  )}
                  <p className="mt-1 text-[10px] text-slate-400">
                    {editingSelf
                      ? 'You cannot change your own role or suspend your own account.'
                      : form.role === CUSTOM_ROLE_OPTION
                      ? 'Custom roles use the permissions of the selected base role.'
                      : STAFF_ROLES.find((role) => role.value === form.role)?.description}
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Designation</label>
                  <input
                    value={form.designation}
                    onChange={(e) => update({ designation: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    value={form.phone}
                    onChange={(e) => update({ phone: e.target.value })}
                    placeholder="+233..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Facility</label>
                  <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
                    {selectedTenant.name}
                  </div>
                </div>

                {form.mode === 'edit' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Account status</label>
                    <select
                      value={form.status}
                      disabled={editingSelf}
                      onChange={(e) => update({ status: e.target.value as 'active' | 'suspended' })}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      <option value="active">Active</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <KeyRound className="h-3.5 w-3.5 text-[#2589FF]" />
                      {form.mode === 'create' ? 'Initial password' : 'Change password'}
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {form.mode === 'create'
                        ? 'The administrator will sign in with this password.'
                        : 'Leave blank to keep the current password.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const password = generatePassword();
                      update({ password, confirmPassword: password });
                      setShowPassword(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                  >
                    Generate strong password
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {form.mode === 'create' ? 'Password' : 'New password'}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required={form.mode === 'create'}
                        value={form.password}
                        onChange={(e) => update({ password: e.target.value })}
                        placeholder={form.mode === 'create' ? 'Minimum 12 characters' : 'Leave blank to keep'}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 pr-10 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-700">Confirm password</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={form.mode === 'create' || Boolean(form.password)}
                      value={form.confirmPassword}
                      onChange={(e) => update({ confirmPassword: e.target.value })}
                      placeholder="Repeat the password"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                    />
                  </div>
                </div>
                <p className="mt-2 text-[10px] text-slate-500">
                  12+ characters with uppercase, lowercase, a number and a symbol. Changing an email or password signs that user out of other devices.
                </p>
              </div>

              {form.mode === 'edit' && (
                <div
                  className={`rounded-2xl border p-4 ${
                    form.mfaEnabled
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : 'border-amber-200 bg-amber-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        {form.mfaEnabled ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                        ) : (
                          <ShieldOff className="h-3.5 w-3.5 text-amber-700" />
                        )}
                        Multi-factor authentication
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-600">
                        {form.mfaEnabled
                          ? 'MFA will be ON. This account must use an authenticator code at its next sign-in.'
                          : 'MFA is OFF. Turn it on to provision a fresh authenticator secret for this account.'}
                      </p>
                      {mfaStatusChanged && (
                        <p className="mt-1 text-[10px] font-semibold text-slate-700">
                          Saving will {form.mfaEnabled
                            ? 'generate a new authenticator secret and sign the user out of all other devices'
                            : 'remove the second factor and sign the user out of all other devices'}.
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.mfaEnabled}
                      aria-label="Toggle multi-factor authentication"
                      onClick={() => update({ mfaEnabled: !form.mfaEnabled })}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        form.mfaEnabled
                          ? 'border-emerald-300 bg-emerald-600'
                          : 'border-slate-300 bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                          form.mfaEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                      <span className="sr-only">{form.mfaEnabled ? 'On' : 'Off'}</span>
                    </button>
                  </div>
                  <div className="mt-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Current status: {form.mfaEnabled ? 'On' : 'Off'}
                  </div>
                </div>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setForm(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  {busy
                    ? 'Saving…'
                    : form.mode === 'create'
                    ? 'Create administrator'
                    : 'Save changes'}
                </button>
              </div>
            </form>
        )}
      </LeftDrawer>

      {mfaProvisioning && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="my-8 w-full max-w-lg rounded-2xl border border-emerald-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" /> MFA provisioned
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Set up {mfaProvisioning.userName} ({mfaProvisioning.userEmail}) in an authenticator app.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMfaProvisioning(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-5">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-900">
                This secret is shown once. Give it to the staff member privately. They must add it to their
                authenticator before their next sign-in.
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Authenticator secret
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyMfaValue('secret', mfaProvisioning.secret)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                  >
                    {copiedField === 'secret' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedField === 'secret' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="mt-1 break-all font-mono text-sm font-bold text-slate-900">
                  {mfaProvisioning.secret}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Setup link
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyMfaValue('link', mfaProvisioning.otpauthUrl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                  >
                    {copiedField === 'link' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedField === 'link' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="mt-1 break-all font-mono text-[10px] text-slate-600">
                  {mfaProvisioning.otpauthUrl}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    One-time recovery codes
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyMfaValue('codes', mfaProvisioning.recoveryCodes.join('\n'))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-[#2589FF] hover:text-[#2589FF]"
                  >
                    {copiedField === 'codes' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedField === 'codes' ? 'Copied' : 'Copy all'}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px] text-slate-800">
                  {mfaProvisioning.recoveryCodes.map((code) => (
                    <span key={code}>{code}</span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMfaProvisioning(null)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
