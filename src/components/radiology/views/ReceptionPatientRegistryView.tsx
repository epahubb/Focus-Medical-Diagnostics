import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  MapPin,
  Pencil,
  Phone,
  Search,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { RowAction } from '../../common/RowAction';
import { LeftDrawer } from '../../common/LeftDrawer';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import {
  BulkDeleteBar,
  SelectionCheckbox,
  useTableSelection
} from '../../common/TableSelection';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { superAdminDelete } from '../../../utils/superAdminDelete';
import { confirmMessage } from '../../../utils/confirmDialog';
import { findSimilarPhoneMatches } from '../../../utils/phoneSimilarity';
import type { Patient } from '../../../types';

const GHANA_REGIONS = [
  'Ahafo',
  'Ashanti',
  'Bono',
  'Bono East',
  'Central',
  'Eastern',
  'Greater Accra',
  'North East',
  'Northern',
  'Oti',
  'Savannah',
  'Upper East',
  'Upper West',
  'Volta',
  'Western',
  'Western North'
];

const PAGE_SIZE = 10;

const localDateKey = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const ReceptionPatientRegistryView: React.FC = () => {
  const {
    currentTenant,
    patients,
    addPatient,
    updatePatient,
    refreshBootstrap,
    authenticatedUser,
    currentUser
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canDelete = ['super_admin', 'org_admin'].includes(activeUser.role);
  const canEdit = roleHasPermission(activeUser.role, 'patient.edit', currentTenant.rolePermissions);
  const canView = roleHasPermission(activeUser.role, 'patient.view', currentTenant.rolePermissions);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [manualAge, setManualAge] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Female');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyRelationship, setEmergencyRelationship] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [duplicate, setDuplicate] = useState<Patient | null>(null);
  const [duplicateKind, setDuplicateKind] = useState<'identity' | 'phone' | null>(null);
  const [similarMatches, setSimilarMatches] = useState<Patient[]>([]);
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState<Patient | null>(null);
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [deletingPatientId, setDeletingPatientId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const calculatedAge = useMemo(() => {
    if (!dateOfBirth) return 0;
    const birth = new Date(dateOfBirth);
    if (Number.isNaN(birth.getTime())) return 0;
    const now = new Date();
    let age = now.getFullYear() - birth.getFullYear();
    const beforeBirthday =
      now.getMonth() < birth.getMonth() ||
      (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
    if (beforeBirthday) age -= 1;
    return Math.max(0, age);
  }, [dateOfBirth]);

  const effectiveAge = dateOfBirth
    ? calculatedAge
    : manualAge.trim()
    ? Number(manualAge)
    : 0;

  const tenantPatients = useMemo(
    () => patients.filter((patient) => patient.tenantId === currentTenant.id),
    [patients, currentTenant.id]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenantPatients
      .filter((patient) => {
        if (!term) return true;
        const name = [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(' ').toLowerCase();
        return (
          name.includes(term) ||
          (patient.publicId || '').toLowerCase().includes(term) ||
          patient.mrn.toLowerCase().includes(term) ||
          patient.phone.toLowerCase().includes(term) ||
          (patient.email || '').toLowerCase().includes(term) ||
          (patient.nationalId || '').toLowerCase().includes(term)
        );
      })
      .filter((patient) => {
        if (!dateFilter) return true;
        return localDateKey(patient.createdAt) === dateFilter;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [tenantPatients, search, dateFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selection = useTableSelection(paged);
  const currentMonth = localDateKey(new Date()).slice(0, 7);
  const newThisMonth = tenantPatients.filter((patient) => localDateKey(patient.createdAt).startsWith(currentMonth)).length;
  const verifiedCount = tenantPatients.filter(
    (patient) => patient.identityVerificationStatus === 'verified'
  ).length;
  const missingNationalId = tenantPatients.filter((patient) => !patient.nationalId?.trim()).length;

  useEffect(() => {
    setPage(1);
  }, [search, dateFilter]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const resetForm = () => {
    setEditing(null);
    setFirstName('');
    setMiddleName('');
    setLastName('');
    setDateOfBirth('');
    setManualAge('');
    setGender('Female');
    setPhone('');
    setEmail('');
    setNationalId('');
    setCity('');
    setRegion('');
    setEmergencyName('');
    setEmergencyRelationship('');
    setEmergencyPhone('');
    setError('');
    setDuplicate(null);
    setDuplicateKind(null);
    setSimilarMatches([]);
  };

  const openCreate = () => {
    resetForm();
    setSuccess('');
    setShowForm(true);
  };

  const openEdit = (patient: Patient) => {
    setEditing(patient);
    setFirstName(patient.firstName);
    setMiddleName(patient.middleName || '');
    setLastName(patient.lastName);
    setDateOfBirth(patient.dateOfBirth === 'Not Recorded' ? '' : patient.dateOfBirth);
    setManualAge(patient.age ? String(patient.age) : '');
    setGender(
      patient.gender === 'Male' || patient.gender === 'Female' || patient.gender === 'Other'
        ? patient.gender
        : 'Female'
    );
    setPhone(patient.phone);
    setEmail(patient.email?.endsWith('@patient.invalid') ? '' : patient.email || '');
    setNationalId(patient.nationalId || '');
    setCity(patient.city || '');
    setRegion(patient.region || '');
    setEmergencyName(patient.emergencyContact?.name || '');
    setEmergencyRelationship(patient.emergencyContact?.relationship || '');
    setEmergencyPhone(patient.emergencyContact?.phone || '');
    setError('');
    setDuplicate(null);
    setDuplicateKind(null);
    setSimilarMatches([]);
    setSuccess('');
    setShowForm(true);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /**
   * Identity duplicates (Ghana Card or exact name + date of birth) are hard
   * stops. Phone similarity is a soft stop: the receptionist can approve it
   * after seeing which existing patient already uses the number.
   */
  const findIdentityDuplicate = (): Patient | null => {
    return (
      tenantPatients.find((patient) => {
        if (editing && patient.id === editing.id) return false;
        if (
          nationalId.trim() &&
          patient.nationalId &&
          patient.nationalId.toLowerCase() === nationalId.trim().toLowerCase()
        ) {
          return true;
        }
        if (
          dateOfBirth &&
          patient.dateOfBirth === dateOfBirth &&
          patient.firstName.toLowerCase() === firstName.trim().toLowerCase() &&
          patient.lastName.toLowerCase() === lastName.trim().toLowerCase()
        ) {
          return true;
        }
        return false;
      }) || null
    );
  };

  const findPhoneDuplicates = (): Patient[] => {
    if (!phone.trim()) return [];
    return findSimilarPhoneMatches(phone, tenantPatients, editing?.id);
  };

  const persistPatient = async (allowSimilarPhone: boolean, saveAndAnother: boolean) => {
    setSaving(true);
    setError('');
    setSuccess('');

    const emergencyContact =
      emergencyName.trim() || emergencyPhone.trim()
        ? {
            name: emergencyName.trim() || 'Next of Kin',
            relationship: emergencyRelationship.trim() || 'Relative',
            phone: emergencyPhone.trim() || phone.trim()
          }
        : { name: '', relationship: '', phone: '' };

    const address = [city.trim(), region].filter(Boolean).join(', ');

    if (editing) {
      const result = await updatePatient({
        ...editing,
        firstName: firstName.trim(),
        middleName: middleName.trim() || undefined,
        lastName: lastName.trim(),
        dateOfBirth: dateOfBirth || 'Not Recorded',
        age: effectiveAge,
        gender,
        phone: phone.trim(),
        email: email.trim() || editing.email,
        nationalId: nationalId.trim(),
        city: city.trim(),
        region,
        address: address || editing.address,
        emergencyContact
      }, { allowSimilarPhone });
      setSaving(false);
      if (!result.ok) {
        if (result.code === 'similar_phone_number') {
          const serverMatches = Array.isArray(result.duplicates)
            ? (result.duplicates as Patient[])
            : [];
          const matches = serverMatches.length > 0 ? serverMatches : findPhoneDuplicates();
          setDuplicate(matches[0] || null);
          setDuplicateKind('phone');
          setSimilarMatches(matches);
        }
        setError(result.error || 'The patient could not be updated.');
        return;
      }
      setSuccess(`Patient ${editing.mrn} updated successfully.`);
      setShowForm(false);
      resetForm();
      return;
    }

    try {
      const created = await addPatient(
        {
          firstName: firstName.trim(),
          middleName: middleName.trim() || undefined,
          lastName: lastName.trim(),
          dateOfBirth: dateOfBirth || 'Not Recorded',
          age: effectiveAge,
          gender,
          phone: phone.trim(),
          email:
            email.trim() ||
            `${firstName.trim().toLowerCase()}.${lastName.trim().toLowerCase()}.${Date.now()}@patient.invalid`,
          nationalId: nationalId.trim(),
          address,
          city: city.trim(),
          region,
          bloodGroup: 'Unknown',
          genotype: 'Not Recorded',
          allergies: [],
          emergencyContact,
          identityVerificationStatus: 'unverified'
        },
        { allowSimilarPhone }
      );

      setSuccess(`Patient registered successfully. Patient ID: ${created.mrn}`);
      setDuplicate(null);
      setDuplicateKind(null);
      setSimilarMatches([]);
      if (saveAndAnother) {
        resetForm();
        setShowForm(true);
      } else {
        setShowForm(false);
        resetForm();
      }
    } catch (caught) {
      const code = (caught as { code?: string } | null)?.code;
      if (code === 'similar_phone_number') {
        const serverMatches = (caught as { duplicates?: Patient[] } | null)?.duplicates;
        const matches =
          Array.isArray(serverMatches) && serverMatches.length > 0
            ? serverMatches
            : findPhoneDuplicates();
        setDuplicate(matches[0] || null);
        setDuplicateKind('phone');
        setSimilarMatches(matches);
        setError(
          caught instanceof Error
            ? caught.message
            : 'A similar phone number is already registered. Confirm before continuing.'
        );
      } else {
        setError(
          caught instanceof Error
            ? caught.message
            : 'The patient could not be saved. No medical record number was issued.'
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const submit = async (saveAndAnother: boolean) => {
    setError('');
    setSuccess('');
    setDuplicate(null);
    setDuplicateKind(null);
    setSimilarMatches([]);
    if (!firstName.trim() || !lastName.trim()) {
      setError('First name and last name are required.');
      return;
    }
    if (!phone.trim()) {
      setError('Phone number is required.');
      return;
    }
    if (!city.trim()) {
      setError('City is required.');
      return;
    }
    if (!dateOfBirth && !manualAge.trim()) {
      setError('Enter the date of birth or the patient’s age.');
      return;
    }
    if (
      !dateOfBirth &&
      (!Number.isInteger(Number(manualAge)) || Number(manualAge) < 0 || Number(manualAge) > 120)
    ) {
      setError('Age must be a whole number between 0 and 120.');
      return;
    }

    const identityDuplicate = findIdentityDuplicate();
    if (identityDuplicate) {
      setDuplicate(identityDuplicate);
      setDuplicateKind('identity');
      setSimilarMatches([]);
      return;
    }

    const phoneMatches = findPhoneDuplicates();
    if (phoneMatches.length > 0) {
      setDuplicate(phoneMatches[0]);
      setDuplicateKind('phone');
      setSimilarMatches(phoneMatches);
      return;
    }

    await persistPatient(false, saveAndAnother);
  };

  const approveSimilarPhoneAndRegister = async (saveAndAnother: boolean) => {
    setError('');
    setSuccess('');
    await persistPatient(true, saveAndAnother);
  };

  const removePatient = async (patient: Patient) => {
    const proceed = await confirmMessage({
      title: 'Delete patient record?',
      message: `Delete ${patient.firstName} ${patient.lastName} (${patient.mrn})? The record will first be checked for linked clinical and billing data.`,
      tone: 'danger',
      confirmLabel: 'Continue'
    });
    if (!proceed) return;

    setDeletingPatientId(patient.id);
    setError('');
    setSuccess('');

    const dryRun = await superAdminDelete(
      `/api/patients/${encodeURIComponent(patient.id)}?dryRun=1`
    );
    if (!dryRun.ok) {
      setDeletingPatientId(null);
      setError(dryRun.error || 'The patient record could not be checked.');
      return;
    }

    const records = dryRun.details?.records || [];
    const linkedTotal = dryRun.details?.total || 0;
    if (linkedTotal > 0) {
      const summary = records
        .map((record) => `${record.count} ${record.label}`)
        .join(', ');
      const confirmed = await confirmMessage({
        title: 'Patient has linked records',
        message: `This patient is connected to ${summary}. Deleting the patient will permanently remove the patient and all linked clinical, appointment, referral and billing data. This cannot be undone. Are you sure you want to delete the entire record?`,
        tone: 'warning',
        confirmLabel: 'Delete entire record',
        cancelLabel: 'Cancel'
      });
      if (!confirmed) {
        setDeletingPatientId(null);
        return;
      }
    }

    const result = await superAdminDelete(
      `/api/patients/${encodeURIComponent(patient.id)}${linkedTotal > 0 ? '?deleteAll=1' : ''}`
    );
    setDeletingPatientId(null);
    if (!result.ok) {
      setError(result.error || 'The patient could not be deleted.');
      return;
    }
    await refreshBootstrap();
    setSuccess(`${patient.firstName} ${patient.lastName} was deleted.`);
  };

  const bulkDeletePatients = async () => {
    const ids = [...selection.selectedIds];
    if (ids.length === 0) return;

    const proceed = await confirmMessage({
      title: 'Delete selected patients?',
      message: `Check and delete ${ids.length} selected patient${ids.length === 1 ? '' : 's'}? Patients linked to clinical or billing records will require a second confirmation.`,
      tone: 'danger',
      confirmLabel: 'Continue'
    });
    if (!proceed) return;

    setBulkDeleting(true);
    setError('');
    setSuccess('');

    const withHistory: string[] = [];
    const withoutHistory: string[] = [];
    let firstError = '';

    for (const id of ids) {
      const dryRun = await superAdminDelete(`/api/patients/${encodeURIComponent(id)}?dryRun=1`);
      if (!dryRun.ok) {
        if (!firstError) firstError = dryRun.error || 'One patient could not be checked.';
        continue;
      }
      if ((dryRun.details?.total || 0) > 0) withHistory.push(id);
      else withoutHistory.push(id);
    }

    if (withHistory.length > 0) {
      const confirmed = await confirmMessage({
        title: 'Linked patient records found',
        message: `${withHistory.length} selected patient${withHistory.length === 1 ? '' : 's'} are connected to clinical or billing records. Deleting them will permanently remove each patient and all linked data. This cannot be undone. Are you sure you want to delete the entire record${withHistory.length === 1 ? '' : 's'}?`,
        tone: 'warning',
        confirmLabel: withHistory.length === 1 ? 'Delete entire record' : 'Delete entire records',
        cancelLabel: 'Cancel'
      });
      if (!confirmed) {
        setBulkDeleting(false);
        return;
      }
    }

    let deleted = 0;
    for (const id of withoutHistory) {
      const result = await superAdminDelete(`/api/patients/${encodeURIComponent(id)}`);
      if (result.ok) deleted += 1;
      else if (!firstError) firstError = result.error || 'One patient could not be deleted.';
    }
    for (const id of withHistory) {
      const result = await superAdminDelete(`/api/patients/${encodeURIComponent(id)}?deleteAll=1`);
      if (result.ok) deleted += 1;
      else if (!firstError) firstError = result.error || 'One patient could not be deleted.';
    }

    setBulkDeleting(false);
    selection.clear();
    await refreshBootstrap();
    if (deleted > 0) setSuccess(`Deleted ${deleted} patient(s).`);
    if (firstError) setError(firstError);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Patient Registration</h2>
          <p className="text-xs text-slate-500">
            {activeUser.role === 'receptionist'
              ? `Personal reception desk for ${activeUser.name}. You only see patients and requests you registered.`
              : "Register new patients and manage the facility's patient registry."}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 self-start rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600"
        >
          <UserPlus className="h-3.5 w-3.5" /> Register New Patient
        </button>
      </div>

      {success && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {duplicate && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="font-bold">
                {duplicateKind === 'phone'
                  ? 'Similar phone number already registered'
                  : 'Possible duplicate patient'}
              </div>
              <div className="mt-1">
                {duplicateKind === 'phone' ? (
                  <>
                    This phone number is similar to an existing patient record. Confirm that this is a
                    different person before registering. Existing record:{' '}
                    <strong>
                      {duplicate.firstName} {duplicate.middleName || ''} {duplicate.lastName}
                    </strong>{' '}
                    ({duplicate.mrn}, {duplicate.phone}).
                  </>
                ) : (
                  <>
                    A matching patient already exists:{' '}
                    <strong>
                      {duplicate.firstName} {duplicate.middleName || ''} {duplicate.lastName}
                    </strong>{' '}
                    ({duplicate.mrn}, {duplicate.phone}).
                  </>
                )}
              </div>

              {duplicateKind === 'phone' && similarMatches.length > 1 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px]">
                  {similarMatches.slice(0, 5).map((match) => (
                    <li key={match.id}>
                      {match.firstName} {match.lastName} ({match.mrn}, {match.phone})
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setViewing(duplicate)}
                  className="rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-800"
                >
                  View existing patient
                </button>
                {duplicateKind === 'phone' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void approveSimilarPhoneAndRegister(false)}
                    className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {saving ? 'Registering…' : 'Approve & register anyway'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDuplicate(null);
                    setDuplicateKind(null);
                    setSimilarMatches([]);
                    setError('');
                  }}
                  className="rounded-lg border border-amber-300 px-3 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                >
                  Change details
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <LeftDrawer
        open={showForm}
        title={editing ? 'Edit Patient' : 'Register New Patient'}
        subtitle={
          editing ? `Update demographics for ${editing.mrn}.` : 'Fields marked with * are required.'
        }
        onClose={() => {
          setShowForm(false);
          resetForm();
        }}
      >
        <div className="space-y-4">
          <section className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Personal information</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">First name *</label>
                <input value={firstName} onChange={(e) => setFirstName(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Middle name</label>
                <input value={middleName} onChange={(e) => setMiddleName(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Last name *</label>
                <input value={lastName} onChange={(e) => setLastName(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Date of birth (optional)</label>
                <input type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} max={localDateKey(new Date())} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none" />
                <p className="mt-1 text-[10px] text-slate-400">Leave blank if the date of birth is unknown.</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Age *</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={dateOfBirth ? String(calculatedAge) : manualAge}
                  readOnly={Boolean(dateOfBirth)}
                  onChange={(e) => setManualAge(e.target.value)}
                  placeholder="e.g. 34"
                  className={`w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none ${
                    dateOfBirth ? 'bg-slate-50 text-slate-700' : 'bg-white'
                  }`}
                />
                <p className="mt-1 text-[10px] text-slate-400">
                  {dateOfBirth ? 'Calculated from date of birth.' : 'Enter age directly when the date of birth is unknown.'}
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Gender</label>
                <select value={gender} onChange={(e) => setGender(e.target.value as typeof gender)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
          </section>

          <section className="space-y-3 border-t border-slate-100 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Contact &amp; identification</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Phone number *</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+233 24 000 0000" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email address (optional)</label>
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="patient@example.com" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Ghana Card / National ID</label>
                <input value={nationalId} onChange={(e) => setNationalId(e.target.value)} placeholder="GHA-..." className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">City *</label>
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Accra" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Region (optional)</label>
                <select value={region} onChange={(e) => setRegion(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none">
                  <option value="">Not specified</option>
                  {GHANA_REGIONS.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Emergency contact (optional)</label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input value={emergencyName} onChange={(e) => setEmergencyName(e.target.value)} placeholder="Name" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
                  <input value={emergencyRelationship} onChange={(e) => setEmergencyRelationship(e.target.value)} placeholder="Relationship" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
                  <input value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} placeholder="Phone" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none" />
                </div>
              </div>
            </div>
          </section>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => { setShowForm(false); resetForm(); }} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            {!editing && (
              <button type="button" disabled={saving} onClick={() => submit(true)} className="rounded-xl border border-[#2589FF] bg-white px-4 py-2 text-xs font-bold text-[#2589FF] hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60">
                Save &amp; Register Another
              </button>
            )}
            <button type="button" disabled={saving} onClick={() => submit(false)} className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-60">
              <CheckCircle2 className="h-3.5 w-3.5" /> {saving ? 'Saving…' : editing ? 'Save Changes' : 'Save Patient'}
            </button>
          </div>
        </div>
      </LeftDrawer>

      <TableSummaryCards
        cards={[
          { label: 'Registered patients', value: tenantPatients.length, hint: 'Active facility registry', tone: 'brand' },
          { label: 'New this month', value: newThisMonth, hint: 'Registrations this month', tone: 'info' },
          { label: 'Identity verified', value: verifiedCount, hint: 'Ghana Card or national ID', tone: 'success' },
          { label: 'Missing national ID', value: missingNationalId, hint: 'Needs follow-up', tone: missingNationalId > 0 ? 'warning' : 'neutral' }
        ]}
      />

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, Patient ID, phone or Ghana Card…"
              className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#2589FF] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-[#2589FF] focus:outline-none"
              aria-label="Filter by registration date"
            />
            {dateFilter && (
              <button type="button" onClick={() => setDateFilter('')} className="text-[10px] font-bold text-slate-500 hover:text-slate-800">
                Clear
              </button>
            )}
          </div>
          <span className="text-[11px] font-semibold text-slate-500">{filtered.length} patient(s)</span>
        </div>
      </div>

      {canDelete && (
        <BulkDeleteBar
          count={selection.selectedCount}
          noun="patient"
          busy={bulkDeleting}
          confirmLocally
          onClear={selection.clear}
          onDelete={() => void bulkDeletePatients()}
        />
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                {canDelete && (
                  <th className="w-10 px-4 py-3">
                    <SelectionCheckbox
                      checked={selection.allSelected}
                      indeterminate={selection.someSelected}
                      onChange={selection.toggleAll}
                      label="Select all patients on this page"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">Patient ID (6-digit)</th>
                <th className="px-4 py-3 font-semibold">Patient Name</th>
                <th className="px-4 py-3 font-semibold">Gender</th>
                <th className="px-4 py-3 text-right font-semibold">Age</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Date Registered</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={canDelete ? 8 : 7} className="px-4 py-10 text-center text-slate-400">
                    No patients match the current search or registration-date filter.
                  </td>
                </tr>
              ) : (
                paged.map((patient) => (
                  <tr
                    key={patient.id}
                    className={`hover:bg-slate-50/70 ${
                      selection.selectedIds.has(patient.id) ? 'bg-rose-50/40' : ''
                    }`}
                  >
                    {canDelete && (
                      <td className="px-4 py-3">
                        <SelectionCheckbox
                          checked={selection.selectedIds.has(patient.id)}
                          onChange={() => selection.toggle(patient.id)}
                          label={`Select patient ${patient.mrn}`}
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold tabular-nums text-slate-900">
                        {patient.publicId || '—'}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">{patient.mrn}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">
                        {patient.firstName} {patient.middleName || ''} {patient.lastName}
                      </div>
                      {patient.nationalId && <div className="font-mono text-[10px] text-slate-400">{patient.nationalId}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{patient.gender}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700">{patient.age}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{patient.phone}</td>
                    <td className="px-4 py-3 text-slate-500">{new Date(patient.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {canView && (
                          <RowAction icon={<Eye className="h-3 w-3" />} onClick={() => setViewing(patient)}>
                            View profile
                          </RowAction>
                        )}
                        {canEdit && (
                          <RowAction icon={<Pencil className="h-3 w-3" />} onClick={() => openEdit(patient)}>
                            Edit
                          </RowAction>
                        )}
                        <SuperAdminDeleteButton
                          confirmLocally
                          disabled={deletingPatientId === patient.id}
                          onClick={() => void removePatient(patient)}
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Page {page} of {pageCount} · {filtered.length} record(s)
          </span>
          <div className="flex items-center gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((prev) => Math.max(1, prev - 1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40">
              <ChevronLeft className="h-3 w-3" /> Previous
            </button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((prev) => Math.min(pageCount, prev + 1))} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-bold text-slate-600 disabled:opacity-40">
              Next <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {viewing && (
        <LeftDrawer
          open
          title={`${viewing.firstName} ${viewing.middleName || ''} ${viewing.lastName}`.trim()}
          subtitle={`${viewing.mrn} · Registered ${new Date(viewing.createdAt).toLocaleString()}`}
          onClose={() => setViewing(null)}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              ['Gender', viewing.gender],
              ['Age', `${viewing.age} years`],
              ['Date of birth', viewing.dateOfBirth],
              ['Phone', viewing.phone],
              [
                'Email',
                viewing.email && !viewing.email.endsWith('@patient.invalid')
                  ? viewing.email
                  : 'Not provided'
              ],
              ['Ghana Card / National ID', viewing.nationalId || 'Not provided'],
              ['City', viewing.city || 'Not recorded'],
              ['Region', viewing.region || 'Not recorded'],
              ['Address', viewing.address || 'Not recorded'],
              ['Emergency contact', viewing.emergencyContact?.name ? `${viewing.emergencyContact.name} (${viewing.emergencyContact.relationship || 'Contact'}) · ${viewing.emergencyContact.phone}` : 'Not provided'],
              ['Identity status', viewing.identityVerificationStatus || 'unverified']
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="text-[10px] font-bold uppercase text-slate-400">{label}</div>
                <div className="mt-1 text-xs font-semibold text-slate-800 dark:text-slate-100">{value}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end border-t border-slate-100 pt-4 dark:border-slate-800">
            {canEdit && (
              <button type="button" onClick={() => { const patient = viewing; setViewing(null); openEdit(patient); }} className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600">
                <Pencil className="h-3.5 w-3.5" /> Edit patient
              </button>
            )}
          </div>
        </LeftDrawer>
      )}
    </div>
  );
};
