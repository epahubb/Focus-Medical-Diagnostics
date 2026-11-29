import React, { useState, useEffect, useRef } from 'react';
import {
  MonitorPlay,
  FileText,
  ShieldCheck,
  Printer,
  Mic,
  MicOff,
  AlertTriangle,
  History,
  UserPlus,
  CheckCircle2,
  Edit3,
  Lock
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologyOrder } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';
import { roleHasPermission } from '../../../config/rbacCatalog';
import { DicomViewer } from '../../dicom/DicomViewer';

const DiagnosticDicomViewer = React.lazy(() =>
  import('../../dicom/DiagnosticDicomViewer').then((m) => ({ default: m.DiagnosticDicomViewer }))
);
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { RadiologyOverviewDashboard } from './RadiologyOverviewDashboard';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';

interface Props {
  menu: RadiologyNavMenu;
  searchQuery?: string;
}

const STRUCTURED_TEMPLATES: Record<
  string,
  { label: string; findings: string; impression: string; recommendations: string }
> = {
  cxr: {
    label: 'Chest X-Ray (Normal)',
    findings:
      'Lungs: Normal aeration bilaterally. No focal alveolar consolidation, nodule, or cavitation.\nPleura: Sharp bilateral costophrenic angles. No pleural effusion or pneumothorax.\nCardiomediastinal Silhouette: Normal cardiothoracic ratio (<0.50). Central trachea.\nOsseous Structures: Intact ribs, clavicles, and thoracic spine.',
    impression: 'Normal erect PA chest radiograph. No acute cardiopulmonary disease.',
    recommendations: 'Clinical correlation recommended.'
  },
  ct_brain: {
    label: 'Brain CT (Normal)',
    findings:
      'Brain Parenchyma: Normal gray-white matter differentiation. No acute territorial infarction, mass effect, or intracranial hemorrhage.\nVentricles & Cisterns: Symmetric lateral, third, and fourth ventricles. Basal cisterns are patent. No midline shift.\nCalvarium & Paranasal Sinuses: Intact osseous skull vault; clear mastoid air cells and sinuses.',
    impression: 'Unremarkable non-contrast CT examination of the brain.',
    recommendations: 'If focal neurological deficit persists, consider brain MRI with DWI.'
  },
  us_abd: {
    label: 'Abdomen/Pelvis Ultrasound',
    findings:
      'Liver: Normal size and homogeneous parenchymal echogenicity. No focal lesion or intrahepatic biliary dilatation.\nGallbladder & CBD: Normal wall thickness (<3mm), anechoic lumen without calculi. CBD normal caliber.\nKidneys: Normal bilateral renal length and corticomedullary differentiation without hydronephrosis.\nUrinary Bladder: Adequately distended, smooth wall.',
    impression: 'Normal complete abdominal and pelvic ultrasound study.',
    recommendations: 'Routine clinical correlation.'
  },
  mri_spine: {
    label: 'Lumbar Spine MRI',
    findings:
      'Alignment & Marrow: Normal lumbar lordosis and vertebral body heights. Marrow signal is preserved.\nConus & Cauda Equina: Conus medullaris terminates normally at L1 without tethered cord or intradural mass.\nIntervertebral Discs: L1-L2 through L3-L4 discs maintain normal hydration and height. Mild posterior disc bulge at L4-L5 without severe central canal stenosis.',
    impression: 'Mild L4-L5 degenerative disc desiccation and shallow bulge without high-grade nerve root compression.',
    recommendations: 'Correlate with dermatomal clinical symptoms; conservative physiotherapy.'
  },
  mammo: {
    label: 'Mammography (BI-RADS 1)',
    findings:
      'Breast Density: Scattered areas of fibroglandular density (ACR Category B).\nFindings: Bilateral CC and MLO views reveal symmetric breast parenchyma without suspicious mass, architectural distortion, or clustered microcalcifications.',
    impression: 'BI-RADS Category 1: Negative screening mammogram.',
    recommendations: 'Continue routine annual screening mammography.'
  },
  dexa: {
    label: 'DEXA Bone Density',
    findings:
      'Lumbar Spine (L1-L4) BMD: 1.084 g/cm² (T-score: -0.4).\nLeft Femoral Neck BMD: 0.912 g/cm² (T-score: -0.6).\nTotal Hip BMD: 0.965 g/cm² (T-score: -0.3).',
    impression: 'Normal bone mineral density per WHO classification criteria (T-score > -1.0).',
    recommendations: 'Maintain adequate dietary calcium/vitamin D intake and weight-bearing exercise.'
  }
};

export const RadiologistViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const { currentTenant, authenticatedUser, currentUser, availableUsers, patients, radiologyOrders, verifyRadiologyOrder } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    activeBranchId,
    selectedViewerOrderId,
    setSelectedViewerOrderId,
    setActiveMenu,
    staffUsers,
    assignStudyToRadiologist,
    saveDraftReport,
    saveViewerAnnotation,
    updateViewerAnnotation,
    deleteViewerAnnotation,
    clearTemporaryAnnotations,
    saveDicomMeasurement,
    updateDicomMeasurement,
    deleteDicomMeasurement,
    savePresentationState,
    deletePresentationState,
    saveKeyImage,
    removeKeyImage,
    appendMeasurementsToReport,
    saveVoiceReportNote,
    deleteVoiceReportNote,
    modalities,
    settings,
    addModalityDevice,
    runDicomEcho,
    importImagesToStudySeries,
    createSharedLink,
    pushToast
  } = useRadiology();

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const myAssignedOrders = tenantOrders.filter((o) => isStudyAssignedToClinician(o, activeUser));
  const selectedOrder =
    tenantOrders.find((o) => o.id === selectedViewerOrderId) ||
    myAssignedOrders.find((o) => o.status === 'acquired' || o.status === 'reported') ||
    myAssignedOrders[0] ||
    tenantOrders.find((o) => o.status === 'acquired' || o.status === 'reported') ||
    tenantOrders[0] ||
    null;

  const [modalityFilter, setModalityFilter] = useState<string>('all');
  const [findings, setFindings] = useState('');
  const [impression, setImpression] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [isCriticalFinding, setIsCriticalFinding] = useState(false);
  const [isAmending, setIsAmending] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState('');
  const [printOrder, setPrintOrder] = useState<RadiologyOrder | null>(null);

  // Voice Dictation state
  const [isDictating, setIsDictating] = useState(false);
  const [viewerMode, setViewerMode] = useState<'diagnostic' | 'reference'>('diagnostic');
  const [dictationTarget, setDictationTarget] = useState<'findings' | 'impression'>('findings');
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (selectedOrder) {
      setFindings(selectedOrder.findings || '');
      setImpression(selectedOrder.impression || '');
      setRecommendations(selectedOrder.recommendations || '');
      setIsCriticalFinding(Boolean(selectedOrder.isCriticalFinding));
      setIsAmending(false);
      setAmendmentReason('');
    } else {
      setFindings('');
      setImpression('');
      setRecommendations('');
      setIsCriticalFinding(false);
      setIsAmending(false);
      setAmendmentReason('');
    }
  }, [
    selectedOrder?.id,
    selectedOrder?.findings,
    selectedOrder?.impression,
    selectedOrder?.recommendations,
    selectedOrder?.isCriticalFinding
  ]);

  const stopDictation = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsDictating(false);
  };

  const toggleVoiceDictation = () => {
    if (isDictating) {
      stopDictation();
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      // Graceful browser fallback clinical dictation snippet
      const samplePhrase =
        dictationTarget === 'findings'
          ? ' Dictated note: No acute focal lesion or mass effect demonstrated across the visualised planes.'
          : ' No acute pathology identified.';
      if (dictationTarget === 'findings') {
        setFindings((prev) => (prev ? `${prev}${samplePhrase}` : samplePhrase.trim()));
      } else {
        setImpression((prev) => (prev ? `${prev}${samplePhrase}` : samplePhrase.trim()));
      }
      pushToast('info', 'Inserted clinical voice dictation snippet (Web Speech API unavailable in sandbox)');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event: any) => {
        const transcript = Array.from(event.results)
          .slice(event.resultIndex)
          .map((r: any) => r[0]?.transcript || '')
          .join(' ')
          .trim();
        if (!transcript) return;
        if (dictationTarget === 'findings') {
          setFindings((prev) => (prev ? `${prev} ${transcript}` : transcript));
        } else {
          setImpression((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setIsDictating(false);
      rec.onend = () => setIsDictating(false);
      rec.start();
      recognitionRef.current = rec;
      setIsDictating(true);
      pushToast('info', `Microphone listening for ${dictationTarget}...`);
    } catch {
      setIsDictating(false);
    }
  };

  const filteredOrders = tenantOrders.filter((o) => {
    const pat = patients.find((p) => p.id === o.patientId);
    const patName = pat ? `${pat.firstName} ${pat.lastName}`.toLowerCase() : '';
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      o.accessionNumber.toLowerCase().includes(q) ||
      o.examName.toLowerCase().includes(q) ||
      patName.includes(q);
    const matchMod = modalityFilter === 'all' || o.modality === modalityFilter;
    return matchSearch && matchMod;
  });

  const radiologistStaff = staffUsers.filter((u) => u.role === 'Consultant Radiologist' || u.role === 'Radiology Admin');
  const assignableClinicians = React.useMemo(() => {
    const map = new Map<string, { id?: string; name: string }>();
    availableUsers
      .filter(
        (u) =>
          u.tenantId === currentTenant.id &&
          u.status !== 'suspended' &&
          (u.role === 'radiologist' || u.role === 'org_admin')
      )
      .forEach((u) => {
        map.set(u.name.trim().toLowerCase(), { id: u.id, name: u.name });
      });
    radiologistStaff.forEach((r) => {
      const key = r.name.trim().toLowerCase();
      if (!map.has(key)) {
        map.set(key, { name: r.name });
      }
    });
    if (activeUser?.name && !map.has(activeUser.name.trim().toLowerCase())) {
      map.set(activeUser.name.trim().toLowerCase(), { id: activeUser.id, name: activeUser.name });
    }
    return Array.from(map.values());
  }, [availableUsers, currentTenant.id, radiologistStaff, activeUser]);

  if (menu === 'rad_dashboard') {
    return (
      <RadiologyOverviewDashboard
        title="Radiologist Interpretation Console"
        subtitle="Prioritised reading worklist, diagnostic DICOM viewer with MPR/comparison, and structured reporting."
      />
    );
  }

  if (menu === 'rad_viewer') {
    const activePatient = selectedOrder ? patients.find((p) => p.id === selectedOrder.patientId) : undefined;
    const canViewSelectedDicom = selectedOrder ? isStudyAssignedToClinician(selectedOrder, activeUser) : false;

    return (
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0D1218] p-3.5 text-slate-200 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold text-slate-300">Active Study:</span>
            <select
              value={selectedOrder?.id || ''}
              onChange={(e) => setSelectedViewerOrderId(e.target.value)}
              className="max-w-md rounded-xl border border-slate-700 bg-[#0A0F14] px-3 py-1.5 text-xs font-semibold text-slate-100"
            >
              {tenantOrders.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                const assigned = isStudyAssignedToClinician(o, activeUser);
                return (
                  <option key={o.id} value={o.id}>
                    {assigned ? '✓ ' : '🔒 '}
                    {o.accessionNumber} · {o.modality} · {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} — {o.examName}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex items-center gap-2 text-xs flex-wrap">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-2.5 py-1 text-[11px] font-bold text-teal-200">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
              Diagnostic DICOM
            </span>
            <span className="text-slate-400">
              Status: <strong className="text-slate-200 capitalize">{selectedOrder?.status.replace('_', ' ')}</strong>
            </span>
            {selectedOrder && canViewSelectedDicom && (
              <button
                onClick={() => setActiveMenu('rad_reporting')}
                className="px-3.5 py-1.5 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" /> Report This Study
              </button>
            )}
          </div>
        </div>

        {selectedOrder ? (
          canViewSelectedDicom ? (
            viewerMode === 'diagnostic' ? (
              <React.Suspense
                fallback={
                  <div className="rounded-2xl border border-slate-800 bg-[#0B0F12] min-h-[480px] flex items-center justify-center text-sm text-slate-300">
                    Loading DICOM engine…
                  </div>
                }
              >
                <DiagnosticDicomViewer
                  order={selectedOrder}
                  patientName={
                    activePatient
                      ? `${activePatient.firstName} ${activePatient.lastName}`.trim()
                      : undefined
                  }
                  patientMrn={activePatient?.mrn}
                  patientDob={activePatient?.dateOfBirth}
                  patientSex={activePatient?.gender}
                  priorStudies={tenantOrders
                    .filter(
                      (order) =>
                        order.id !== selectedOrder.id &&
                        order.patientId === selectedOrder.patientId &&
                        Boolean(order.studyInstanceUid)
                    )
                    .sort(
                      (a, b) =>
                        new Date(b.scheduledDate).getTime() - new Date(a.scheduledDate).getTime()
                    )
                    .map((order) => ({
                      id: order.id,
                      accessionNumber: order.accessionNumber,
                      studyDate: new Date(order.scheduledDate).toLocaleDateString(),
                      modality: order.modality,
                      description: order.examName,
                      studyInstanceUid: order.studyInstanceUid
                    }))}
                  onSendToReport={(summary) => appendMeasurementsToReport(selectedOrder.id, summary)}
                  onSaveDraftReport={(findings, impression, recommendations) =>
                    saveDraftReport(
                      selectedOrder.id,
                      findings,
                      impression,
                      recommendations || '',
                      false
                    )
                  }
                  onSaveMeasurement={(measurement) =>
                    saveDicomMeasurement(selectedOrder.id, measurement)
                  }
                  onDeleteMeasurement={(measurementId) =>
                    deleteDicomMeasurement(selectedOrder.id, measurementId)
                  }
                  onOpenFullReport={() => setActiveMenu('rad_reporting')}
                />
              </React.Suspense>
            ) : (
            <DicomViewer
              order={selectedOrder}
              patient={activePatient}
              availableStudies={myAssignedOrders}
              currentUserName={activeUser.name}
              defaultBranchId={activeBranchId}
              onOpenReporting={() => setActiveMenu('rad_reporting')}
              onSaveAnnotation={(ann) => saveViewerAnnotation(selectedOrder.id, ann)}
              onUpdateAnnotation={(ann) => updateViewerAnnotation(selectedOrder.id, ann)}
              onDeleteAnnotation={(annId) => deleteViewerAnnotation(selectedOrder.id, annId)}
              onClearTempAnnotations={(sliceIdx) => clearTemporaryAnnotations(selectedOrder.id, sliceIdx)}
              onSaveMeasurement={(meas) => saveDicomMeasurement(selectedOrder.id, meas)}
              onUpdateMeasurement={(meas) => updateDicomMeasurement(selectedOrder.id, meas)}
              onDeleteMeasurement={(measId) => deleteDicomMeasurement(selectedOrder.id, measId)}
              onSavePresentationState={(ps) => savePresentationState(selectedOrder.id, ps)}
              onDeletePresentationState={(psId) => deletePresentationState(selectedOrder.id, psId)}
              onSaveKeyImage={(ki) => saveKeyImage(selectedOrder.id, ki)}
              onRemoveKeyImage={(kiId) => removeKeyImage(selectedOrder.id, kiId)}
              onSendToReport={(summary) => appendMeasurementsToReport(selectedOrder.id, summary)}
              onSaveDraftReport={(f, i, r, crit) => saveDraftReport(selectedOrder.id, f, i, r, crit)}
              onVerifyReport={(f, i, r, crit) =>
                verifyRadiologyOrder(selectedOrder.id, f, i, r, activeUser.name, {
                  isCriticalFinding: crit
                })
              }
              onSaveVoiceNote={(note) => saveVoiceReportNote(selectedOrder.id, note)}
              onDeleteVoiceNote={(noteId) => deleteVoiceReportNote(selectedOrder.id, noteId)}
              modalities={modalities}
              pacsEndpoint={settings.orthancEndpoint}
              onConnectModality={addModalityDevice}
              onTestModalityEcho={runDicomEcho}
              onIngestMachineImages={(payload) => importImagesToStudySeries(selectedOrder.id, payload)}
              onShareStudy={(recipient, scope) => createSharedLink(selectedOrder, recipient, scope)}
            />
            )
          ) : (
            <div className="bg-white rounded-2xl border border-amber-200 p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h3 className="text-base font-bold text-slate-900">
                  DICOM Viewer Restricted to Assigned Clinician
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Study <strong className="font-mono">{selectedOrder.accessionNumber}</strong> ({selectedOrder.examName}) is assigned to{' '}
                  <strong>{selectedOrder.assignedRadiologist || 'Unassigned'}</strong>. Only the assigned clinician can open its interactive DICOM workstation and interpret this study.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {myAssignedOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedViewerOrderId(myAssignedOrders[0].id)}
                    className="px-4 py-2 rounded-xl bg-[#2589FF] hover:bg-blue-600 text-white text-xs font-bold"
                  >
                    Open My Assigned Study ({myAssignedOrders[0].accessionNumber})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveMenu('rad_worklist')}
                  className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold"
                >
                  Return to Reading Worklist
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
            No imaging studies available to view.
          </div>
        )}
      </div>
    );
  }

  if (menu === 'rad_reporting') {
    const activePatient = selectedOrder ? patients.find((p) => p.id === selectedOrder.patientId) : null;
    const isAssignedReporter = selectedOrder ? isStudyAssignedToClinician(selectedOrder, activeUser) : false;
    const canEdit = selectedOrder ? isAssignedReporter && (selectedOrder.status !== 'verified' || isAmending) : false;

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Structured Radiology Reporting Station</h2>
            <p className="text-xs text-slate-500">
              Modality templates, clinical voice dictation, critical finding alerts, sign-off verification, and versioned amendments.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={selectedOrder?.id || ''}
              onChange={(e) => setSelectedViewerOrderId(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 max-w-xs"
            >
              {tenantOrders.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                const assigned = isStudyAssignedToClinician(o, activeUser);
                return (
                  <option key={o.id} value={o.id}>
                    {assigned ? '✓ ' : '🔒 '}
                    {o.accessionNumber} · {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} ({o.status})
                  </option>
                );
              })}
            </select>
            {selectedOrder && isAssignedReporter && (
              <button
                onClick={() => setActiveMenu('rad_viewer')}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <MonitorPlay className="w-3.5 h-3.5" /> View DICOM
              </button>
            )}
          </div>
        </div>

        {selectedOrder && !isAssignedReporter && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Reporting Locked — Study Not Assigned to You</div>
                <div className="text-amber-800 mt-0.5">
                  Study <span className="font-mono font-semibold">{selectedOrder.accessionNumber}</span> is currently assigned to{' '}
                  <strong>{selectedOrder.assignedRadiologist || 'Unassigned'}</strong>. Only the assigned clinician can write, save drafts, verify, or amend this report.
                </div>
              </div>
            </div>
            {myAssignedOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedViewerOrderId(myAssignedOrders[0].id)}
                className="px-3 py-1.5 rounded-xl bg-amber-900 text-white font-bold shrink-0 self-start sm:self-center"
              >
                Switch to My Study
              </button>
            )}
          </div>
        )}

        {selectedOrder ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Clinical Context & Ultrasound Measurements */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs">
                <div className="border-b border-slate-100 pb-2.5">
                  <div className="font-mono text-[11px] text-[#2589FF] font-bold">
                    {selectedOrder.accessionNumber} · {selectedOrder.modality}
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{selectedOrder.examName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Patient</div>
                  <div className="font-bold text-slate-900">
                    {activePatient ? `${activePatient.firstName} ${activePatient.lastName}` : 'Patient'} ·{' '}
                    <span className="font-mono font-normal text-slate-500">{activePatient?.mrn}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {activePatient?.gender} · {activePatient?.age} yrs · Referring: {selectedOrder.referringDoctor}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Clinical History / Indication</div>
                  <div className="text-slate-700 leading-relaxed mt-0.5">{selectedOrder.clinicalHistory}</div>
                </div>

                {selectedOrder.preliminaryNotes && (
                  <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-100">
                    <div className="font-bold text-sky-900 text-[11px] mb-1">Sonographer / Tech Notes</div>
                    <div className="text-sky-800 leading-relaxed">{selectedOrder.preliminaryNotes}</div>
                  </div>
                )}

                {selectedOrder.ultrasoundMeasurements && selectedOrder.ultrasoundMeasurements.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="font-bold text-slate-800 text-[11px]">Ultrasound Biometry Measurements</div>
                    {selectedOrder.ultrasoundMeasurements.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">{m.parameter}</span>
                        <span className="font-mono font-bold text-slate-900">
                          {m.value} {m.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedOrder.measurements && selectedOrder.measurements.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 text-[11px]">DICOM Viewer Measurements ({selectedOrder.measurements.length})</span>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          const txt = selectedOrder.measurements!
                            .map((m) => `- ${m.label} (Slice ${m.sliceIndex + 1}): ${m.valueText} ${m.unit}`)
                            .join('\n');
                          setFindings((prev) => (prev ? `${prev}\n\n[DICOM Measurements]\n${txt}` : `[DICOM Measurements]\n${txt}`));
                          pushToast('success', 'Inserted DICOM measurements into Findings');
                        }}
                        className="text-[11px] font-semibold text-[#2589FF] hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Insert All
                      </button>
                    </div>
                    {selectedOrder.measurements.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-600 truncate pr-2">{m.label} (F{m.sliceIndex + 1})</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums shrink-0">
                          {m.valueText} {m.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {selectedOrder.annotations && selectedOrder.annotations.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 text-[11px]">
                        Diagnostic Annotations ({selectedOrder.annotations.length})
                      </span>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => {
                          const txt = selectedOrder.annotations!
                            .map((a) => {
                              const cat = (a.category || 'finding').toUpperCase();
                              const site = a.anatomicalSite ? ` @ ${a.anatomicalSite}` : '';
                              const det = a.details ? ` — ${a.details}` : '';
                              return `- [${cat}${site}] (Slice ${a.sliceIndex + 1}): ${a.text || a.annotationType || 'Annotation'}${det}`;
                            })
                            .join('\n');
                          setFindings((prev) =>
                            prev ? `${prev}\n\n[Diagnostic Annotations]\n${txt}` : `[Diagnostic Annotations]\n${txt}`
                          );
                          pushToast('success', 'Inserted annotations into Findings');
                        }}
                        className="text-[11px] font-semibold text-[#2589FF] hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Insert All
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {selectedOrder.annotations.map((a) => (
                        <div key={a.id} className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                a.category === 'critical'
                                  ? 'bg-rose-100 text-rose-700'
                                  : a.category === 'followup'
                                  ? 'bg-amber-100 text-amber-800'
                                  : a.category === 'landmark'
                                  ? 'bg-sky-100 text-sky-700'
                                  : 'bg-teal-100 text-teal-800'
                              }`}
                            >
                              {a.category || 'finding'}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">Slice {a.sliceIndex + 1}</span>
                          </div>
                          <div className="font-semibold text-slate-800">{a.text || a.annotationType || 'Annotation'}</div>
                          {a.anatomicalSite && <div className="text-[10px] text-slate-500">Site: {a.anatomicalSite}</div>}
                          {a.details && <div className="text-[10px] text-slate-600 leading-snug">{a.details}</div>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedOrder.voiceNotes && selectedOrder.voiceNotes.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="font-bold text-slate-800 text-[11px]">
                      Recorded Voice Memos ({selectedOrder.voiceNotes.length})
                    </div>
                    <div className="space-y-2">
                      {selectedOrder.voiceNotes.map((vn) => (
                        <div key={vn.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200/70 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-slate-800 truncate pr-2">{vn.label}</span>
                            <span className="font-mono text-[10px] text-slate-500 shrink-0">{vn.durationSec}s</span>
                          </div>
                          {vn.audioUrl && <audio controls src={vn.audioUrl} className="w-full h-7" />}
                          {vn.transcript && (
                            <div className="flex items-start justify-between gap-2 text-[10px] text-slate-600">
                              <span className="line-clamp-2">{vn.transcript}</span>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => {
                                  setFindings((prev) => (prev ? `${prev}\n${vn.transcript}` : vn.transcript || ''));
                                  pushToast('success', 'Inserted voice note transcript');
                                }}
                                className="text-[#2589FF] font-semibold shrink-0 hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                Insert
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedOrder.keyImages && selectedOrder.keyImages.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="font-bold text-slate-800 text-[11px]">Key Images Attached ({selectedOrder.keyImages.length})</div>
                    <div className="grid grid-cols-2 gap-2">
                      {selectedOrder.keyImages.map((ki) => (
                        <div key={ki.id} className="rounded-lg border border-slate-200 overflow-hidden bg-slate-950">
                          <img src={ki.dataUrl} alt={ki.caption} className="w-full h-16 object-cover" />
                          <div className="px-1.5 py-1 text-[10px] font-mono text-slate-200 truncate">{ki.caption}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Version History */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <History className="w-4 h-4 text-[#2589FF]" />
                  Report Version History ({selectedOrder.reportVersions?.length || 0})
                </div>
                {selectedOrder.reportVersions && selectedOrder.reportVersions.length > 0 ? (
                  <div className="space-y-2">
                    {[...selectedOrder.reportVersions].reverse().map((v) => (
                      <div key={v.version} className="p-2.5 rounded-xl bg-[#F8FAFD] border border-slate-100">
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-slate-800">
                            v{v.version} · {v.status.toUpperCase()}
                          </span>
                          <span className="text-slate-400">{new Date(v.timestamp).toLocaleString()}</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">Author: {v.author}</div>
                        {v.amendmentReason && (
                          <div className="text-[11px] text-amber-700 mt-0.5">Reason: {v.amendmentReason}</div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400">No signed versions recorded yet.</div>
                )}
              </div>
            </div>

            {/* Right Structured Report Editor */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-800">Templates:</span>
                  {Object.entries(STRUCTURED_TEMPLATES).map(([key, tpl]) => (
                    <button
                      key={key}
                      disabled={!canEdit}
                      onClick={() => {
                        setFindings(tpl.findings);
                        setImpression(tpl.impression);
                        setRecommendations(tpl.recommendations);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#F6F8FC] hover:bg-blue-50 text-slate-700 hover:text-[#2589FF] text-[11px] font-semibold border border-slate-200/70 disabled:opacity-40"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>

                {/* Voice Dictation Controls */}
                <div className="flex items-center gap-1.5">
                  <select
                    disabled={!canEdit}
                    value={dictationTarget}
                    onChange={(e) => setDictationTarget(e.target.value as any)}
                    className="border border-slate-200 rounded-lg px-2 py-1 text-[11px]"
                  >
                    <option value="findings">Dictate → Findings</option>
                    <option value="impression">Dictate → Impression</option>
                  </select>
                  <button
                    disabled={!canEdit}
                    onClick={toggleVoiceDictation}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40 ${
                      isDictating ? 'bg-rose-600 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                    }`}
                  >
                    {isDictating ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#2589FF]" />}
                    {isDictating ? 'Stop Dictation' : 'Voice Dictate'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">Detailed Findings</label>
                <textarea
                  rows={7}
                  disabled={!canEdit}
                  value={findings}
                  onChange={(e) => setFindings(e.target.value)}
                  placeholder="Enter structured anatomical observations, measurements, and comparison with prior studies..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-mono leading-relaxed focus:outline-[#2589FF] disabled:bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">Impression (Diagnostic Conclusion)</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={impression}
                  onChange={(e) => setImpression(e.target.value)}
                  placeholder="Primary radiological diagnosis / BI-RADS or critical conclusion..."
                  className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:outline-[#2589FF] disabled:bg-slate-50"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">Recommendations / Follow-Up</label>
                  <input
                    disabled={!canEdit}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    placeholder="Recommended clinical correlation or repeat interval..."
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:outline-[#2589FF] disabled:bg-slate-50"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2.5 cursor-pointer p-2.5 rounded-xl border border-rose-200/80 bg-rose-50/50 w-full">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={isCriticalFinding}
                      onChange={(e) => setIsCriticalFinding(e.target.checked)}
                      className="accent-rose-600 w-4 h-4"
                    />
                    <span className="text-xs font-bold text-rose-800 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      Critical Finding (Auto-Notify Clinician)
                    </span>
                  </label>
                </div>
              </div>

              {isAmending && (
                <div>
                  <label className="block text-xs font-bold text-amber-800 mb-1">Mandatory Amendment Reason</label>
                  <input
                    value={amendmentReason}
                    onChange={(e) => setAmendmentReason(e.target.value)}
                    placeholder="e.g. Addendum following comparison with prior 2025 CT chest"
                    className="w-full border border-amber-300 bg-amber-50/40 rounded-xl px-3.5 py-2 text-xs"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <div className="text-xs text-slate-500">
                  {selectedOrder.status === 'verified' ? (
                    <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Signed by {selectedOrder.verifiedBy} · {new Date(selectedOrder.verifiedAt!).toLocaleString()}
                    </span>
                  ) : (
                    <span>Assigned to {selectedOrder.assignedRadiologist || activeUser.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {selectedOrder.status === 'verified' && !isAmending && (
                    <>
                      {isAssignedReporter && (
                        <button
                          onClick={() => setIsAmending(true)}
                          className="px-3.5 py-2 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Issue Amendment
                        </button>
                      )}
                      <button
                        onClick={() => setPrintOrder(selectedOrder)}
                        className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                      >
                        <Printer className="w-3.5 h-3.5" /> PDF / Print Report
                      </button>
                    </>
                  )}

                  {canEdit && (
                    <>
                      <button
                        onClick={() =>
                          saveDraftReport(selectedOrder.id, findings, impression, recommendations, isCriticalFinding)
                        }
                        className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold"
                      >
                        Save Draft
                      </button>
                      <button
                        onClick={() => {
                          if (isAmending && amendmentReason.trim().length < 3) {
                            pushToast('error', 'Please provide an amendment reason (at least 3 characters).');
                            return;
                          }
                          verifyRadiologyOrder(
                            selectedOrder.id,
                            findings || 'No acute radiological abnormality identified.',
                            impression || 'Unremarkable study.',
                            recommendations || 'Clinical correlation recommended.',
                            activeUser.name,
                            {
                              isCriticalFinding,
                              amendmentReason: isAmending ? amendmentReason.trim() : undefined
                            }
                          );
                          setIsAmending(false);
                          pushToast('success', `Report ${isAmending ? 'amended' : 'verified'} and signed for ${selectedOrder.accessionNumber}`);
                        }}
                        className="px-5 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {isAmending ? 'Sign Amended Report' : 'Approve & Verify Report'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
            No imaging study available for reporting yet.
          </div>
        )}

        {printOrder && (
          <MedicalReportPrintModal
            type="radiology"
            tenant={currentTenant}
            patient={patients.find((p) => p.id === printOrder.patientId)}
            radiologyOrder={printOrder}
            onClose={() => setPrintOrder(null)}
          />
        )}
      </div>
    );
  }

  if (menu === 'rad_notifications') {
    return <PortalNotificationsView title="Radiologist Notifications" />;
  }
  if (menu === 'rad_profile') {
    return <PortalProfileView title="Radiologist Profile" />;
  }

  // Worklist, Assigned Studies, Report History
  const listOrders = filteredOrders.filter((o) => {
    if (menu === 'rad_assigned') return Boolean(o.assignedRadiologist) && o.status !== 'verified';
    if (menu === 'rad_verified' || menu === 'rad_history') return o.status === 'verified';
    return o.status !== 'verified';
  });
  const canAssignStudies = roleHasPermission(
    activeUser.role,
    'radiology.study.assign',
    currentTenant.rolePermissions
  );
  const unassignedStudyCount = listOrders.filter((o) => !o.assignedRadiologist).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {menu === 'rad_assigned'
              ? 'Assigned Reading Studies'
              : menu === 'rad_verified' || menu === 'rad_history'
              ? 'Report History & Verified Radiology Reports'
              : 'Radiologist Interpretation Worklist'}
          </h2>
          <p className="text-xs text-slate-500">
            Click any study to launch the Web DICOM Viewer or open the Structured Reporting console.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {['all', 'CT', 'MR', 'DX', 'US', 'MG', 'RF', 'DXA'].map((mod) => (
            <button
              key={mod}
              onClick={() => setModalityFilter(mod)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                modalityFilter === mod ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {mod === 'all' ? 'All' : mod}
            </button>
          ))}
        </div>
      </div>

      {canAssignStudies && unassignedStudyCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            <strong>{unassignedStudyCount}</strong> study{unassignedStudyCount === 1 ? '' : 'ies'} still
            need a radiologist. Use the <strong>Assigned Radiologist</strong> column below to assign each
            study before reporting.
          </span>
          <span className="inline-flex items-center gap-1 font-bold uppercase tracking-wide text-[10px] text-amber-700">
            <UserPlus className="w-3.5 h-3.5" /> Assign Study
          </span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4 font-semibold">Accession &amp; Priority</th>
                <th className="py-3 px-4 font-semibold">Patient</th>
                <th className="py-3 px-4 font-semibold">Examination</th>
                <th className="py-3 px-4 font-semibold">Assigned Radiologist</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {listOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No studies found in this queue.
                  </td>
                </tr>
              ) : (
                listOrders.map((o) => {
                  const pat = patients.find((p) => p.id === o.patientId);
                  const assignedToMe = isStudyAssignedToClinician(o, activeUser);
                  return (
                    <tr key={o.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-slate-900">{o.accessionNumber}</div>
                        <div
                          className={`text-[11px] font-mono font-bold uppercase ${
                            o.priority === 'stat'
                              ? 'text-rose-600'
                              : o.priority === 'urgent'
                              ? 'text-amber-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {o.priority} · {o.modality}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">{pat?.mrn}</div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-slate-800">{o.examName}</div>
                        <div className="text-[11px] text-slate-500 truncate">{o.clinicalHistory}</div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        {roleHasPermission(
                          activeUser.role,
                          'radiology.study.assign',
                          currentTenant.rolePermissions
                        ) ? (
                          <select
                            value={o.assignedRadiologist || ''}
                            onChange={(e) => {
                              const selectedName = e.target.value;
                              const clinician = assignableClinicians.find((c) => c.name === selectedName);
                              assignStudyToRadiologist(o.id, selectedName, clinician?.id);
                            }}
                            className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] bg-white"
                          >
                            <option value="">Unassigned</option>
                            {assignableClinicians.map((r) => (
                              <option key={r.id || r.name} value={r.name}>
                                {r.name}
                                {r.name.trim().toLowerCase() === activeUser.name.trim().toLowerCase() ? ' (You)' : ''}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="text-[11px] font-semibold text-slate-700">
                            {o.assignedRadiologist || 'Unassigned'}
                          </div>
                        )}
                        <div
                          className={`text-[10px] font-semibold flex items-center gap-1 ${
                            assignedToMe ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {assignedToMe ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" /> Assigned to you
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" /> {o.assignedRadiologist ? `Locked to ${o.assignedRadiologist}` : 'Unassigned'}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold capitalize ${
                            o.status === 'verified'
                              ? 'text-emerald-700'
                              : o.status === 'acquired' || o.status === 'reported'
                              ? 'text-[#2589FF]'
                              : 'text-amber-700'
                          }`}
                        >
                          {o.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          disabled={!assignedToMe}
                          title={
                            assignedToMe
                              ? 'Open DICOM Viewer'
                              : `Locked: only ${o.assignedRadiologist || 'the assigned clinician'} can access DICOM`
                          }
                          onClick={() => {
                            setSelectedViewerOrderId(o.id);
                            setActiveMenu('rad_viewer');
                          }}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 ${
                            assignedToMe
                              ? 'bg-slate-900 hover:bg-slate-800 text-white'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {assignedToMe ? <MonitorPlay className="w-3 h-3" /> : <Lock className="w-3 h-3" />} DICOM
                        </button>
                        <button
                          disabled={!assignedToMe}
                          title={
                            assignedToMe
                              ? 'Open Reporting Station'
                              : `Locked: only ${o.assignedRadiologist || 'the assigned clinician'} can write/edit this report`
                          }
                          onClick={() => {
                            setSelectedViewerOrderId(o.id);
                            setActiveMenu('rad_reporting');
                          }}
                          className={`px-2.5 py-1.5 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 ${
                            assignedToMe
                              ? 'bg-[#2589FF] hover:bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {assignedToMe ? <FileText className="w-3 h-3" /> : <Lock className="w-3 h-3" />}{' '}
                          {o.status === 'verified' ? 'View/Amend' : 'Report'}
                        </button>
                        {o.status === 'verified' && (
                          <button
                            onClick={() => setPrintOrder(o)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-[11px] inline-flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" /> PDF
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {printOrder && (
        <MedicalReportPrintModal
          type="radiology"
          tenant={currentTenant}
          patient={patients.find((p) => p.id === printOrder.patientId)}
          radiologyOrder={printOrder}
          onClose={() => setPrintOrder(null)}
        />
      )}
    </div>
  );
};
