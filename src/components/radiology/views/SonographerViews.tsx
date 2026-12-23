import React, { useState, useEffect } from 'react';
import { Camera, Ruler, FileText, Plus, Trash2, UploadCloud, MonitorPlay, CheckCircle2 } from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { UltrasoundMeasurement } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { ClinicalWorkspaceDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { DiagnosticImageReportModal } from '../../dicom/DiagnosticImageReportModal';
import { richTextToPlainText } from '../../../utils/richText';
import { TableToolbar } from '../../common/TableToolbar';
import { isWithinDateRange } from '../../../utils/dateRange';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { readOriginalImageDataUrl } from '../../../utils/imageCompress';
import { StudyAssignmentView } from './StudyAssignmentView';
import {
  getReportingStatus,
  REPORTING_STATUS_LABELS,
  REPORTING_STATUS_STYLES
} from '../../../utils/radiologyReporting';

interface Props {
  menu: RadiologyNavMenu;
}

export const SonographyTechnicianViews: React.FC<Props> = ({ menu }) => {
  const { currentTenant, authenticatedUser, currentUser, patients, radiologyOrders, updateRadiologyOrder, availableUsers } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const { acquireAndPushToPacs, setActiveMenu, pushToast } = useRadiology();

  const usOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id && o.modality === 'US');
  const [selectedId, setSelectedId] = useState<string>(usOrders[0]?.id || '');
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const selectedOrder = usOrders.find((o) => o.id === selectedId) || usOrders[0] || null;
  const previewOrder = usOrders.find((order) => order.id === previewOrderId) || null;
  const filteredUsOrders = usOrders.filter((order) => {
    if (!isWithinDateRange(order.scheduledDate || order.createdAt, dateFrom, dateTo)) return false;
    if (statusFilter !== 'all' && order.status !== statusFilter) return false;
    const term = tableSearch.trim().toLowerCase();
    if (!term) return true;
    const patient = patients.find((item) => item.id === order.patientId);
    return [
      order.accessionNumber,
      order.examName,
      order.modality,
      order.priority,
      order.status,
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

  const pagination = useTablePagination(filteredUsOrders, 10);

  const [measurements, setMeasurements] = useState<UltrasoundMeasurement[]>(
    selectedOrder?.ultrasoundMeasurements || []
  );
  const [preliminaryNotes, setPreliminaryNotes] = useState<string>(selectedOrder?.preliminaryNotes || '');
  const [assignedRadiologistName, setAssignedRadiologistName] = useState(
    selectedOrder?.assignedRadiologist || ''
  );
  const [probeFreq, setProbeFreq] = useState('3.5 MHz Curvilinear');
  const [capturedImageUrl, setCapturedImageUrl] = useState('');

  // New measurement inputs
  const [newParam, setNewParam] = useState('');
  const [newVal, setNewVal] = useState('');
  const [newUnit, setNewUnit] = useState('mm');
  const [newRef, setNewRef] = useState('');

  useEffect(() => {
    if (!selectedId || !usOrders.some((o) => o.id === selectedId)) {
      setSelectedId(usOrders[0]?.id || '');
    }
  }, [currentTenant.id, usOrders, selectedId]);

  useEffect(() => {
    if (selectedOrder) {
      setMeasurements(selectedOrder.ultrasoundMeasurements || []);
      setPreliminaryNotes(selectedOrder.preliminaryNotes || '');
      setAssignedRadiologistName(selectedOrder.assignedRadiologist || '');
    } else {
      setMeasurements([]);
      setPreliminaryNotes('');
      setAssignedRadiologistName('');
    }
  }, [
    selectedOrder?.id,
    selectedOrder?.ultrasoundMeasurements,
    selectedOrder?.preliminaryNotes,
    selectedOrder?.assignedRadiologist
  ]);

  const radiologistOptions = availableUsers
    .filter(
      (user) =>
        user.tenantId === currentTenant.id &&
        user.status !== 'suspended' &&
        user.role === 'sonographer'
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const handleUploadFrame = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const compressed = await readOriginalImageDataUrl(f);
      if (compressed) setCapturedImageUrl(compressed);
    } catch {
      // ignore read failure
    }
  };

  if (menu === 'sono_notifications') {
    return <PortalNotificationsView title="Sonography Technician Notifications" />;
  }
  if (menu === 'sono_profile') {
    return <PortalProfileView title="Sonography Technician Profile" />;
  }
  if (menu === 'sono_assignment') {
    return (
      <StudyAssignmentView
        title="Assign Ultrasound Studies"
        description="Assign ultrasound studies to a sonographer. Only ultrasound studies can be assigned here."
        scope="ultrasound"
        technicianRestricted
      />
    );
  }

  if (menu === 'sono_images') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MonitorPlay className="h-5 w-5 text-[#2589FF]" /> Ultrasound Image Management
          </h2>
          <p className="text-xs text-slate-500">
            Review acquired ultrasound series, image counts, archive state and radiologist assignment.
          </p>
        </div>
        <TableSummaryCards
          cards={[
            { label: 'Ultrasound studies', value: usOrders.length, hint: 'All ultrasound records', tone: 'brand' },
            {
              label: 'Series stored',
              value: usOrders.reduce((sum, order) => sum + (order.dicomSeries || []).length, 0),
              hint: 'DICOM series captured',
              tone: 'info'
            },
            {
              label: 'Images captured',
              value: usOrders.reduce(
                (sum, order) =>
                  sum + (order.dicomSeries || []).reduce((count, series) => count + (series.slicesCount || 0), 0),
                0
              ),
              hint: 'Across all ultrasound series',
              tone: 'success'
            },
            {
              label: 'Archive pending',
              value: usOrders.filter((order) => !order.pacsArchived).length,
              hint: 'Awaiting confirmed PACS ingest',
              tone: usOrders.some((order) => !order.pacsArchived) ? 'warning' : 'neutral'
            }
          ]}
        />

        <TableToolbar
          search={tableSearch}
          onSearchChange={setTableSearch}
          placeholder="Search accession, patient, MRN or examination…"
          resultCount={filteredUsOrders.length}
          resultLabel="study"
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={() => {
            setTableSearch('');
            setStatusFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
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
            }
          ]}
        />
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Study</th>
                  <th className="px-4 py-3 font-semibold">Patient</th>
                  <th className="px-4 py-3 font-semibold">Examination</th>
                  <th className="px-4 py-3 text-center font-semibold">Series</th>
                  <th className="px-4 py-3 text-center font-semibold">Images</th>
                  <th className="px-4 py-3 center font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                      {usOrders.length === 0
                        ? 'No ultrasound studies are available yet.'
                        : 'No studies match the current search or filters.'}
                    </td>
                  </tr>
                ) : (
                  pagination.paged.map((order) => {
                    const patient = patients.find((p) => p.id === order.patientId);
                    const images = (order.dicomSeries || []).reduce((sum, series) => sum + (series.slicesCount || 0), 0);
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">{order.accessionNumber}</td>
                        <td className="px-4 py-3 font-semibold text-slate-700">
                          {patient ? `${patient.firstName} ${patient.lastName}` : order.patientId}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{order.examName}</td>
                        <td className="px-4 py-3 text-center font-mono">{(order.dicomSeries || []).length}</td>
                        <td className="px-4 py-3 text-center font-mono">{images}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-bold uppercase text-slate-500">
                            {order.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <RowAction
                            icon={<Camera className="h-3 w-3" />}
                            onClick={() => {
                              setSelectedId(order.id);
                              setActiveMenu('sono_capture');
                            }}
                          >
                            Open workspace
                          </RowAction>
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
            total={filteredUsOrders.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      </div>
    );
  }

  if (menu === 'sono_dashboard') {
    return <ClinicalWorkspaceDashboardView />;
  }

  if (menu === 'sono_appointments' || menu === 'sono_worklist') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'sono_appointments' ? 'Ultrasound Appointments Schedule' : 'Ultrasound Worklist'}
          </h2>
          <p className="text-xs text-slate-500">
            Obstetric, abdominal, pelvic, and vascular Doppler studies scheduled at this centre.
          </p>
        </div>

        <TableSummaryCards
          cards={[
            { label: 'Scheduled studies', value: usOrders.length, hint: 'Ultrasound worklist', tone: 'brand' },
            {
              label: 'Awaiting arrival',
              value: usOrders.filter((order) => order.status === 'scheduled').length,
              hint: 'Not yet checked in',
              tone: 'info'
            },
            {
              label: 'Ready for capture',
              value: usOrders.filter((order) => order.status === 'checked_in').length,
              hint: 'Patient present',
              tone: 'warning'
            },
            {
              label: 'Acquired',
              value: usOrders.filter(
                (order) => order.status === 'acquired' || order.status === 'reported' || order.status === 'verified'
              ).length,
              hint: 'Images saved',
              tone: 'success'
            }
          ]}
        />

        <TableToolbar
          search={tableSearch}
          onSearchChange={setTableSearch}
          placeholder="Search accession, patient, MRN, examination or clinician…"
          resultCount={filteredUsOrders.length}
          resultLabel="examination"
          dateFrom={dateFrom}
          dateTo={dateTo}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onClear={() => {
            setTableSearch('');
            setStatusFilter('all');
            setDateFrom('');
            setDateTo('');
          }}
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
            }
          ]}
        />

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="py-3 px-4 font-semibold">Accession</th>
                  <th className="py-3 px-4 font-semibold">Patient</th>
                  <th className="py-3 px-4 font-semibold">Ultrasound Study</th>
                  <th className="py-3 px-4 font-semibold">Appointment</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Reporting</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUsOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    {usOrders.length === 0
                      ? 'No ultrasound examinations scheduled.'
                      : 'No examinations match the current search or filters.'}
                  </td>
                </tr>
              ) : (
                pagination.paged.map((o) => {
                  const pat = patients.find((p) => p.id === o.patientId);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{o.accessionNumber}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{pat?.mrn}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{o.examName}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-xs">{richTextToPlainText(o.clinicalHistory)}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {new Date(o.scheduledDate).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 capitalize font-semibold text-slate-700">
                        {o.status.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[9px] font-bold ${REPORTING_STATUS_STYLES[getReportingStatus(o)]}`}
                        >
                          {REPORTING_STATUS_LABELS[getReportingStatus(o)]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <RowAction
                          variant={o.status === 'verified' ? 'secondary' : 'primary'}
                          disabled={o.status === 'verified'}
                          title={
                            o.status === 'verified'
                              ? 'This ultrasound study is finalised and cannot be recaptured'
                              : 'Open the ultrasound capture workstation'
                          }
                          icon={o.status === 'verified' ? <CheckCircle2 className="h-3 w-3" /> : <Camera className="h-3 w-3" />}
                          onClick={() => {
                            if (o.status === 'verified') return;
                            setSelectedId(o.id);
                            setActiveMenu('sono_capture');
                          }}
                        >
                          {o.status === 'verified' ? 'Finalised' : o.status === 'acquired' || o.status === 'reported' ? 'View / upload' : 'Capture'}
                        </RowAction>
                        <RowAction
                          icon={<Ruler className="h-3 w-3" />}
                          onClick={() => {
                            setSelectedId(o.id);
                            setActiveMenu('sono_measurements');
                          }}
                        >
                          Biometry
                        </RowAction>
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
            total={filteredUsOrders.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'sono_capture'
              ? 'Ultrasound Image Capture & Study Assignment'
              : menu === 'sono_measurements'
              ? 'Sonographic Biometry & Organ Measurements'
              : 'Preliminary Sonography Technician Findings'}
          </h2>
          <p className="text-xs text-slate-500">
            Measurements and preliminary findings transfer directly into the Radiologist reporting workstation.
          </p>
        </div>

        <select
          value={selectedOrder?.id || ''}
          onChange={(e) => setSelectedId(e.target.value)}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 max-w-md"
        >
          {usOrders.map((o) => {
            const p = patients.find((pt) => pt.id === o.patientId);
            return (
              <option key={o.id} value={o.id}>
                {o.accessionNumber} · {p ? `${p.firstName} ${p.lastName}` : 'Patient'} — {o.examName}
              </option>
            );
          })}
        </select>
      </div>

      {selectedOrder ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Biometry Measurements */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-[#2589FF]" /> Biometry &amp; Organ Measurements
              </span>
              <span className="font-mono text-[11px] text-slate-500">{selectedOrder.accessionNumber}</span>
            </div>

            <div className="space-y-2">
              {measurements.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-[#F8FAFD] border border-slate-100"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{m.parameter}</div>
                    <div className="text-[11px] text-slate-400">Ref: {m.referenceRange}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-slate-900 text-sm tabular-nums">
                      {m.value} {m.unit}
                    </span>
                    <button
                      onClick={() => setMeasurements((prev) => prev.filter((item) => item.id !== m.id))}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-100">
              <input
                placeholder="Parameter (e.g. CRL / CBD)"
                value={newParam}
                onChange={(e) => setNewParam(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-2 sm:col-span-2"
              />
              <input
                placeholder="Value"
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                className="border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
              />
              <input
                placeholder="Unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                className="border border-slate-200 rounded-xl px-2 py-2 font-mono"
              />
              <div className="flex gap-1.5 sm:col-span-2">
                <input
                  placeholder="Reference range"
                  value={newRef}
                  onChange={(e) => setNewRef(e.target.value)}
                  className="flex-1 min-w-0 border border-slate-200 rounded-xl px-2.5 py-2"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newParam.trim() || !newVal.trim()) return;
                    setMeasurements((prev) => [
                      ...prev,
                      {
                        id: `usm-${Date.now()}`,
                        parameter: newParam.trim(),
                        value: newVal.trim(),
                        unit: newUnit.trim() || 'mm',
                        referenceRange: newRef.trim() || 'Within normal range'
                      }
                    ]);
                    setNewParam('');
                    setNewVal('');
                    setNewRef('');
                  }}
                  className="px-3 bg-[#2589FF] text-white rounded-xl font-bold flex items-center justify-center shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right: Capture & Preliminary Notes */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-[#2589FF]" /> Ultrasound Capture &amp; Preliminary Report
              </span>
              <select
                value={probeFreq}
                onChange={(e) => setProbeFreq(e.target.value)}
                className="border border-slate-200 rounded-lg px-2 py-1 text-[11px]"
              >
                <option>3.5 MHz Curvilinear</option>
                <option>7.5–12 MHz Linear Vascular</option>
                <option>Endocavitary 6.5 MHz</option>
                <option>Phased Array Cardiac</option>
              </select>
            </div>

            <div className="border-2 border-dashed border-slate-200 rounded-2xl p-4 text-center space-y-2 bg-[#F8FAFD]">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:border-[#2589FF] rounded-xl font-bold text-[#2589FF] cursor-pointer">
                <Camera className="w-3.5 h-3.5" /> Upload Captured Ultrasound Frame
                <input type="file" accept="image/*" onChange={handleUploadFrame} className="hidden" />
              </label>
              {capturedImageUrl && (
                <img
                  src={capturedImageUrl}
                  alt="Captured US frame"
                  className="max-h-36 mx-auto rounded-xl border border-slate-200 object-contain"
                />
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Reporting Sonographer</label>
              <select
                value={assignedRadiologistName}
                disabled={Boolean(selectedOrder.assignedRadiologist)}
                onChange={(event) => setAssignedRadiologistName(event.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="">Auto-assign using workflow / consultant fallback</option>
                {radiologistOptions.map((radiologist) => (
                  <option key={radiologist.id} value={radiologist.name}>
                    {radiologist.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500">
                {selectedOrder.assignedRadiologist
                  ? `Already assigned to ${selectedOrder.assignedRadiologist}. Reassignment is managed by the Radiology Administrator.`
                  : 'Choose a sonographer for this ultrasound study, or leave automatic assignment enabled.'}
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Preliminary Sonography Technician Findings</label>
              <textarea
                rows={5}
                value={preliminaryNotes}
                onChange={(e) => setPreliminaryNotes(e.target.value)}
                placeholder="Record organ echogenicity, fetal presentation, placental location, Doppler indices, or fluid collections..."
                className="w-full border border-slate-200 rounded-xl px-3 py-2 leading-relaxed"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setPreviewOrderId(selectedOrder.id)}
                className="px-3.5 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl font-bold text-slate-700 flex items-center gap-1.5"
              >
                <MonitorPlay className="w-3.5 h-3.5" /> DICOM Viewer
              </button>
              <button
                onClick={() => {
                  updateRadiologyOrder({
                    ...selectedOrder,
                    ultrasoundMeasurements: measurements,
                    preliminaryNotes
                  });
                  pushToast('success', 'Saved ultrasound biometry & preliminary notes');
                }}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl font-bold text-slate-800 flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> Save Preliminary Notes
              </button>
              <button
                onClick={() => {
                  acquireAndPushToPacs(selectedOrder.id, {
                    operatorName: activeUser.name,
                    kvp: 0,
                    mas: 0,
                    seriesDescription: `Ultrasound (${probeFreq})`,
                    uploadedImageDataUrl: capturedImageUrl || undefined,
                    ultrasoundMeasurements: measurements,
                    preliminaryNotes,
                    assignedRadiologistName: assignedRadiologistName || undefined,
                    assignedRadiologistId: radiologistOptions.find(
                      (radiologist) => radiologist.name === assignedRadiologistName
                    )?.id
                  });
                  setCapturedImageUrl('');
                }}
                className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold flex items-center gap-1.5"
              >
                <UploadCloud className="w-3.5 h-3.5" /> Save Acquisition &amp; Assign Radiologist
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
          No ultrasound orders found. Create an Ultrasound request in Reception &amp; Scheduling first.
        </div>
      )}
      {previewOrder && (
        <DiagnosticImageReportModal
          order={previewOrder}
          patient={patients.find((patient) => patient.id === previewOrder.patientId)}
          tenant={currentTenant}
          onClose={() => setPreviewOrderId(null)}
        />
      )}
    </div>
  );
};

