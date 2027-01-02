import React, { useMemo, useState } from 'react';
import { CheckCircle2, FilePlus2, UserCheck } from 'lucide-react';
import type { RadiologyNavMenu } from '../../../types/radiology';
import type { Patient, RadiologyExamItem, RadiologyOrder } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { ReceptionDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { ReceptionPatientRegistryView } from './ReceptionPatientRegistryView';
import { ReceptionServiceRequestsView } from './ReceptionServiceRequestsView';
import { IncomingPhysicianRequestsView } from './IncomingPhysicianRequestsView';
import { StudyAssignmentView } from './StudyAssignmentView';
import { UploadedReportsView } from './UploadedReportsView';
import { RadiologistReportHistory } from './RadiologistReportHistory';
import { WebsiteCallbackRequestsView } from './WebsiteCallbackRequestsView';
import { LaboratoryRecordsView } from '../../laboratory/views/LaboratoryRecordsView';
import { FinanceOperationsViews } from './FinanceOperationsViews';
import { RadFinanceViews } from './RadFinanceViews';
import { TableToolbar } from '../../common/TableToolbar';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { SuperAdminDeleteButton } from '../../common/SuperAdminDeleteButton';
import { isWithinDateRange } from '../../../utils/dateRange';

interface AppointmentTableProps {
  menu: RadiologyNavMenu;
  orders: RadiologyOrder[];
  patients: Patient[];
  exams: RadiologyExamItem[];
  onCheckIn: (orderId: string) => void;
  onNewRequest: () => void;
  onDeleteOrder: (orderId: string) => void;
}

const ReceptionAppointmentTable: React.FC<AppointmentTableProps> = ({
  menu,
  orders,
  patients,
  exams,
  onCheckIn,
  onNewRequest,
  onDeleteOrder
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const baseOrders = useMemo(
    () =>
      menu === 'rec_checkins'
        ? orders.filter((order) => order.status === 'scheduled' || order.status === 'checked_in')
        : orders,
    [menu, orders]
  );

  const modalityOptions = useMemo(
    () => Array.from(new Set(baseOrders.map((order) => order.modality))).sort(),
    [baseOrders]
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return baseOrders.filter((order) => {
      if (!isWithinDateRange(order.scheduledDate || order.createdAt, dateFrom, dateTo)) return false;
      if (statusFilter !== 'all' && order.status !== statusFilter) return false;
      if (modalityFilter !== 'all' && order.modality !== modalityFilter) return false;
      if (!term) return true;
      const patient = patients.find((item) => item.id === order.patientId);
      return [
        order.accessionNumber,
        order.examName,
        order.modality,
        order.referringDoctor,
        patient?.firstName,
        patient?.lastName,
        patient?.mrn,
        patient?.phone
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [baseOrders, search, statusFilter, modalityFilter, dateFrom, dateTo, patients]);

  const pagination = useTablePagination(filtered, 10);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setModalityFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const scheduledCount = baseOrders.filter((order) => order.status === 'scheduled').length;
  const checkedInCount = baseOrders.filter((order) => order.status === 'checked_in').length;
  const completedCount = baseOrders.filter(
    (order) => order.status === 'acquired' || order.status === 'reported' || order.status === 'verified'
  ).length;
  const statCount = baseOrders.filter((order) => order.priority === 'stat' && order.status !== 'verified').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'rec_checkins' ? 'Patient Arrival Check-Ins' : 'Imaging Appointments & Modality Schedule'}
          </h2>
          <p className="text-xs text-slate-500">
            Check in arriving patients to flag their study READY on the Radiographer / Sonographer Modality Worklist.
          </p>
        </div>
        <RowAction
          variant="primary"
          icon={<FilePlus2 className="h-3.5 w-3.5" />}
          onClick={onNewRequest}
          className="self-start px-4 py-2 text-xs"
        >
          New Request
        </RowAction>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Appointments', value: baseOrders.length, hint: 'In this schedule', tone: 'brand' },
          { label: 'Awaiting check-in', value: scheduledCount, hint: 'Not yet arrived', tone: 'warning' },
          { label: 'Checked in', value: checkedInCount, hint: 'Ready for modality worklist', tone: 'success' },
          {
            label: 'Completed studies',
            value: completedCount,
            hint: statCount > 0 ? `${statCount} STAT still open` : 'Acquired or reported',
            tone: statCount > 0 ? 'danger' : 'neutral'
          }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search accession, patient, MRN, phone or examination…"
        resultCount={filtered.length}
        resultLabel="appointment"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={clearFilters}
        filters={[
          {
            key: 'status',
            label: 'Filter by status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'scheduled', label: 'Scheduled' },
              { value: 'checked_in', label: 'Checked in' },
              { value: 'acquired', label: 'Acquired' },
              { value: 'reported', label: 'Reported' },
              { value: 'verified', label: 'Verified' }
            ]
          },
          {
            key: 'modality',
            label: 'Filter by modality',
            value: modalityFilter,
            onChange: setModalityFilter,
            options: [
              { value: 'all', label: 'All modalities' },
              ...modalityOptions.map((modality) => ({ value: modality, label: modality }))
            ]
          }
        ]}
      />

      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Accession</th>
                <th className="px-4 py-3 font-semibold">Patient</th>
                <th className="px-4 py-3 font-semibold">Examination &amp; Prep</th>
                <th className="px-4 py-3 font-semibold">Scheduled Slot</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    {baseOrders.length === 0
                      ? menu === 'rec_checkins'
                        ? 'No scheduled or checked-in imaging patients in queue.'
                        : 'No imaging appointments scheduled yet for this facility.'
                      : 'No appointments match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                pagination.paged.map((order) => {
                  const patient = patients.find((item) => item.id === order.patientId);
                  const exam = exams.find((item) => item.id === order.examId);
                  return (
                    <tr key={order.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        {order.accessionNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {patient?.mrn || 'No MRN'} · {patient?.phone || 'No phone'}
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-semibold text-slate-800">
                          <span className="mr-1 font-mono text-[#2589FF]">{order.modality}</span> · {order.examName}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {exam?.preparationNotes || 'Standard protocol'}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {new Date(order.scheduledDate).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-semibold capitalize">
                        <span
                          className={
                            order.status === 'checked_in'
                              ? 'text-emerald-700'
                              : order.status === 'scheduled'
                                ? 'text-amber-700'
                                : 'text-[#2589FF]'
                          }
                        >
                          {order.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.status === 'scheduled' ? (
                            <RowAction
                              variant="primary"
                              icon={<UserCheck className="h-3 w-3" />}
                              onClick={() => onCheckIn(order.id)}
                            >
                              Check in
                            </RowAction>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" /> On worklist
                            </span>
                          )}
                          <SuperAdminDeleteButton
                            title="Delete this appointment / imaging request permanently"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Delete appointment ${order.accessionNumber}? This cannot be undone.`
                                )
                              ) {
                                onDeleteOrder(order.id);
                              }
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filtered.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

export const RadReceptionViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, patients, radiologyOrders, deleteRadiologyOrder } = useApp();
  const { examCatalogue, checkInRadiologyPatient, setActiveMenu } = useRadiology();

  const tenantOrders = radiologyOrders.filter((order) => order.tenantId === currentTenant.id);

  if (menu === 'rec_website_requests') {
    return <WebsiteCallbackRequestsView />;
  }
  if (menu === 'rec_assignment') {
    return (
      <StudyAssignmentView
        title="Study Assignment"
        description="Assign imaging studies to the appropriate reporting radiologist or sonographer."
      />
    );
  }
  if (menu === 'rec_uploaded_reports') {
    return (
      <UploadedReportsView
        title="Uploaded Reports"
        description="Download signed reports uploaded by reporting clinicians for your patients."
      />
    );
  }
  if (menu === 'rec_lab_reports') {
    return <LaboratoryRecordsView menu="clin_reports" searchQuery={searchQuery} />;
  }
  if (menu === 'rad_history') {
    return (
      <RadiologistReportHistory
        title="Report History"
        description="Signed radiology reports available for viewing and printing."
      />
    );
  }
  if (menu === 'rec_notifications') {
    return <PortalNotificationsView title="Reception Notifications" />;
  }
  if (menu === 'rec_profile') {
    return <PortalProfileView title="Reception Profile" />;
  }

  if (menu === 'rec_dashboard') {
    return <ReceptionDashboardView />;
  }

  if (menu === 'rec_invoices') {
    return (
      <RadFinanceViews menu="fin_invoices" searchQuery={searchQuery} />
    );
  }

  if (menu === 'rec_register' || menu === 'rec_patients') {
    return <ReceptionPatientRegistryView />;
  }

  if (menu === 'rec_requests') {
    return <ReceptionServiceRequestsView initialSearch={searchQuery} />;
  }
  if (menu === 'rec_physician_requests') {
    return <IncomingPhysicianRequestsView />;
  }

  if (
    menu === 'cash_pending' ||
    menu === 'cash_received' ||
    menu === 'cash_history' ||
    menu === 'cash_receipts' ||
    menu === 'cash_drawer'
  ) {
    return <FinanceOperationsViews menu={menu} />;
  }

  return (
    <ReceptionAppointmentTable
      menu={menu}
      orders={tenantOrders}
      patients={patients}
      exams={examCatalogue}
      onCheckIn={checkInRadiologyPatient}
      onNewRequest={() => setActiveMenu('rec_requests')}
      onDeleteOrder={(orderId) => {
        void deleteRadiologyOrder(orderId, 'Deleted from the appointment schedule.');
      }}
    />
  );
};
