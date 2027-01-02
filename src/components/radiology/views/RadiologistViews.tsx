import React, { Suspense, useState, useEffect, useRef } from 'react';
import {
  MonitorPlay,
  FileText,
  FileUp,
  Download,
  ShieldCheck,
  Printer,
  Mic,
  MicOff,
  AlertTriangle,
  History,
  CheckCircle2,
  Edit3,
  Lock
} from 'lucide-react';
import { RadiologyNavMenu } from '../../../types/radiology';
import { RadiologyOrder, RadiologyReportTemplate, ReportTemplateHeadings } from '../../../types';
import { useApp } from '../../../context/AppContext';
import { isStudyAssignedToClinician, useRadiology } from '../../../context/RadiologyContext';

const DiagnosticDicomViewer = React.lazy(() =>
  import('../../dicom/DiagnosticDicomViewer').then((m) => ({ default: m.DiagnosticDicomViewer }))
);
import { DiagnosticImageReportModal } from '../../dicom/DiagnosticImageReportModal';
import { MedicalReportPrintModal } from '../../common/MedicalReportPrintModal';
import { CombinedRadiologyReportEditor } from './CombinedRadiologyReportEditor';
import { getRadiologyReportGroupOrders } from '../../../utils/radiologyReportGroup';
import { ReportingCommissionsView } from '../../compensation/ReportingCommissionsView';
import { CardiologyStudyTools } from './CardiologyStudyTools';
import type { CardiologyStudyData } from '../../../types';
import { RichTextEditor } from '../../common/RichTextEditor';
import { RichText } from '../../common/RichText';
import { RowAction } from '../../common/RowAction';
import {
  appendTextToRichText,
  hasNarrativeContent,
  splitLegacyCombinedFindings
} from '../../../utils/richText';
import {
  buildTemplateFieldValues,
  getActiveTemplatesForProcedure,
  getTemplateHeadings,
  hasExistingReportDraft,
  resolveDefaultReportTemplate,
  resolveReportHeadings
} from '../../../utils/radiologyReportTemplates';
import { ClinicalWorkspaceDashboardView } from './RoleDashboardViews';
import { PortalNotificationsView, PortalProfileView } from './PortalAccountViews';
import { RadiologistWorklist } from './RadiologistWorklist';
import { RadiologistReportHistory } from './RadiologistReportHistory';
import { MyReportTemplatesView } from './MyReportTemplatesView';
import { RadiologyExternalReportModal } from './RadiologyExternalReportModal';
import { downloadPrivateDocument } from '../../../utils/documentDownload';
import {
  getReportingStatus,
  REPORTING_STATUS_LABELS,
  REPORTING_STATUS_STYLES
} from '../../../utils/radiologyReporting';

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
      'Lumbar Spine (L1-L4) BMD: 1.084 g/cm2 (T-score: -0.4).\nLeft Femoral Neck BMD: 0.912 g/cm2 (T-score: -0.6).\nTotal Hip BMD: 0.965 g/cm2 (T-score: -0.3).',
    impression: 'Normal bone mineral density per WHO classification criteria (T-score > -1.0).',
    recommendations: 'Maintain adequate dietary calcium/vitamin D intake and weight-bearing exercise.'
  }
};

const CARDIOLOGY_TEMPLATES: typeof STRUCTURED_TEMPLATES = {
  echo_normal: {
    label: 'Echocardiography (Normal)',
    findings:
      'Left Ventricle: Normal chamber size and wall thickness. LVEF 62% by biplane Simpson method. No regional wall motion abnormality.\nRight Ventricle: Normal size and systolic function. TAPSE 22 mm.\nValves: Normal leaflet morphology and mobility. No significant stenosis or regurgitation.\nAtria: Normal left and right atrial dimensions.\nPericardium: No pericardial effusion or thickening.',
    impression: 'Normal transthoracic echocardiogram with preserved biventricular function.',
    recommendations: 'Clinical correlation; repeat echocardiography if symptoms change.'
  },
  ecg_normal: {
    label: 'ECG (Normal Sinus Rhythm)',
    findings:
      'Rhythm: Sinus rhythm at 72 bpm.\nAxis: Normal electrical axis.\nIntervals: PR 160 ms, QRS 88 ms, QTc 420 ms.\nMorphology: Normal P waves and QRS complexes. No ST-segment elevation or depression. No T-wave inversion.\nR-wave progression: Normal precordial progression.',
    impression: 'Normal 12-lead ECG in sinus rhythm. No acute ischaemic changes or arrhythmia.',
    recommendations: 'Clinical correlation.'
  },
  stress_normal: {
    label: 'Exercise Stress Test (Normal)',
    findings:
      'Protocol: Bruce treadmill protocol, 9.5 minutes achieved.\nHaemodynamics: Resting BP 124/78 mmHg, peak BP 178/86 mmHg. Resting HR 70 bpm, peak HR 158 bpm (92% predicted).\nECG Response: No significant ST-segment depression or elevation. No exercise-induced arrhythmia.\nSymptoms: No chest pain, dyspnoea or dizziness. Appropriate chronotropic response.',
    impression: 'Negative exercise stress test for inducible myocardial ischaemia.',
    recommendations: 'Risk-factor modification and clinical follow-up.'
  },
  holter_normal: {
    label: 'Holter Monitor (Normal)',
    findings:
      'Recording: 24-hour ambulatory ECG, 22 hours 40 minutes analysable.\nRhythm: Predominantly sinus rhythm. Mean HR 74 bpm, minimum 52 bpm, maximum 132 bpm.\nArrhythmia: No significant pauses. Isolated atrial ectopics and rare ventricular ectopics (<1% burden).\nSymptom correlation: No correlated arrhythmia during reported symptoms.',
    impression: 'Normal 24-hour Holter monitor. No clinically significant arrhythmia or conduction pause.',
    recommendations: 'Clinical correlation; cardiology review if palpitations persist.'
  }
};

export const RadiologistViews: React.FC<Props> = ({ menu, searchQuery = '' }) => {
  const {
    currentTenant,
    authenticatedUser,
    currentUser,
    patients,
    radiologyOrders,
    radiologyReportTemplates,
    verifyRadiologyOrder,
    updateRadiologyOrder,
    refreshBootstrap
  } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const {
    selectedViewerOrderId,
    setSelectedViewerOrderId,
    setActiveMenu,
    saveDraftReport,
    submitReportForVerification,
    releaseReport,
    saveDicomMeasurement,
    updateDicomMeasurement,
    deleteDicomMeasurement,
    appendMeasurementsToReport,
    pushToast
  } = useRadiology();

  const tenantOrders = radiologyOrders.filter((o) => o.tenantId === currentTenant.id);
  const canAccessAllStudies = ['super_admin', 'org_admin'].includes(activeUser.role);
  const accessibleOrders = tenantOrders.filter(
    (o) => canAccessAllStudies || isStudyAssignedToClinician(o, activeUser)
  );
  const myAssignedOrders = tenantOrders.filter((o) => isStudyAssignedToClinician(o, activeUser));
  const selectedOrder =
    accessibleOrders.find((o) => o.id === selectedViewerOrderId) ||
    myAssignedOrders.find((o) => o.status === 'acquired' || o.status === 'reported') ||
    myAssignedOrders[0] ||
    accessibleOrders.find((o) => o.status === 'acquired' || o.status === 'reported') ||
    accessibleOrders[0] ||
    null;

  const [clinicalIndication, setClinicalIndication] = useState('');
  const [technique, setTechnique] = useState('');
  const [findings, setFindings] = useState('');
  const [impression, setImpression] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [isCriticalFinding, setIsCriticalFinding] = useState(false);
  const [isAmending, setIsAmending] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState('');
  const [printOrder, setPrintOrder] = useState<RadiologyOrder | null>(null);
  const [uploadReportOrder, setUploadReportOrder] = useState<RadiologyOrder | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<RadiologyReportTemplate | null>(null);
  const [sectionHeadings, setSectionHeadings] = useState<ReportTemplateHeadings | null>(null);
  const autoLoadedTemplateRef = useRef('');
  const lastAutoOrderIdRef = useRef<string | null>(null);
  const localFieldsRef = useRef({
    clinicalIndication: '',
    technique: '',
    findings: '',
    impression: '',
    recommendations: ''
  });
  localFieldsRef.current = {
    clinicalIndication,
    technique,
    findings,
    impression,
    recommendations
  };

  // Voice Dictation state
  const [isDictating, setIsDictating] = useState(false);
  const [dictationTarget, setDictationTarget] = useState<'findings' | 'impression'>('findings');
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (selectedOrder) {
      const narrative = splitLegacyCombinedFindings(
        selectedOrder.findings,
        selectedOrder.clinicalHistory,
        selectedOrder.technique
      );
      setClinicalIndication(narrative.clinicalHistory);
      setTechnique(narrative.technique);
      setFindings(narrative.findings);
      setImpression(selectedOrder.impression || '');
      setRecommendations(selectedOrder.recommendations || '');
      setIsCriticalFinding(Boolean(selectedOrder.isCriticalFinding));
      setIsAmending(false);
      setAmendmentReason('');
    } else {
      setClinicalIndication('');
      setTechnique('');
      setFindings('');
      setImpression('');
      setRecommendations('');
      setIsCriticalFinding(false);
      setIsAmending(false);
      setAmendmentReason('');
    }
  }, [
    selectedOrder?.id,
    selectedOrder?.clinicalHistory,
    selectedOrder?.technique,
    selectedOrder?.findings,
    selectedOrder?.impression,
    selectedOrder?.recommendations,
    selectedOrder?.isCriticalFinding
  ]);

  useEffect(() => {
    if (menu !== 'rad_reporting' || !selectedOrder) return;
    const isNewSelection = lastAutoOrderIdRef.current !== selectedOrder.id;
    if (isNewSelection) lastAutoOrderIdRef.current = selectedOrder.id;
    const local = localFieldsRef.current;
    const localHasContent =
      hasNarrativeContent(local.technique) ||
      hasNarrativeContent(local.findings) ||
      hasNarrativeContent(local.impression) ||
      hasNarrativeContent(local.recommendations);
    if (!isNewSelection && localHasContent) return;
    const versions = selectedOrder.reportVersions || [];
    const latestVersion = versions.length > 0 ? versions[versions.length - 1] : undefined;
    const templateList = radiologyReportTemplates.templates || [];
    const snapshotTemplate = latestVersion?.reportTemplateId
      ? templateList.find((template) => template.id === latestVersion.reportTemplateId) || null
      : null;
    if (hasExistingReportDraft(selectedOrder)) {
      const existingKey = `existing:${selectedOrder.id}:${latestVersion?.timestamp || ''}:${
        latestVersion?.reportTemplateId || ''
      }`;
      if (autoLoadedTemplateRef.current !== existingKey) {
        autoLoadedTemplateRef.current = existingKey;
        setActiveTemplate(snapshotTemplate);
        setSectionHeadings(resolveReportHeadings(latestVersion?.sectionHeadings, snapshotTemplate));
      }
      return;
    }
    const isAssigned = isStudyAssignedToClinician(selectedOrder, activeUser);
    const defaultTemplate =
      isAssigned && selectedOrder.status !== 'verified'
        ? resolveDefaultReportTemplate(selectedOrder, radiologyReportTemplates, activeUser.id)
        : null;
    if (!defaultTemplate) {
      const noneKey = `none:${selectedOrder.id}`;
      if (autoLoadedTemplateRef.current !== noneKey) {
        autoLoadedTemplateRef.current = noneKey;
        setActiveTemplate(null);
        setSectionHeadings({});
      }
      return;
    }
    const key = `${selectedOrder.id}:${defaultTemplate.id}:${defaultTemplate.version}:${defaultTemplate.updatedAt}`;
    if (autoLoadedTemplateRef.current === key) return;
    autoLoadedTemplateRef.current = key;
    const values = buildTemplateFieldValues(defaultTemplate, {
      existingClinicalIndication: selectedOrder.clinicalHistory,
      preserveExistingClinicalIndication: true
    });
    setClinicalIndication(values.clinicalIndication);
    setTechnique(values.technique);
    setFindings(values.findings);
    setImpression(values.impression);
    setRecommendations(values.recommendations);
    setActiveTemplate(defaultTemplate);
    setSectionHeadings(getTemplateHeadings(defaultTemplate));
    pushToast('info', `Loaded approved default template: ${defaultTemplate.name}`);
  }, [
    menu,
    selectedOrder?.id,
    selectedOrder?.examId,
    selectedOrder?.status,
    selectedOrder?.clinicalHistory,
    selectedOrder?.technique,
    selectedOrder?.findings,
    selectedOrder?.impression,
    selectedOrder?.recommendations,
    selectedOrder?.reportVersions,
    selectedOrder?.externalReport,
    radiologyReportTemplates,
    activeUser,
    pushToast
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
      pushToast(
        'error',
        'Voice dictation is not supported by this browser. Please type the findings and impression manually.'
      );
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
        const safeTranscript = transcript
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        if (dictationTarget === 'findings') {
          setFindings((prev) => (prev ? `${prev} ${safeTranscript}` : safeTranscript));
        } else {
          setImpression((prev) => (prev ? `${prev} ${safeTranscript}` : safeTranscript));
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

  if (menu === 'rad_dashboard') {
    return <ClinicalWorkspaceDashboardView />;
  }

  if (menu === 'rad_viewer') {
    const viewerOrder =
      tenantOrders.find((order) => order.id === selectedViewerOrderId) ||
      selectedOrder ||
      tenantOrders[0] ||
      null;
    if (!viewerOrder) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
          No imaging study is available for the DICOM viewer yet.
        </div>
      );
    }
    const viewerPatient = patients.find((patient) => patient.id === viewerOrder.patientId);
    const canReportStudy = isStudyAssignedToClinician(viewerOrder, activeUser) ||
      ['super_admin', 'org_admin'].includes(activeUser.role);
    const hasStoredImageFrames = Boolean(
      (viewerOrder.dicomSeries || []).some((series) =>
        (series.slices || []).some((slice) => Boolean(slice.imageUrl || slice.imageDataUrl))
      )
    );
    const showStoredImageFrames = hasStoredImageFrames && !viewerOrder.pacsArchived;
    const priorStudies = tenantOrders
      .filter(
        (order) =>
          order.id !== viewerOrder.id &&
          order.patientId === viewerOrder.patientId &&
          Boolean(order.studyInstanceUid)
      )
      .slice(0, 10)
      .map((order) => ({
        id: order.id,
        accessionNumber: order.accessionNumber,
        studyDate: order.scheduledDate || order.createdAt,
        modality: order.modality,
        description: order.examName,
        studyInstanceUid: order.studyInstanceUid
      }));
    return (
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0D1218] p-3.5 text-slate-200 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-slate-300">Active Study:</span>
            <select
              value={viewerOrder.id}
              onChange={(event) => setSelectedViewerOrderId(event.target.value)}
              className="max-w-md rounded-xl border border-slate-700 bg-[#0A0F14] px-3 py-1.5 text-xs font-semibold text-slate-100"
            >
              {tenantOrders.map((order) => {
                const patient = patients.find((item) => item.id === order.patientId);
                const assigned = isStudyAssignedToClinician(order, activeUser);
                return (
                  <option key={order.id} value={order.id}>
                    {assigned ? 'Assigned: ' : ''}
                    {order.accessionNumber} | {order.modality} |{' '}
                    {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'} - {order.examName}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-500/10 px-2.5 py-1 text-[11px] font-bold text-teal-200">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
              Diagnostic Imaging
            </span>
            <span className="text-slate-400">
              Status: <strong className="text-slate-200 capitalize">{viewerOrder.status.replace('_', ' ')}</strong>
            </span>
            {canReportStudy && (
              <button
                type="button"
                onClick={() => {
                  setSelectedViewerOrderId(viewerOrder.id);
                  setActiveMenu('rad_reporting');
                }}
                className="flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-blue-600"
              >
                <FileText className="h-3.5 w-3.5" /> Report This Study
              </button>
            )}
          </div>
        </div>
        {showStoredImageFrames ? (
          <Suspense
            fallback={
              <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-slate-800 bg-[#070A0D] text-xs font-semibold text-slate-300">
                Loading diagnostic images...
              </div>
            }
          >
            <DiagnosticImageReportModal
              key={viewerOrder.id}
              embedded
              order={viewerOrder}
              patient={viewerPatient}
              tenant={currentTenant}
              onClose={() => {
                setSelectedViewerOrderId(viewerOrder.id);
                setActiveMenu('rad_reporting');
              }}
            />
          </Suspense>
        ) : (
          <Suspense
            fallback={
              <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-slate-800 bg-[#070A0D] text-xs font-semibold text-slate-300">
                Initializing diagnostic DICOM viewer...
              </div>
            }
          >
            <DiagnosticDicomViewer
              key={viewerOrder.id}
              order={viewerOrder}
              patientName={
                viewerPatient
                  ? `${viewerPatient.firstName} ${viewerPatient.lastName}`.trim()
                  : 'Unknown patient'
              }
              patientMrn={viewerPatient?.mrn}
              patientDob={viewerPatient?.dateOfBirth}
              patientSex={viewerPatient?.gender}
              priorStudies={priorStudies}
              onClose={() => setActiveMenu('rad_reporting')}
              onSendToReport={(summary) => appendMeasurementsToReport(viewerOrder.id, summary)}
              onSaveDraftReport={(draftFindings, draftImpression, draftRecommendations, meta) =>
                saveDraftReport(
                  viewerOrder.id,
                  draftFindings,
                  draftImpression,
                  draftRecommendations || '',
                  Boolean(viewerOrder.isCriticalFinding),
                  meta
                )
              }
              onOpenFullReport={() => {
                setSelectedViewerOrderId(viewerOrder.id);
                setActiveMenu('rad_reporting');
              }}
              onSaveMeasurement={(measurement) => saveDicomMeasurement(viewerOrder.id, measurement)}
              onUpdateMeasurement={(measurement) =>
                updateDicomMeasurement(viewerOrder.id, measurement)
              }
              onDeleteMeasurement={(measurementId) =>
                deleteDicomMeasurement(viewerOrder.id, measurementId)
              }
            />
          </Suspense>
        )}
      </div>
    );
  }

  if (menu === 'rad_reporting') {
    const reportingGroupOrders = selectedOrder
      ? getRadiologyReportGroupOrders(radiologyOrders, selectedOrder)
      : [];
    if (selectedOrder && reportingGroupOrders.length > 1) {
      return (
        <CombinedRadiologyReportEditor
          groupOrders={reportingGroupOrders}
          selectedOrder={selectedOrder}
        />
      );
    }
    const activePatient = selectedOrder ? patients.find((p) => p.id === selectedOrder.patientId) : null;
    const isAssignedReporter = selectedOrder ? isStudyAssignedToClinician(selectedOrder, activeUser) : false;
    const reportingStatus = selectedOrder ? getReportingStatus(selectedOrder) : null;
    const canEdit = selectedOrder ? isAssignedReporter && (selectedOrder.status !== 'verified' || isAmending) : false;
    const canSubmitForVerification =
      canEdit && reportingStatus !== null && ['ready_to_report', 'draft'].includes(reportingStatus);
    const canRelease =
      Boolean(selectedOrder) &&
      isAssignedReporter &&
      !isAmending &&
      (reportingStatus === 'signed' || reportingStatus === 'addendum');
    const hasReportContent = Boolean(
      selectedOrder &&
        (selectedOrder.status === 'verified' ||
          selectedOrder.status === 'reported' ||
          hasNarrativeContent(selectedOrder.findings) ||
          hasNarrativeContent(selectedOrder.impression) ||
          selectedOrder.externalReport ||
          (selectedOrder.reportVersions && selectedOrder.reportVersions.length > 0))
    );
    const activeTemplatesForOrder = selectedOrder
      ? getActiveTemplatesForProcedure(radiologyReportTemplates, selectedOrder.examId, activeUser.id)
      : [];
    const headings = resolveReportHeadings(sectionHeadings, activeTemplate);
    const templateMeta = {
      ...(activeTemplate
        ? {
            reportTemplateId: activeTemplate.id,
            reportTemplateVersion: activeTemplate.version
          }
        : {}),
      sectionHeadings: headings
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {activeUser.role === 'sonographer'
                ? 'Structured Ultrasound Reporting Station'
                : activeUser.role === 'cardiologist'
                ? 'Structured Cardiology Reporting Station'
                : 'Structured Radiology Reporting Station'}
            </h2>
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
              {accessibleOrders.map((o) => {
                const pat = patients.find((p) => p.id === o.patientId);
                const assigned = isStudyAssignedToClinician(o, activeUser);
                return (
                  <option key={o.id} value={o.id}>
                    {assigned ? 'Assigned: ' : ''}
                    {o.accessionNumber} | {pat ? `${pat.firstName} ${pat.lastName}` : 'Patient'} ({o.status})
                  </option>
                );
              })}
            </select>
            {selectedOrder && reportingStatus && (
              <span
                className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${REPORTING_STATUS_STYLES[reportingStatus]}`}
              >
                {REPORTING_STATUS_LABELS[reportingStatus]}
              </span>
            )}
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
                <div className="font-bold">Reporting Locked - Study Not Assigned to You</div>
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
                    {selectedOrder.accessionNumber} | {selectedOrder.modality}
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{selectedOrder.examName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Patient</div>
                  <div className="font-bold text-slate-900">
                    {activePatient ? `${activePatient.firstName} ${activePatient.lastName}` : 'Patient'} |{' '}
                    <span className="font-mono font-normal text-slate-500">{activePatient?.mrn}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {activePatient?.gender} | {activePatient?.age} yrs | Referring: {selectedOrder.referringDoctor}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Clinical History / Indication</div>
                  <RichText
                    value={selectedOrder.clinicalHistory}
                    fallback="Not recorded."
                    className="text-slate-700 leading-relaxed mt-0.5 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                  />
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
                              const det = a.details ? ` - ${a.details}` : '';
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
                                  setFindings((prev) => appendTextToRichText(prev, vn.transcript || ''));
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
                          <img
                            src={ki.imageUrl || ki.dataUrl}
                            alt={ki.caption}
                            className="w-full h-16 object-cover"
                          />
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
                            v{v.version} | {v.status.toUpperCase()}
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
                  {activeTemplatesForOrder.length === 0 ? (
                    <span className="text-[10px] font-medium text-slate-400">
                      No active approved templates are assigned to you for this procedure.
                    </span>
                  ) : (
                    activeTemplatesForOrder.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={!canEdit}
                        title={tpl.description || `Apply ${tpl.name}`}
                        onClick={() => {
                          if (!selectedOrder) return;
                          const localHasContent =
                            hasNarrativeContent(clinicalIndication) ||
                            hasNarrativeContent(technique) ||
                            hasNarrativeContent(findings) ||
                            hasNarrativeContent(impression) ||
                            hasNarrativeContent(recommendations);
                          const isSameApplied =
                            autoLoadedTemplateRef.current.startsWith(
                              `${selectedOrder.id}:${tpl.id}:${tpl.version}:`
                            );
                          if (localHasContent && !isSameApplied) {
                            const confirmed = window.confirm(
                              `Replace the current report content with template "${tpl.name}"?`
                            );
                            if (!confirmed) return;
                          }
                          const values = buildTemplateFieldValues(tpl, {
                            existingClinicalIndication:
                              clinicalIndication || selectedOrder.clinicalHistory,
                            preserveExistingClinicalIndication: true
                          });
                          setClinicalIndication(values.clinicalIndication);
                          setTechnique(values.technique);
                          setFindings(values.findings);
                          setImpression(values.impression);
                          setRecommendations(values.recommendations);
                          setActiveTemplate(tpl);
                          setSectionHeadings(getTemplateHeadings(tpl));
                          autoLoadedTemplateRef.current = `${selectedOrder.id}:${tpl.id}:${tpl.version}:${tpl.updatedAt}`;
                          pushToast('info', `Applied template: ${tpl.name}`);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                          activeTemplate?.id === tpl.id
                            ? 'border-[#2589FF] bg-blue-50 text-[#2589FF]'
                            : 'border-slate-200/70 bg-[#F6F8FC] text-slate-700 hover:bg-blue-50 hover:text-[#2589FF]'
                        }`}
                      >
                        {tpl.name}
                        {tpl.isDefault ? ' ★' : ''}
                      </button>
                    ))
                  )}
                  {activeTemplate && (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold uppercase text-sky-700">
                      Loaded: {activeTemplate.name} v{activeTemplate.version}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveMenu('rad_templates')}
                    className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[10px] font-bold text-violet-800 hover:bg-violet-100"
                  >
                    My templates / Upload
                  </button>
                </div>

                {/* Voice Dictation Controls */}
                <div className="flex items-center gap-1.5">
                  <select
                    disabled={!canEdit}
                    value={dictationTarget}
                    onChange={(e) => setDictationTarget(e.target.value as any)}
                    className="border border-slate-200 rounded-lg px-2 py-1 text-[11px]"
                  >
                    <option value="findings">Dictate to Findings</option>
                    <option value="impression">Dictate to Impression</option>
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
                <label className="block text-xs font-bold text-slate-800 mb-1.5">{headings.clinical_indications}</label>
                <RichTextEditor
                  value={clinicalIndication}
                  onChange={setClinicalIndication}
                  rows={2}
                  disabled={!canEdit}
                  ariaLabel={headings.clinical_indications}
                  placeholder={
                    activeTemplate?.sections.find((section) => section.key === 'clinical_indications')?.placeholder ||
                    'Reason for the examination and relevant clinical history...'
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">{headings.techniques}</label>
                <RichTextEditor
                  value={technique}
                  onChange={setTechnique}
                  rows={2}
                  disabled={!canEdit}
                  ariaLabel={headings.techniques}
                  placeholder={
                    activeTemplate?.sections.find((section) => section.key === 'techniques')?.placeholder ||
                    'Sequence, contrast, positioning or acquisition technique...'
                  }
                />
              </div>

              {activeUser.role === 'cardiologist' && (
                <CardiologyStudyTools
                  order={selectedOrder}
                  canEdit={canEdit && selectedOrder.status !== 'verified'}
                  priorOrders={tenantOrders
                    .filter(
                      (order) =>
                        order.patientId === selectedOrder.patientId &&
                        order.id !== selectedOrder.id &&
                        (order.status === 'verified' || order.status === 'reported')
                    )
                    .sort(
                      (a, b) =>
                        new Date(b.verifiedAt || b.reportedAt || b.createdAt).getTime() -
                        new Date(a.verifiedAt || a.reportedAt || a.createdAt).getTime()
                    )}
                  onSave={(data: CardiologyStudyData) => {
                    updateRadiologyOrder({ ...selectedOrder, cardiologyData: data });
                    pushToast('success', 'Cardiac measurements saved.');
                  }}
                  onAppendFindings={(section) => {
                    setFindings((prev) => appendTextToRichText(prev, section));
                  }}
                />
              )}

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">{headings.findings}</label>
                <RichTextEditor
                  value={findings}
                  onChange={setFindings}
                  rows={7}
                  disabled={!canEdit}
                  ariaLabel={headings.findings}
                  placeholder={
                    activeTemplate?.sections.find((section) => section.key === 'findings')?.placeholder ||
                    'Enter structured anatomical observations, measurements, and comparison with prior studies...'
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">{headings.impression}</label>
                <RichTextEditor
                  value={impression}
                  onChange={setImpression}
                  rows={3}
                  disabled={!canEdit}
                  ariaLabel={headings.impression}
                  placeholder={
                    activeTemplate?.sections.find((section) => section.key === 'impression')?.placeholder ||
                    'Primary radiological diagnosis / BI-RADS or critical conclusion...'
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">{headings.recommendations}</label>
                  <RichTextEditor
                    value={recommendations}
                    onChange={setRecommendations}
                    rows={2}
                    disabled={!canEdit}
                    ariaLabel={headings.recommendations}
                    placeholder={
                      activeTemplate?.sections.find((section) => section.key === 'recommendations')?.placeholder ||
                      'Recommended clinical correlation or repeat interval...'
                    }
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
                      Signed by {selectedOrder.verifiedBy} |{' '}
                      {selectedOrder.verifiedAt
                        ? new Date(selectedOrder.verifiedAt).toLocaleString()
                        : 'verification time not recorded'}
                    </span>
                  ) : (
                    <span>Assigned to {selectedOrder.assignedRadiologist || activeUser.name}</span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {selectedOrder && !isAmending && hasReportContent && (
                    <>
                      {selectedOrder.status === 'verified' && isAssignedReporter && (
                        <button
                          onClick={() => setIsAmending(true)}
                          className="px-3.5 py-2 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Issue Amendment
                        </button>
                      )}
                      {selectedOrder.externalReport ? (
                        <button
                          onClick={() =>
                            void downloadPrivateDocument(
                              selectedOrder.externalReport!.fileId,
                              selectedOrder.externalReport!.originalName
                            )
                          }
                          className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" /> Download Uploaded Report
                        </button>
                      ) : (
                        <button
                          onClick={() => setPrintOrder(selectedOrder)}
                          className="px-4 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" /> PDF / Print Report
                        </button>
                      )}
                    </>
                  )}

                  {canEdit && (
                    <>
                      <button
                        onClick={() =>
                          saveDraftReport(selectedOrder.id, findings, impression, recommendations, isCriticalFinding, {
                            clinicalIndication,
                            technique,
                            ...templateMeta
                          })
                        }
                        className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold"
                      >
                        Save Draft
                      </button>
                      {canSubmitForVerification && (
                        <button
                          onClick={() => {
                            submitReportForVerification(
                              selectedOrder.id,
                              findings,
                              impression,
                              recommendations,
                              isCriticalFinding,
                              { clinicalIndication, technique, ...templateMeta }
                            );
                          }}
                          disabled={!hasNarrativeContent(findings) || !hasNarrativeContent(impression)}
                          title={
                            !hasNarrativeContent(findings) || !hasNarrativeContent(impression)
                              ? 'Enter findings and impression before submitting for verification'
                              : 'Submit this draft for verification'
                          }
                          className="px-4 py-2 border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 rounded-xl text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Submit for Verification
                        </button>
                      )}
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
                            recommendations,
                            activeUser.name,
                            {
                              isCriticalFinding,
                              amendmentReason: isAmending ? amendmentReason.trim() : undefined,
                              clinicalIndication,
                              technique,
                              ...templateMeta
                            }
                          );
                          setIsAmending(false);
                          pushToast('success', `Report ${isAmending ? 'amended' : 'verified'} and signed for ${selectedOrder.accessionNumber}`);
                        }}
                        className="px-5 py-2 bg-[#2589FF] hover:bg-blue-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        {isAmending
                          ? 'Sign Amended Report'
                          : reportingStatus === 'pending_verification'
                          ? 'Verify & Sign Report'
                          : 'Sign & Verify Report'}
                      </button>
                    </>
                  )}
                  {selectedOrder &&
                    isAssignedReporter &&
                    (selectedOrder.externalReport || selectedOrder.status !== 'verified') && (
                      <button
                        type="button"
                        onClick={() => setUploadReportOrder(selectedOrder)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        {selectedOrder.externalReport ? 'Replace Uploaded Report' : 'Upload Own Report'}
                      </button>
                    )}
                  {canRelease && (
                    <button
                      onClick={() => {
                        if (releaseReport(selectedOrder.id)) {
                          pushToast('success', `Report ${selectedOrder.accessionNumber} released.`);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      Release Report
                    </button>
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

        {uploadReportOrder && (
          <RadiologyExternalReportModal
            order={uploadReportOrder}
            patient={patients.find((p) => p.id === uploadReportOrder.patientId)}
            onClose={() => setUploadReportOrder(null)}
            onUploaded={() => {
              setUploadReportOrder(null);
              void refreshBootstrap();
              pushToast('success', 'Signed report uploaded and linked to the study.');
            }}
          />
        )}
      </div>
    );
  }

  if (menu === 'rad_templates') {
    return <MyReportTemplatesView />;
  }
  if (menu === 'rad_commissions') {
    return <ReportingCommissionsView title="My Reporting Commissions" />;
  }
  if (menu === 'rad_notifications') {
    return <PortalNotificationsView title="Radiologist Notifications" />;
  }
  if (menu === 'rad_profile') {
    return <PortalProfileView title="Radiologist Profile" />;
  }
  if (menu === 'rad_worklist' || menu === 'rad_assigned') {
    return <RadiologistWorklist />;
  }
  if (menu === 'rad_history' || menu === 'rad_verified') {
    return <RadiologistReportHistory />;
  }

};
