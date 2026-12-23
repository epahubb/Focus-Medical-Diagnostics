import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  TestTubes,
  Truck,
  X,
  XCircle
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useLaboratory } from '../../../context/LaboratoryContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableToolbar } from '../../common/TableToolbar';
import { RowAction } from '../../common/RowAction';
import type { LisSpecimenRecord } from '../../../types/laboratory';
import { isWithinDateRange } from '../../../utils/dateRange';
import {
  SPECIMEN_STATUS_LABELS,
  SPECIMEN_STATUS_STYLES,
  formatLabDate,
  fullPatientName
} from '../../../utils/laboratory';

interface Props {
  mode: 'collection' | 'reception';
  searchQuery?: string;
}

export const LaboratorySpecimenView: React.FC<Props> = ({ mode, searchQuery = '' }) => {
  const { currentTenant, currentUser, authenticatedUser, labOrders, patients } = useApp();
  const {
    specimens,
    recordSampleCollection,
    transitionSpecimenStatus,
    ensureSpecimenForOrder
  } = useLaboratory();
  const activeUser = authenticatedUser || currentUser;
  const [search, setSearch] = useState(searchQuery);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState<LisSpecimenRecord | null>(null);
  const [collectTarget, setCollectTarget] = useState<LisSpecimenRecord | null>(null);
  const [collectionSite, setCollectionSite] = useState('Phlebotomy Bay');
  const [volumeMl, setVolumeMl] = useState('3');
  const [fastingStatus, setFastingStatus] = useState<LisSpecimenRecord['fastingStatus']>('Random / Non-Fasting');
  const [conditionNote, setConditionNote] = useState('');
  const [rejectTarget, setRejectTarget] = useState<LisSpecimenRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    setSearch(searchQuery);
  }, [searchQuery]);

  const canCollect = roleHasPermission(activeUser.role, 'lab.result.enter', currentTenant.rolePermissions) ||
    roleHasPermission(activeUser.role, 'lab.order.create', currentTenant.rolePermissions);
  const canReceive = canCollect;

  const tenantSpecimens = useMemo(
    () => specimens.filter((specimen) => {
      const order = labOrders.find((item) => item.id === specimen.orderId);
      return order?.tenantId === currentTenant.id;
    }),
    [specimens, labOrders, currentTenant.id]
  );

  const modeSpecimens = useMemo(() => {
    const base = tenantSpecimens.filter((specimen) =>
      mode === 'collection'
        ? specimen.status === 'awaiting_collection'
        : ['collected', 'in_transit', 'received', 'accepted', 'rejected', 'processing'].includes(specimen.status)
    );
    const term = search.trim().toLowerCase();
    return base
      .filter((specimen) => {
        if (statusFilter !== 'all' && specimen.status !== statusFilter) return false;
        const order = labOrders.find((item) => item.id === specimen.orderId);
        if (
          !isWithinDateRange(
            specimen.collectedAt || specimen.receivedAt || order?.createdAt,
            dateFrom,
            dateTo
          )
        ) {
          return false;
        }
        if (!term) return true;
        const patient = patients.find((item) => item.id === order?.patientId);
        return [
          specimen.specimenNumber,
          specimen.barcode,
          specimen.accessionNumber || '',
          specimen.specimenType,
          specimen.routedDepartment,
          specimen.orderNumber,
          order?.orderNumber || '',
          patient ? fullPatientName(patient) : '',
          patient?.mrn || ''
        ]
          .join(' ')
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => {
        const orderA = labOrders.find((item) => item.id === a.orderId);
        const orderB = labOrders.find((item) => item.id === b.orderId);
        return new Date(orderB?.createdAt || 0).getTime() - new Date(orderA?.createdAt || 0).getTime();
      });
  }, [tenantSpecimens, mode, search, statusFilter, dateFrom, dateTo, labOrders, patients]);

  const pagination = useTablePagination(modeSpecimens, 10);

  const ordersWithoutSpecimen = useMemo(() => {
    if (mode !== 'collection') return [];
    return labOrders.filter(
      (order) =>
        order.tenantId === currentTenant.id &&
        order.status !== 'cancelled' &&
        order.status !== 'verified' &&
        order.status !== 'delivered' &&
        !specimens.some((specimen) => specimen.orderId === order.id)
    );
  }, [labOrders, specimens, currentTenant.id, mode]);

  const stats = useMemo(() => ({
    awaiting: tenantSpecimens.filter((specimen) => specimen.status === 'awaiting_collection').length,
    transit: tenantSpecimens.filter((specimen) => specimen.status === 'collected' || specimen.status === 'in_transit').length,
    accepted: tenantSpecimens.filter((specimen) => specimen.status === 'accepted' || specimen.status === 'processing').length,
    rejected: tenantSpecimens.filter((specimen) => specimen.status === 'rejected').length
  }), [tenantSpecimens]);

  const beginCollection = (specimen: LisSpecimenRecord) => {
    setCollectTarget(specimen);
    setCollectionSite('Phlebotomy Bay');
    setVolumeMl('3');
    setFastingStatus(specimen.fastingStatus);
    setConditionNote('');
    setError('');
  };

  const submitCollection = () => {
    if (!collectTarget) return;
    const volume = Number(volumeMl);
    if (!Number.isFinite(volume) || volume <= 0) {
      setError('Enter a valid collected volume.');
      return;
    }
    if (!collectionSite.trim()) {
      setError('Record the collection site.');
      return;
    }
    recordSampleCollection(collectTarget.id, {
      volumeMl: volume,
      collectionSite: collectionSite.trim(),
      fastingStatus,
      conditionNote: conditionNote.trim() || undefined
    });
    setCollectTarget(null);
  };

  const confirmReject = () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 3) {
      setError('Enter a rejection reason of at least 3 characters.');
      return;
    }
    transitionSpecimenStatus(
      rejectTarget.id,
      'rejected',
      rejectTarget.storageLocation,
      'Specimen rejected at reception.',
      rejectReason.trim()
    );
    setRejectTarget(null);
    setRejectReason('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          {mode === 'collection' ? (
            <TestTubes className="h-5 w-5 text-teal-700" />
          ) : (
            <PackageCheck className="h-5 w-5 text-teal-700" />
          )}
          {mode === 'collection' ? 'Sample Collection' : 'Specimen Reception'}
        </h2>
        <p className="text-xs text-slate-500">
          {mode === 'collection'
            ? 'Phlebotomy and sample-collection worklist with chain-of-custody capture.'
            : 'Receive, accept or reject specimens and route them to the correct laboratory department.'}
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Awaiting collection', value: stats.awaiting, hint: 'Phlebotomy queue', tone: 'warning' },
          { label: 'In transit', value: stats.transit, hint: 'Awaiting reception', tone: 'info' },
          { label: 'Accepted / processing', value: stats.accepted, hint: 'On the bench', tone: 'success' },
          { label: 'Rejected', value: stats.rejected, hint: 'Recollection required', tone: stats.rejected ? 'danger' : 'neutral' }
        ]}
      />

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder="Search barcode, specimen, order, patient or department…"
        resultCount={modeSpecimens.length}
        resultLabel="specimen"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setSearch('');
          setStatusFilter('all');
          setDateFrom('');
          setDateTo('');
        }}
        filters={[
          {
            key: 'status',
            label: 'Filter by specimen status',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'All statuses' },
              ...(mode === 'collection'
                ? [{ value: 'awaiting_collection', label: 'Awaiting collection' }]
                : [
                    { value: 'collected', label: 'Collected' },
                    { value: 'in_transit', label: 'In transit' },
                    { value: 'received', label: 'Received' },
                    { value: 'accepted', label: 'Accepted' },
                    { value: 'processing', label: 'Processing' },
                    { value: 'rejected', label: 'Rejected' }
                  ])
            ]
          }
        ]}
      />

      {mode === 'collection' && ordersWithoutSpecimen.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="flex-1">
              <div className="text-xs font-bold text-amber-900">
                {ordersWithoutSpecimen.length} order(s) have no specimen record
              </div>
              <p className="mt-0.5 text-[11px] text-amber-800">
                Create the specimen record before collection so the barcode and chain of custody remain complete.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {ordersWithoutSpecimen.slice(0, 5).map((order) => (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => ensureSpecimenForOrder(order.id)}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    {order.orderNumber} · Create specimen
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Specimen</th>
                <th className="px-4 py-3">Patient / Order</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Collected</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.paged.map((specimen) => {
                const order = labOrders.find((item) => item.id === specimen.orderId);
                const patient = patients.find((item) => item.id === order?.patientId);
                return (
                  <tr key={specimen.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-mono text-[11px] font-bold text-slate-800">{specimen.barcode}</div>
                      <div className="text-[9px] text-slate-400">{specimen.specimenNumber}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-700">{fullPatientName(patient)}</div>
                      <div className="text-[10px] text-slate-400">{order?.orderNumber} · {patient?.mrn}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <div>{specimen.specimenType}</div>
                      <div className="text-[10px] text-slate-400">{specimen.containerColor} cap</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{specimen.routedDepartment}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${SPECIMEN_STATUS_STYLES[specimen.status]}`}>
                        {SPECIMEN_STATUS_LABELS[specimen.status]}
                      </span>
                      {specimen.rejectionReason && (
                        <div className="mt-1 max-w-[170px] text-[9px] text-rose-600">{specimen.rejectionReason}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[10px] text-slate-500">{specimen.storageLocation}</td>
                    <td className="px-4 py-3 font-mono text-[10px] text-slate-500">
                      {formatLabDate(specimen.collectedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <RowAction variant="secondary" onClick={() => setSelected(specimen)}>
                          Chain
                        </RowAction>
                        {mode === 'collection' && specimen.status === 'awaiting_collection' && canCollect && (
                          <RowAction variant="primary" icon={<TestTubes className="h-3 w-3" />} onClick={() => beginCollection(specimen)}>
                            Collect
                          </RowAction>
                        )}
                        {mode === 'reception' && canReceive && (
                          <>
                            {specimen.status === 'collected' && (
                              <RowAction
                                variant="secondary"
                                icon={<Truck className="h-3 w-3" />}
                                onClick={() => transitionSpecimenStatus(specimen.id, 'in_transit', 'Laboratory Reception', 'Specimen in transit to the laboratory.')}
                              >
                                In transit
                              </RowAction>
                            )}
                            {specimen.status === 'in_transit' && (
                              <RowAction
                                variant="secondary"
                                icon={<PackageCheck className="h-3 w-3" />}
                                onClick={() => transitionSpecimenStatus(specimen.id, 'received', 'Laboratory Reception', 'Specimen received at the laboratory.')}
                              >
                                Receive
                              </RowAction>
                            )}
                            {(specimen.status === 'received' || specimen.status === 'collected') && (
                              <RowAction
                                variant="success"
                                icon={<ClipboardCheck className="h-3 w-3" />}
                                onClick={() => transitionSpecimenStatus(specimen.id, 'accepted', specimen.routedDepartment, 'Specimen accepted and routed to the department.')}
                              >
                                Accept
                              </RowAction>
                            )}
                            {['collected', 'in_transit', 'received'].includes(specimen.status) && (
                              <RowAction
                                variant="danger"
                                icon={<XCircle className="h-3 w-3" />}
                                onClick={() => {
                                  setRejectTarget(specimen);
                                  setRejectReason('');
                                  setError('');
                                }}
                              >
                                Reject
                              </RowAction>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {modeSpecimens.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-xs text-slate-400">
                    {mode === 'collection'
                      ? 'No specimens are awaiting collection.'
                      : 'No specimens are awaiting reception.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={modeSpecimens.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Specimen chain of custody</h3>
                <p className="font-mono text-[11px] text-slate-500">{selected.barcode}</p>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close specimen details">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
              {selected.specimenType} · {selected.routedDepartment} · {SPECIMEN_STATUS_LABELS[selected.status]}
            </div>
            <div className="mt-3 space-y-3">
              {selected.chainOfCustody.length === 0 ? (
                <div className="text-[11px] text-slate-400">No chain-of-custody events recorded.</div>
              ) : (
                selected.chainOfCustody.map((event) => (
                  <div key={event.id} className="flex gap-2">
                    <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                    <div>
                      <div className="text-[11px] font-semibold text-slate-800">
                        {SPECIMEN_STATUS_LABELS[event.status]} · {event.actor}
                      </div>
                      <div className="text-[10px] text-slate-500">{event.note}</div>
                      <div className="font-mono text-[9px] text-slate-400">
                        {formatLabDate(event.timestamp)} · {event.location}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-900">Reject specimen?</h3>
            <p className="mt-1 text-xs text-slate-500">
              {rejectTarget.barcode} will be marked rejected and a recollection can be requested.
            </p>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Rejection reason (e.g. haemolysed, insufficient volume, unlabelled)"
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Cancel
              </button>
              <button type="button" onClick={confirmReject} className="rounded-xl bg-rose-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-rose-700">
                Reject specimen
              </button>
            </div>
          </div>
        </div>
      )}

      {collectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Record sample collection</h3>
                <p className="font-mono text-[11px] text-slate-500">
                  {collectTarget.barcode} · {collectTarget.specimenType}
                </p>
              </div>
              <button type="button" onClick={() => setCollectTarget(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close collection form">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Volume collected (mL)
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={volumeMl}
                  onChange={(event) => setVolumeMl(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                />
              </label>
              <label className="space-y-1 text-[11px] font-semibold text-slate-600">
                Collection site
                <select
                  value={collectionSite}
                  onChange={(event) => setCollectionSite(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option>Phlebotomy Bay</option>
                  <option>Ward</option>
                  <option>Outpatient Department</option>
                  <option>Emergency Department</option>
                  <option>Home Collection</option>
                  <option>Referring Facility</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1 text-[11px] font-semibold text-slate-600">
                Fasting status
                <select
                  value={fastingStatus}
                  onChange={(event) => setFastingStatus(event.target.value as LisSpecimenRecord['fastingStatus'])}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="Random / Non-Fasting">Random / Non-Fasting</option>
                  <option value="Fasting (8-12h)">Fasting (8–12h)</option>
                  <option value="Post-Prandial">Post-Prandial</option>
                  <option value="Timed Collection">Timed Collection</option>
                </select>
              </label>
              <label className="col-span-2 space-y-1 text-[11px] font-semibold text-slate-600">
                Collection note
                <textarea
                  rows={2}
                  value={conditionNote}
                  onChange={(event) => setConditionNote(event.target.value)}
                  placeholder="Difficult venepuncture, patient fasting confirmed, etc."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </label>
            </div>
            {error && <div className="mt-2 text-[11px] font-semibold text-rose-700">{error}</div>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setCollectTarget(null)} className="rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600">
                Cancel
              </button>
              <button type="button" onClick={submitCollection} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-800">
                <CheckCircle2 className="h-3.5 w-3.5" /> Save collection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
