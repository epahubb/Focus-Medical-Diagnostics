import React, { useState, useEffect } from 'react';
import {
  CalendarClock,
  History,
  FileText,
  MonitorPlay,
  CreditCard,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { Invoice, RadiologyOrder } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { DiagnosticImageReportModal } from '../../dicom/DiagnosticImageReportModal';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RichText } from '../../common/RichText';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { RowAction } from '../../common/RowAction';
import { FinancialDocumentPrintModal } from '../../common/FinancialDocumentPrintModal';
import { TableToolbar } from '../../common/TableToolbar';
import { isWithinDateRange } from '../../../utils/dateRange';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { PaystackCheckoutModal } from '../../common/PaystackCheckoutModal';
import { HubtelCheckoutModal } from '../../common/HubtelCheckoutModal';

interface Props {
  menu: RadiologyNavMenu;
}

export const RadPatientViews: React.FC<Props> = ({ menu }) => {
  const { currentTenant, authenticatedUser, patients, radiologyOrders, invoices } = useApp();
  const {
    examCatalogue,
    activeBranchId,
    selectedViewerOrderId,
    setSelectedViewerOrderId,
    setActiveMenu,
    pushToast
  } = useRadiology();

  const tenantPatients = patients.filter((p) => p.tenantId === currentTenant.id);
  const isLockedPatient = authenticatedUser?.role === 'patient';
  const matchedOwnPatient = isLockedPatient
    ? tenantPatients.find(
        (p) =>
          p.id === authenticatedUser?.patientId ||
          (authenticatedUser?.email &&
            p.email &&
            p.email.toLowerCase() === authenticatedUser.email.toLowerCase())
      )
    : undefined;

  const [activePatientId, setActivePatientId] = useState<string>(matchedOwnPatient?.id || tenantPatients[0]?.id || '');

  useEffect(() => {
    if (matchedOwnPatient) {
      setActivePatientId(matchedOwnPatient.id);
      return;
    }
    setActivePatientId((prev) =>
      tenantPatients.some((p) => p.id === prev) ? prev : (tenantPatients[0]?.id || '')
    );
  }, [currentTenant.id, tenantPatients.length, matchedOwnPatient?.id]);

  const activePatient = matchedOwnPatient || tenantPatients.find((p) => p.id === activePatientId) || tenantPatients[0];

  const myOrders = radiologyOrders.filter(
    (o) => o.tenantId === currentTenant.id && o.patientId === activePatient?.id
  );
  const myInvoices = invoices.filter(
    (inv) =>
      inv.tenantId === currentTenant.id &&
      inv.patientId === activePatient?.id &&
      inv.items.some((i) => i.module === 'radiology')
  );

  const [printOrder, setPrintOrder] = useState<RadiologyOrder | null>(null);
  const [paystackInvoice, setPaystackInvoice] = useState<Invoice | null>(null);
  const [hubtelInvoice, setHubtelInvoice] = useState<Invoice | null>(null);
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('all');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [paymentSearch, setPaymentSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [paymentDateFrom, setPaymentDateFrom] = useState('');
  const [paymentDateTo, setPaymentDateTo] = useState('');

  const filteredMyOrders = myOrders.filter((order) => {
    if (
      !isWithinDateRange(
        order.acquiredAt || order.scheduledDate || order.createdAt,
        historyDateFrom,
        historyDateTo
      )
    ) {
      return false;
    }
    if (historyStatus !== 'all' && order.status !== historyStatus) return false;
    const term = historySearch.trim().toLowerCase();
    if (!term) return true;
    return [
      order.accessionNumber,
      order.examName,
      order.modality,
      order.referringDoctor,
      order.status.replace('_', ' '),
      new Date(order.scheduledDate).toLocaleDateString()
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term);
  });

  const orderPagination = useTablePagination(filteredMyOrders, 10);

  const filteredMyInvoices = myInvoices.filter((invoice) => {
    if (!isWithinDateRange(invoice.createdAt, paymentDateFrom, paymentDateTo)) return false;
    if (paymentStatus !== 'all' && invoice.status !== paymentStatus) return false;
    const term = paymentSearch.trim().toLowerCase();
    if (!term) return true;
    return [
      invoice.invoiceNumber,
      invoice.status,
      invoice.total.toFixed(2),
      invoice.amountPaid.toFixed(2),
      invoice.balance.toFixed(2),
      ...invoice.items.map((item) => item.description)
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term);
  });

  const invoicePagination = useTablePagination(filteredMyInvoices, 10);

  const patientSelectorHeader = (title: string, subtitle: string) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 p-4">
      <div>
        <h1 className="text-lg font-bold text-slate-900 tracking-tight">{title}</h1>
        <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <span className="text-slate-500 font-medium">Patient Account:</span>
        {isLockedPatient ? (
          <div className="bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900">
            {activePatient ? `${activePatient.firstName} ${activePatient.lastName} (${activePatient.mrn})` : authenticatedUser?.name}
          </div>
        ) : (
          <select
            value={activePatient?.id || ''}
            onChange={(e) => setActivePatientId(e.target.value)}
            className="bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900"
          >
            {tenantPatients.length === 0 ? (
              <option value="">No registered patients</option>
            ) : (
              tenantPatients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName} ({p.mrn})
                </option>
              ))
            )}
          </select>
        )}
      </div>
    </div>
  );

  if (menu === 'pat_notifications') {
    return <PortalNotificationsView title="Patient Notifications" />;
  }
  if (menu === 'pat_profile') {
    return <PortalProfileView title="My Patient Profile" />;
  }

  if (menu === 'pat_dashboard') {
    const upcoming = myOrders.filter((order) => order.status === 'scheduled' || order.status === 'checked_in');
    const reports = myOrders.filter((order) => order.status === 'verified');
    const outstanding = myInvoices
      .filter((invoice) => invoice.status !== 'paid')
      .reduce((sum, invoice) => sum + Math.max(0, invoice.total - invoice.amountPaid), 0);
    return (
      <div className="space-y-5">
        {patientSelectorHeader('Patient Dashboard', 'Your imaging appointments, reports and account at a glance.')}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Upcoming examinations', value: upcoming.length, hint: 'Scheduled or checked in' },
            { label: 'Verified reports', value: reports.length, hint: 'Available to download' },
            { label: 'Total studies', value: myOrders.length, hint: 'All imaging history' },
            {
              label: 'Outstanding balance',
              value: `${currentTenant.currency} ${outstanding.toFixed(2)}`,
              hint: 'Unpaid invoices'
            }
          ].map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{stat.label}</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{stat.value}</div>
              <div className="mt-1 text-[11px] text-slate-500">{stat.hint}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Upcoming examinations</h3>
              <button
                type="button"
                onClick={() => setActiveMenu('pat_appointments')}
                className="text-[11px] font-bold text-[#2589FF] hover:underline"
              >
                View all
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {upcoming.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No upcoming appointments.</div>
              ) : (
                upcoming.slice(0, 4).map((order) => (
                  <div key={order.id} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                    <div className="font-bold text-slate-800">{order.examName}</div>
                    <div className="text-[11px] text-slate-500">
                      {order.accessionNumber} · {new Date(order.scheduledDate).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Latest reports</h3>
              <button
                type="button"
                onClick={() => setActiveMenu('pat_reports')}
                className="text-[11px] font-bold text-[#2589FF] hover:underline"
              >
                View reports
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {reports.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500">No verified reports yet.</div>
              ) : (
                reports.slice(0, 4).map((order) => (
                  <div key={order.id} className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                    <div className="font-bold text-slate-800">{order.examName}</div>
                    <div className="text-[11px] text-slate-500">
                      {order.accessionNumber} · Verified {order.verifiedAt ? new Date(order.verifiedAt).toLocaleDateString() : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (menu === 'pat_appointments') {
    const upcoming = myOrders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in');
    return (
      <div className="space-y-5">
        {patientSelectorHeader(
          'My Imaging Appointments',
          'Upcoming radiology bookings, arrival instructions, and clinical preparation guidance.'
        )}

        {upcoming.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            No upcoming imaging appointments for {activePatient?.firstName} {activePatient?.lastName}.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcoming.map((o) => {
              const exam = examCatalogue.find((e) => e.id === o.examId);
              return (
                <div key={o.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono text-xs font-bold text-[#2589FF]">{o.accessionNumber}</span>
                      <h3 className="text-sm font-bold text-slate-900 mt-0.5">{o.examName}</h3>
                      <p className="text-xs text-slate-500">{o.modality} · Referred by {o.referringDoctor}</p>
                    </div>
                    <CalendarClock className="w-5 h-5 text-[#2589FF]" />
                  </div>
                  <div className="p-3 rounded-xl bg-[#F6F8FC] text-xs space-y-1">
                    <div className="font-semibold text-slate-800">
                      Scheduled: {new Date(o.scheduledDate).toLocaleString()}
                    </div>
                    <div className="text-slate-600">
                      Preparation: {exam?.preparationNotes || 'Bring prior imaging studies and valid ID.'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="font-semibold text-amber-700 capitalize">
                      Status: {o.status.replace('_', ' ')}
                    </span>
                    <span className="text-slate-400 font-mono">Est. {exam?.durationMins || 20} mins</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (menu === 'pat_history' || menu === 'pat_tests') {
    return (
      <div className="space-y-5">
        {patientSelectorHeader(
          'My Imaging History',
          'Complete longitudinal record of X-Ray, CT, MRI, Ultrasound, and screening examinations.'
        )}

        <TableSummaryCards
          cards={[
            { label: 'Imaging examinations', value: myOrders.length, hint: 'Full imaging history', tone: 'brand' },
            {
              label: 'In progress',
              value: myOrders.filter(
                (order) => order.status === 'scheduled' || order.status === 'checked_in' || order.status === 'acquired'
              ).length,
              hint: 'Scheduled, checked in or acquired',
              tone: 'info'
            },
            {
              label: 'Verified reports',
              value: myOrders.filter((order) => order.status === 'verified').length,
              hint: 'Signed by a radiologist',
              tone: 'success'
            },
            {
              label: 'Awaiting report',
              value: myOrders.filter((order) => order.status === 'acquired' || order.status === 'reported').length,
              hint: 'Not yet verified',
              tone: 'warning'
            }
          ]}
        />

        <TableToolbar
          search={historySearch}
          onSearchChange={setHistorySearch}
          placeholder="Search accession, examination, modality or clinician…"
          resultCount={filteredMyOrders.length}
          resultLabel="examination"
          dateFrom={historyDateFrom}
          dateTo={historyDateTo}
          onDateFromChange={setHistoryDateFrom}
          onDateToChange={setHistoryDateTo}
          onClear={() => {
            setHistorySearch('');
            setHistoryStatus('all');
            setHistoryDateFrom('');
            setHistoryDateTo('');
          }}
          filters={[
            {
              key: 'status',
              label: 'Filter by status',
              value: historyStatus,
              onChange: setHistoryStatus,
              options: [
                { value: 'all', label: 'All statuses' },
                { value: 'scheduled', label: 'Scheduled' },
                { value: 'checked_in', label: 'Checked in' },
                { value: 'acquired', label: 'Acquired' },
                { value: 'reported', label: 'Reported' },
                { value: 'verified', label: 'Verified' }
              ]
            }
          ]}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Accession</th>
                  <th className="py-2.5 px-4 font-semibold">Examination</th>
                  <th className="py-2.5 px-4 font-semibold">Referring Clinician</th>
                  <th className="py-2.5 px-4 font-semibold">Date</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMyOrders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-400">
                      {myOrders.length === 0
                        ? 'No radiology examinations recorded yet for this patient.'
                        : 'No examinations match the current search or filters.'}
                    </td>
                  </tr>
                ) : (
                  orderPagination.paged.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{o.accessionNumber}</td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{o.examName}</div>
                        <div className="text-[11px] text-slate-500">{o.modality}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{o.referringDoctor}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{new Date(o.scheduledDate).toLocaleDateString()}</td>
                      <td className="py-3 px-4">
                        <span className={`font-semibold capitalize ${o.status === 'verified' ? 'text-emerald-700' : 'text-[#2589FF]'}`}>
                          {o.status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={orderPagination.page}
            pageSize={orderPagination.pageSize}
            total={filteredMyOrders.length}
            onPageChange={orderPagination.setPage}
            onPageSizeChange={orderPagination.setPageSize}
          />
        </div>
      </div>
    );
  }

  if (menu === 'pat_reports') {
    const reports = myOrders.filter((o) => o.status === 'verified' || o.status === 'reported');
    return (
      <div className="space-y-5">
        {patientSelectorHeader(
          'My Radiology Reports',
          'Download or print radiologist-signed diagnostic imaging reports.'
        )}

        {reports.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            No finalised reports ready yet for this patient.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reports.map((o) => (
              <div key={o.id} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-mono text-xs font-bold text-[#2589FF]">{o.accessionNumber}</div>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">{o.examName}</h3>
                  </div>
                  <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                    {o.status === 'verified' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    {o.status === 'verified' ? 'Verified' : 'Preliminary'}
                  </span>
                </div>
                {o.isCriticalFinding && (
                  <div className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" /> Urgent clinical follow-up flagged with your doctor.
                  </div>
                )}
                <div className="text-xs space-y-1.5">
                  <div className="font-semibold text-slate-700">Impression:</div>
                  <RichText
                    value={o.impression}
                    fallback="Report pending verification."
                    className="text-slate-800 bg-[#F6F8FC] p-3 rounded-xl [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">{o.verifiedBy || 'Radiology Department'}</span>
                  <button
                    onClick={() => setPrintOrder(o)}
                    className="px-3.5 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print / PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {printOrder && (
          <MedicalReportPrintModal
            type="radiology"
            tenant={currentTenant}
            patient={activePatient}
            radiologyOrder={printOrder}
            onClose={() => setPrintOrder(null)}
          />
        )}
      </div>
    );
  }

  if (menu === 'pat_images') {
    const activeStudy = myOrders.find((o) => o.id === selectedViewerOrderId) || myOrders[0] || null;
    return (
      <div className="space-y-5">
        {patientSelectorHeader(
          'My Diagnostic Images & Certified Report',
          'View your medical scan images alongside your verified radiology report.'
        )}

        {myOrders.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center gap-3 text-xs">
            <MonitorPlay className="w-4 h-4 text-[#2589FF] shrink-0" />
            <span className="font-semibold text-slate-700">Select Study:</span>
            <select
              value={activeStudy?.id || ''}
              onChange={(e) => setSelectedViewerOrderId(e.target.value)}
              className="bg-[#F6F8FC] border border-slate-200 rounded-xl px-3 py-1.5 font-semibold text-slate-900 max-w-full"
            >
              {myOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.accessionNumber} · {o.modality} · {o.examName}
                </option>
              ))}
            </select>
          </div>
        )}

        {activeStudy ? (
          <>
            <DiagnosticImageReportModal
              embedded
              order={activeStudy}
              patient={activePatient}
              tenant={currentTenant}
              onPrintReport={() => setPrintOrder(activeStudy)}
            />
            {printOrder && (
              <MedicalReportPrintModal
                type="radiology"
                tenant={currentTenant}
                patient={activePatient}
                radiologyOrder={printOrder}
                onClose={() => setPrintOrder(null)}
              />
            )}
          </>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            No imaging studies on record for this patient.
          </div>
        )}
      </div>
    );
  }

  // pat_payments
  return (
    <div className="space-y-5">
      {patientSelectorHeader(
        'My Imaging Payments & Bills',
        'View radiology billing statements, settlement history, and settle outstanding balances via MoMo.'
      )}

      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-[11px] leading-relaxed text-sky-900">
        Online payments are processed securely by Hubtel Online Checkout or Paystack. Cash, insurance and other
        counter payments are recorded by the facility cashier. You can pay online at any time; a receipt is issued
        immediately after verification.
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Invoices', value: myInvoices.length, hint: 'Radiology billing records', tone: 'brand' },
          {
            label: 'Total billed',
            value: `${currentTenant.currency} ${myInvoices.reduce((sum, invoice) => sum + invoice.total, 0).toFixed(2)}`,
            hint: 'All imaging invoices',
            tone: 'info'
          },
          {
            label: 'Paid to date',
            value: `${currentTenant.currency} ${myInvoices.reduce((sum, invoice) => sum + invoice.amountPaid, 0).toFixed(2)}`,
            hint: 'Verified payments',
            tone: 'success'
          },
          {
            label: 'Outstanding',
            value: `${currentTenant.currency} ${myInvoices.reduce((sum, invoice) => sum + invoice.balance, 0).toFixed(2)}`,
            hint: `${myInvoices.filter((invoice) => invoice.balance > 0).length} invoice(s) with a balance`,
            tone: myInvoices.some((invoice) => invoice.balance > 0) ? 'warning' : 'neutral'
          }
        ]}
      />

      <TableToolbar
        search={paymentSearch}
        onSearchChange={setPaymentSearch}
        placeholder="Search invoice number, examination or payment status…"
        resultCount={filteredMyInvoices.length}
        resultLabel="invoice"
        dateFrom={paymentDateFrom}
        dateTo={paymentDateTo}
        onDateFromChange={setPaymentDateFrom}
        onDateToChange={setPaymentDateTo}
        onClear={() => {
          setPaymentSearch('');
          setPaymentStatus('all');
          setPaymentDateFrom('');
          setPaymentDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by payment status',
            value: paymentStatus,
            onChange: setPaymentStatus,
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'unpaid', label: 'Unpaid' },
              { value: 'partial', label: 'Partially paid' },
              { value: 'paid', label: 'Paid' }
            ]
          }
        ]}
      />

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/70 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Invoice #</th>
                <th className="py-2.5 px-4 font-semibold">Imaging Exam</th>
                <th className="py-2.5 px-4 font-semibold text-right">Total</th>
                <th className="py-2.5 px-4 font-semibold text-right">Paid</th>
                <th className="py-2.5 px-4 font-semibold text-right">Balance</th>
                <th className="py-2.5 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMyInvoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    {myInvoices.length === 0
                      ? 'No radiology bills or payment statements for this patient yet.'
                      : 'No invoices match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                invoicePagination.paged.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{inv.invoiceNumber}</td>
                    <td className="py-3 px-4 text-slate-700">{inv.items.map((i) => i.description).join(', ')}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{currentTenant.currency} {inv.total.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{currentTenant.currency} {inv.amountPaid.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">{currentTenant.currency} {inv.balance.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex flex-col items-end gap-1">
                        <RowAction variant="ghost" onClick={() => setPrintInvoice(inv)}>
                          Print bill
                        </RowAction>
                        {inv.balance > 0 ? (
                          <>
                            {currentTenant.hubtelCollectionConfigured && (
                              <>
                                <RowAction
                                  variant="primary"
                                  onClick={() => setHubtelInvoice(inv)}
                                >
                                  Pay with Hubtel
                                </RowAction>
                                <span className="text-[9px] text-slate-400">
                                  Mobile money, card or Hubtel wallet
                                </span>
                              </>
                            )}
                            {currentTenant.paystackEnabled && (
                              <>
                                <RowAction
                                  variant={currentTenant.hubtelCollectionConfigured ? 'ghost' : 'primary'}
                                  onClick={() => setPaystackInvoice(inv)}
                                >
                                  Pay with Paystack
                                </RowAction>
                                <span className="text-[9px] text-slate-400">
                                  Card, MoMo, bank or USSD via Paystack
                                </span>
                              </>
                            )}
                            {!currentTenant.hubtelCollectionConfigured && !currentTenant.paystackEnabled && (
                              <span className="text-[9px] font-semibold text-amber-700">
                                Online payment is not configured. Pay at the cashier.
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-emerald-700 font-semibold">Paid in Full</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={invoicePagination.page}
          pageSize={invoicePagination.pageSize}
          total={filteredMyInvoices.length}
          onPageChange={invoicePagination.setPage}
          onPageSizeChange={invoicePagination.setPageSize}
        />
      </div>

      {hubtelInvoice && (
        <HubtelCheckoutModal
          open={Boolean(hubtelInvoice)}
          invoice={hubtelInvoice}
          payerEmail={activePatient?.email || authenticatedUser?.email}
          onClose={() => setHubtelInvoice(null)}
        />
      )}
      {paystackInvoice && (
        <PaystackCheckoutModal
          open={Boolean(paystackInvoice)}
          invoice={paystackInvoice}
          payerEmail={activePatient?.email || authenticatedUser?.email}
          onClose={() => setPaystackInvoice(null)}
          onSuccess={(_receipt, updatedInvoice) => {
            setPaystackInvoice(null);
            pushToast(
              'success',
              `Payment verified for ${updatedInvoice.invoiceNumber}. Balance ${currentTenant.currency} ${updatedInvoice.balance.toFixed(2)}.`
            );
          }}
        />
      )}
      {printInvoice && (
        <FinancialDocumentPrintModal
          type="invoice"
          tenant={currentTenant}
          invoice={printInvoice}
          patient={activePatient}
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
};
