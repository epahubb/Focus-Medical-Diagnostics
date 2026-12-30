import React, { useEffect, useState } from 'react';
import {
  ScanLine,
  UploadCloud,
  MonitorPlay,
  FileUp,
  CheckCircle2
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { useApp } from '../../../context/AppContext';
import { useRadiology } from '../../../context/RadiologyContext';
import { ClinicalWorkspaceDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { DiagnosticImageReportModal } from '../../dicom/DiagnosticImageReportModal';
import { RichText } from '../../common/RichText';
import { TableToolbar } from '../../common/TableToolbar';
import { isWithinDateRange } from '../../../utils/dateRange';
import { TablePagination, useTablePagination } from '../../common/TablePagination';
import { TableSummaryCards } from '../../common/TableSummaryCards';
import { RowAction } from '../../common/RowAction';
import { readOriginalImageDataUrl } from '../../../utils/imageCompress';
import {
  getReportingStatus,
  REPORTING_STATUS_LABELS,
  REPORTING_STATUS_STYLES
} from '../../../utils/radiologyReporting';

interface Props {
  menu: RadiologyNavMenu;
}

export const RadiographerViews: React.FC<Props> = ({ menu }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyOrders,
    availableUsers,
    uploadRadiologyImage
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const { acquireAndPushToPacs, setActiveMenu, settings } = useRadiology();

  const nonUsOrders = radiologyOrders.filter(
    (o) => o.tenantId === currentTenant.id && o.modality !== 'US'
  );
  const pendingOrders = nonUsOrders.filter((o) => o.status === 'scheduled' || o.status === 'checked_in');
  const uploadedOrders = nonUsOrders.filter((o) => o.status === 'acquired' || o.status === 'reported' || o.status === 'verified');

  const [selectedOrderId, setSelectedOrderId] = useState<string>(pendingOrders[0]?.id || nonUsOrders[0]?.id || '');
  const [kvp, setKvp] = useState(120);
  const [mas, setMas] = useState(180);
  const [seriesDesc, setSeriesDesc] = useState('Diagnostic Axial / Projection Series');
  const [syntax, setSyntax] = useState<'JPEG-LS Lossless' | 'JPEG 2000 Lossless' | 'RLE Lossless'>(
    settings.defaultCompressionLabel
  );
  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [uploadedImageFileId, setUploadedImageFileId] = useState<string>('');
  const [uploadedImageSizeBytes, setUploadedImageSizeBytes] = useState<number>(0);
  const [imageUploadBusy, setImageUploadBusy] = useState(false);
  const [imageUploadError, setImageUploadError] = useState('');
  const [techNotes, setTechNotes] = useState('');
  const [assignedRadiologistName, setAssignedRadiologistName] = useState('');
  const [previewOrderId, setPreviewOrderId] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalityFilter, setModalityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    if (!selectedOrderId || !nonUsOrders.some((o) => o.id === selectedOrderId)) {
      setSelectedOrderId(pendingOrders[0]?.id || nonUsOrders[0]?.id || '');
    }
  }, [currentTenant.id, nonUsOrders, pendingOrders, selectedOrderId]);

  useEffect(() => {
    setSyntax(settings.defaultCompressionLabel);
  }, [settings.defaultCompressionLabel]);

  const selectedOrder = nonUsOrders.find((o) => o.id === selectedOrderId) || pendingOrders[0] || nonUsOrders[0];
  const previewOrder = nonUsOrders.find((order) => order.id === previewOrderId) || null;

  useEffect(() => {
    setAssignedRadiologistName(selectedOrder?.assignedRadiologist || '');
  }, [selectedOrderId, selectedOrder?.assignedRadiologist]);

  const radiologistOptions = availableUsers
    .filter(
      (user) =>
        user.tenantId === currentTenant.id &&
        user.status !== 'suspended' &&
        (user.role === 'radiologist' || user.role === 'cardiologist' || user.role === 'org_admin')
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  // Compute the worklist and paginate before any menu-specific early returns so
  // the hook order stays identical when switching between radiographer menus.
  const displayList = menu === 'tech_scheduled' ? pendingOrders : nonUsOrders;
  const modalityOptions = Array.from(new Set(displayList.map((order) => order.modality))).sort();
  const filteredDisplayList = displayList.filter((order) => {
    if (!isWithinDateRange(order.scheduledDate || order.createdAt, dateFrom, dateTo)) return false;
    if (statusFilter !== 'all' && order.status !== statusFilter) return false;
    if (modalityFilter !== 'all' && order.modality !== modalityFilter) return false;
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

  const pagination = useTablePagination(filteredDisplayList, 10);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    setImageUploadError('');
    setUploadedImageUrl('');
    setUploadedImageFileId('');
    setUploadedImageSizeBytes(0);
    try {
      const dataUrl = await readOriginalImageDataUrl(file);
      if (!dataUrl) return;
      setUploadedPreviewUrl(dataUrl);
      const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
      if (!match) {
        setImageUploadError('Only PNG, JPEG or WebP diagnostic image frames can be uploaded.');
        setUploadedPreviewUrl('');
        return;
      }
      setImageUploadBusy(true);
      const uploaded = await uploadRadiologyImage({
        originalName: file.name,
        mimeType: match[1],
        base64: match[2]
      });
      setImageUploadBusy(false);
      if (!uploaded.ok || !uploaded.url || !uploaded.id) {
        setImageUploadError(
          uploaded.error || 'The diagnostic image could not be uploaded to secure storage.'
        );
        setUploadedPreviewUrl('');
        return;
      }
      setUploadedImageUrl(uploaded.url);
      setUploadedImageFileId(uploaded.id);
      setUploadedImageSizeBytes(uploaded.sizeBytes || file.size);
    } catch {
      setImageUploadBusy(false);
      setUploadedPreviewUrl('');
      setImageUploadError('The selected image could not be read or uploaded.');
    }
  };

  if (menu === 'tech_notifications') {
    return <PortalNotificationsView title="Radiographer Notifications" />;
  }
  if (menu === 'tech_profile') {
    return <PortalProfileView title="Radiographer Profile" />;
  }

  if (menu === 'tech_dashboard') {
    return <ClinicalWorkspaceDashboardView />;
  }

  if (menu === 'tech_acquisition' || menu === 'tech_uploads') {
    const activePat = selectedOrder ? patients.find((p) => p.id === selectedOrder.patientId) : null;
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {menu === 'tech_uploads' ? 'DICOM Study & Scan Upload Station' : 'Image Acquisition & Modality Push'}
            </h2>
            <p className="text-xs text-slate-500">
              Acquire series from the modality worklist, attach diagnostic images and assign the study to the reading radiologist.
            </p>
          </div>
          <select
            value={selectedOrder?.id || ''}
            onChange={(e) => setSelectedOrderId(e.target.value)}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 max-w-md"
          >
            {nonUsOrders.map((o) => {
              const p = patients.find((pt) => pt.id === o.patientId);
              return (
                <option key={o.id} value={o.id}>
                  {o.accessionNumber} · {o.modality} · {p ? `${p.firstName} ${p.lastName}` : 'Patient'} ({o.status})
                </option>
              );
            })}
          </select>
        </div>

        {selectedOrder ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <div className="font-mono text-[11px] font-bold text-[#2589FF]">
                  MWL ENTRY · {selectedOrder.accessionNumber} ({selectedOrder.modality})
                </div>
                <div className="text-sm font-bold text-slate-900 mt-0.5">{selectedOrder.examName}</div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">Patient Demographics</div>
                <div className="font-bold text-slate-900">
                  {activePat ? `${activePat.firstName} ${activePat.lastName}` : 'Patient'} ·{' '}
                  <span className="font-mono font-normal text-slate-500">{activePat?.mrn}</span>
                </div>
                <div className="text-slate-600">
                  {activePat?.gender} · DOB {activePat?.dateOfBirth} · Referring: {selectedOrder.referringDoctor}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#F8FAFD] border border-slate-100 space-y-1">
                <div className="font-bold text-slate-800 text-[11px]">Clinical Indication &amp; Safety</div>
                <RichText
                  value={selectedOrder.clinicalHistory}
                  className="text-slate-600 leading-relaxed [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Exposure kVp</label>
                  <input
                    type="number"
                    value={kvp}
                    onChange={(e) => setKvp(Number(e.target.value))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tube Current (mAs)</label>
                  <input
                    type="number"
                    value={mas}
                    onChange={(e) => setMas(Number(e.target.value))}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">DICOM Lossless Compression</label>
                <select
                  value={syntax}
                  onChange={(e) => setSyntax(e.target.value as any)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                >
                  <option value="JPEG-LS Lossless">JPEG-LS Lossless (1.2.840.10008.1.2.4.80)</option>
                  <option value="JPEG 2000 Lossless">JPEG 2000 Lossless (1.2.840.10008.1.2.4.90)</option>
                  <option value="RLE Lossless">RLE Lossless (1.2.840.10008.1.2.5)</option>
                </select>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <span className="font-bold text-slate-900 text-sm">Series Acquisition &amp; Study Assignment</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {settings.orthancEndpoint ? 'PACS archive configured' : 'PACS archive not configured'}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Series Description</label>
                <input
                  value={seriesDesc}
                  onChange={(e) => setSeriesDesc(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center space-y-2.5 bg-[#F8FAFD]">
                <FileUp className="w-8 h-8 text-[#2589FF] mx-auto" />
                <div className="font-semibold text-slate-800">
                  {uploadedFileName ? `Selected: ${uploadedFileName}` : 'Attach DICOM / Diagnostic Image Frame (Optional)'}
                </div>
                <p className="text-[11px] text-slate-500">
                  Upload a local PNG/JPG diagnostic scan frame to render inside the Web DICOM Viewer, or acquire directly from modality simulator.
                </p>
                <label className="inline-block px-4 py-2 bg-white border border-slate-200 hover:border-[#2589FF] rounded-xl font-bold text-[#2589FF] cursor-pointer">
                  Choose Image File
                  <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                </label>
                {imageUploadBusy && (
                  <div className="text-[11px] font-semibold text-[#2589FF]">
                    Uploading image to secure storage...
                  </div>
                )}
                {imageUploadError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-2 text-[11px] font-semibold text-rose-800">
                    {imageUploadError}
                  </div>
                )}
                {uploadedPreviewUrl && (
                  <div className="pt-2">
                    <img
                      src={uploadedPreviewUrl}
                      alt="Uploaded scan preview"
                      className="max-h-36 mx-auto rounded-xl border border-slate-200 object-contain"
                    />
                    {uploadedImageUrl && (
                      <div className="mt-1 text-[10px] font-semibold text-emerald-700">
                        Stored securely ({uploadedImageSizeBytes
                          ? `${(uploadedImageSizeBytes / 1024).toFixed(0)} KB`
                          : 'upload complete'})
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reporting Radiologist</label>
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
                    : 'Choose a radiologist for this acquisition, or leave automatic assignment enabled.'}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Radiographer Positioning &amp; Contrast Notes</label>
                <textarea
                  rows={2}
                  value={techNotes}
                  onChange={(e) => setTechNotes(e.target.value)}
                  placeholder="e.g. Erect PA inspiratory hold achieved; no motion artifacts."
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setPreviewOrderId(selectedOrder.id)}
                  className="px-4 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl font-bold text-slate-700 flex items-center gap-1.5"
                >
                  <MonitorPlay className="w-3.5 h-3.5" /> Preview in Viewer
                </button>
                <button
                  disabled={imageUploadBusy}
                  onClick={() => {
                    acquireAndPushToPacs(selectedOrder.id, {
                      operatorName: activeUser.name,
                      kvp,
                      mas,
                      seriesDescription: seriesDesc,
                      uploadedImageUrl:
                        !imageUploadBusy && uploadedImageUrl ? uploadedImageUrl : undefined,
                      uploadedImageFileId:
                        !imageUploadBusy && uploadedImageFileId ? uploadedImageFileId : undefined,
                      uploadedImageSizeBytes:
                        !imageUploadBusy && uploadedImageSizeBytes ? uploadedImageSizeBytes : undefined,
                      preliminaryNotes: techNotes || undefined,
                      compressionSyntax: syntax,
                      assignedRadiologistName: assignedRadiologistName || undefined,
                      assignedRadiologistId: radiologistOptions.find(
                        (radiologist) => radiologist.name === assignedRadiologistName
                      )?.id
                    });
                    setUploadedPreviewUrl('');
                    setUploadedFileName('');
                    setUploadedImageUrl('');
                    setUploadedImageFileId('');
                    setUploadedImageSizeBytes(0);
                    setImageUploadError('');
                  }}
                  className="px-5 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl font-bold flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <UploadCloud className="w-4 h-4" /> Complete Acquisition &amp; Assign Radiologist
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
            No CT, MRI, X-Ray, Mammography, Fluoroscopy, or DEXA studies awaiting acquisition yet.
          </div>
        )}

        {/* Recent Uploaded / Acquired Studies */}
        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 font-bold text-sm text-slate-900">
            Acquired Studies ({uploadedOrders.length})
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {uploadedOrders.length === 0 ? (
              <div className="px-5 py-8 text-center text-slate-400">
                No acquired studies yet.
              </div>
            ) : (
              uploadedOrders.map((o) => {
                const p = patients.find((pt) => pt.id === o.patientId);
                return (
                  <div key={o.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-bold text-slate-900">
                        <span className="font-mono text-[#2589FF] mr-2">{o.accessionNumber}</span>
                        {o.examName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {p ? `${p.firstName} ${p.lastName}` : 'Patient'} ·{' '}
                        {o.pacsArchived ? 'PACS archived' : 'Archive pending'} ·{' '}
                        {o.rawSizeMb ? `${o.rawSizeMb} MB` : 'Size not recorded'}
                      </div>
                    </div>
                    <button
                      onClick={() => setPreviewOrderId(o.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-[11px] flex items-center gap-1"
                    >
                      <MonitorPlay className="w-3 h-3" /> Open DICOM
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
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
  }

  // tech_worklist & tech_scheduled
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          {menu === 'tech_scheduled' ? 'Scheduled Modality Examinations' : 'Radiographer Modality Worklist (MWL)'}
        </h2>
        <p className="text-xs text-slate-500">
          Select an examination to verify patient preparation, acquire images and assign the study to a radiologist.
        </p>
      </div>

      <TableSummaryCards
        cards={[
          { label: 'Worklist studies', value: displayList.length, hint: 'Current modality queue', tone: 'brand' },
          {
            label: 'Scheduled',
            value: displayList.filter((order) => order.status === 'scheduled').length,
            hint: 'Waiting for patient arrival',
            tone: 'info'
          },
          {
            label: 'Checked in',
            value: displayList.filter((order) => order.status === 'checked_in').length,
            hint: 'Ready for acquisition',
            tone: 'warning'
          },
          {
            label: 'Acquired',
            value: displayList.filter(
              (order) => order.status === 'acquired' || order.status === 'reported' || order.status === 'verified'
            ).length,
            hint: 'Images already captured',
            tone: 'success'
          }
        ]}
      />

      <TableToolbar
        search={tableSearch}
        onSearchChange={setTableSearch}
        placeholder="Search accession, patient, MRN, modality or examination…"
        resultCount={filteredDisplayList.length}
        resultLabel="examination"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={setDateFrom}
        onDateToChange={setDateTo}
        onClear={() => {
          setTableSearch('');
          setStatusFilter('all');
          setModalityFilter('all');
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

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[680px]">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 font-semibold">Accession</th>
                <th className="py-3 px-4 font-semibold">Patient</th>
                <th className="py-3 px-4 font-semibold">Modality &amp; Exam</th>
                <th className="py-3 px-4 font-semibold">Scheduled Time</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">Reporting</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredDisplayList.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400">
                  {displayList.length === 0
                    ? 'No examinations in this modality worklist.'
                    : 'No examinations match the current search or filters.'}
                </td>
              </tr>
            ) : (
              pagination.paged.map((o) => {
                const p = patients.find((pt) => pt.id === o.patientId);
                return (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{o.accessionNumber}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{p ? `${p.firstName} ${p.lastName}` : 'Patient'}</div>
                      <div className="text-[11px] font-mono text-slate-400">{p?.mrn}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800">
                        <span className="font-mono text-[#2589FF] mr-1.5">{o.modality}</span>
                        {o.examName}
                      </div>
                      <div className="text-[11px] text-slate-500">{o.priority.toUpperCase()}</div>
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
                    <td className="py-3 px-4 text-right">
                      <RowAction
                        variant={o.status === 'verified' ? 'secondary' : 'primary'}
                        disabled={o.status === 'verified'}
                        title={
                          o.status === 'verified'
                            ? 'This study is finalised and cannot be re-acquired'
                            : 'Open the acquisition workstation'
                        }
                        icon={o.status === 'verified' ? <CheckCircle2 className="h-3 w-3" /> : <ScanLine className="h-3 w-3" />}
                        onClick={() => {
                          if (o.status === 'verified') return;
                          setSelectedOrderId(o.id);
                          setActiveMenu('tech_acquisition');
                        }}
                      >
                        {o.status === 'verified' ? 'Finalised' : o.status === 'acquired' || o.status === 'reported' ? 'View / upload' : 'Acquire study'}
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
          total={filteredDisplayList.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      </div>
    </div>
  );
};

