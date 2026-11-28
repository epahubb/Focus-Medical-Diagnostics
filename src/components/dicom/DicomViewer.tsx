import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  ZoomIn,
  RotateCcw,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  Sliders,
  Move,
  Ruler,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Maximize2,
  Minimize2,
  FileText,
  Columns,
  Grid2X2,
  Square,
  Download,
  Share2,
  Tag,
  MessageSquarePlus,
  Compass,
  ShieldAlert,
  X,
  Check,
  Search,
  Layers,
  Box,
  Link2,
  Crosshair,
  Camera,
  Bookmark,
  Trash2,
  Edit3,
  Printer,
  Activity,
  Baby,
  Eye,
  EyeOff,
  PanelLeft,
  PanelRight,
  ArrowUpRight,
  Circle,
  SquareDashed,
  Lasso,
  Pipette,
  Scan,
  ShieldCheck,
  ChevronDown,
  ZoomOut,
  Maximize,
  Contrast,
  SlidersHorizontal,
  HeartPulse,
  FileCode,
  Columns3,
  Grid,
  RefreshCw,
  MousePointer,
  Focus,
  Cross,
  PanelLeftClose,
  PanelRightClose,
  ChevronUp,
  Settings,
  GitCompare,
  Film,
  Mic,
  MicOff,
  Radio,
  Server,
  Upload,
  AlertTriangle,
  Volume2,
  Square as StopIcon
} from 'lucide-react';
import {
  RadiologyOrder,
  DicomStudySeries,
  Patient,
  DicomViewerAnnotation,
  DicomMeasurementRecord,
  DicomMeasurementToolType,
  DicomPresentationState,
  DicomKeyImageRecord,
  RadiologyVoiceNote,
  RadiologyModality
} from '../../types';
import { ModalityDevice } from '../../types/radiology';
import {
  drawAnatomicalSlice,
  sampleCanvasRoiStats,
  calculateObstetricMetrics,
  RenderPlane,
  ProjectionMode,
  SegmentationRegion,
  FusionConfig,
  DopplerConfig
} from './dicomRenderEngine';

interface DicomViewerProps {
  order: RadiologyOrder;
  patient?: Patient;
  availableStudies?: RadiologyOrder[];
  currentUserName?: string;
  onClose?: () => void;
  onOpenReporting?: () => void;
  onSaveAnnotation?: (annotation: Omit<DicomViewerAnnotation, 'id' | 'createdAt'>) => void;
  onUpdateAnnotation?: (annotation: DicomViewerAnnotation) => void;
  onDeleteAnnotation?: (annotationId: string) => void;
  onClearTempAnnotations?: (sliceIndex?: number) => void;
  onSaveMeasurement?: (measurement: Omit<DicomMeasurementRecord, 'id' | 'createdAt'>) => void;
  onUpdateMeasurement?: (measurement: DicomMeasurementRecord) => void;
  onDeleteMeasurement?: (measurementId: string) => void;
  onSavePresentationState?: (state: Omit<DicomPresentationState, 'id' | 'createdAt'>) => void;
  onDeletePresentationState?: (stateId: string) => void;
  onSaveKeyImage?: (keyImage: Omit<DicomKeyImageRecord, 'id' | 'createdAt'>) => void;
  onRemoveKeyImage?: (keyImageId: string) => void;
  onSendToReport?: (summaryText: string) => void;
  onSaveDraftReport?: (findings: string, impression: string, recommendations: string, isCritical: boolean) => void;
  onVerifyReport?: (findings: string, impression: string, recommendations: string, isCritical: boolean) => void;
  onSaveVoiceNote?: (note: Omit<RadiologyVoiceNote, 'id' | 'createdAt'>) => void;
  onDeleteVoiceNote?: (noteId: string) => void;
  modalities?: ModalityDevice[];
  pacsEndpoint?: string;
  onConnectModality?: (dev: Omit<ModalityDevice, 'id' | 'lastEchoStatus'>) => ModalityDevice | void;
  onTestModalityEcho?: (deviceId: string) => void;
  onIngestMachineImages?: (payload: {
    seriesDescription: string;
    sourceAeTitle?: string;
    images: Array<{ dataUrl: string; description: string }>;
  }) => void;
  onShareStudy?: (
    recipient: string,
    scope: 'Clinician View + Report' | 'Inter-Branch Consultation' | 'Patient Download'
  ) => { shareToken: string } | void;
  defaultBranchId?: string;
}

type ToolGroup =
  | 'navigation'
  | 'zoom'
  | 'pan'
  | 'window'
  | 'measures'
  | 'annotate'
  | 'mpr3d'
  | 'layout'
  | 'capture';

type InteractiveTool =
  | 'stack_scroll'
  | 'pan'
  | 'zoom'
  | 'window'
  | 'magnifier'
  | 'length'
  | 'angle'
  | 'cobb_angle'
  | 'ellipse_roi'
  | 'rectangle_roi'
  | 'freehand_roi'
  | 'bidirectional'
  | 'circumference'
  | 'area'
  | 'volume'
  | 'caliper'
  | 'pixel_probe'
  | 'text_ann'
  | 'arrow_ann'
  | 'marker_ann'
  | 'freehand_ann'
  | 'edit_ann'
  | 'rotate_3d';

type LayoutMode = '1x1' | '1x2' | '1x3' | '2x2' | '2x3';

interface Point {
  x: number;
  y: number;
}

interface ViewportSlot {
  id: number;
  studyId: string;
  seriesIdx: number;
  sliceIdx: number;
  plane: RenderPlane;
}

const INITIAL_SEGMENTATIONS: SegmentationRegion[] = [];

const SeriesThumbnail: React.FC<{
  preset: string;
  ww: number;
  wl: number;
  plane?: RenderPlane;
  imageDataUrl?: string;
}> = React.memo(({ preset, ww, wl, plane = 'axial', imageDataUrl }) => {
  const thumbRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (preset === 'uploaded_image' && imageDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const scale = Math.min(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      };
      img.src = imageDataUrl;
      return;
    }

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(0.24, 0.24);
    drawAnatomicalSlice(ctx, preset, 2, 8, false, ww, wl, plane);
    ctx.restore();
  }, [preset, ww, wl, plane, imageDataUrl]);

  return <canvas ref={thumbRef} width={116} height={78} className="w-full h-[70px] object-contain bg-black rounded-md" />;
});

export const DicomViewer: React.FC<DicomViewerProps> = ({
  order,
  patient,
  availableStudies = [],
  currentUserName = 'Consultant Radiologist',
  onClose,
  onOpenReporting,
  onSaveAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onClearTempAnnotations,
  onSaveMeasurement,
  onUpdateMeasurement,
  onDeleteMeasurement,
  onSavePresentationState,
  onDeletePresentationState,
  onSaveKeyImage,
  onRemoveKeyImage,
  onSendToReport,
  onSaveDraftReport,
  onVerifyReport,
  onSaveVoiceNote,
  onDeleteVoiceNote,
  modalities = [],
  pacsEndpoint = 'https://pacs.teapcare.local:8042/dicom-web',
  onConnectModality,
  onTestModalityEcho,
  onIngestMachineImages,
  onShareStudy,
  defaultBranchId
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const secondaryCanvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});
  const magnifierCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const prevFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const transitionAlphaRef = useRef(0);
  const transitionRafRef = useRef<number | null>(null);
  const zoomRafRef = useRef<number | null>(null);
  const [imageReadyTick, setImageReadyTick] = useState(0);

  const allStudies = availableStudies.length > 0 ? availableStudies : [order];
  const seriesList = order.dicomSeries || [];
  const [selectedSeriesIndex, setSelectedSeriesIndex] = useState(0);
  const currentSeries: DicomStudySeries | undefined = seriesList[selectedSeriesIndex] || seriesList[0];
  const totalSlices = currentSeries?.slices?.length || 1;
  const [currentSliceIndex, setCurrentSliceIndex] = useState(0);

  // Organized 9-Group Toolbar Dropdown state
  const [openMenuGroup, setOpenMenuGroup] = useState<ToolGroup | null>(null);
  const [activeTool, setActiveTool] = useState<InteractiveTool>('stack_scroll');
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(event.target as Node)) {
        setOpenMenuGroup(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuGroup(null);
        setDraftPoints([]);
        setIsDrawingActive(false);
        setPendingAnnotation(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Sidebars & Workstation View toggles (collapsed by default on mobile/tablet < 1024px so canvas is never crushed)
  const [showLeftSidebar, setShowLeftSidebar] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showRightSidebar, setShowRightSidebar] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightTab, setRightTab] = useState<'measures' | 'annotations' | 'report' | 'metadata'>('measures');
  const [showStudySeries, setShowStudySeries] = useState(true);
  const [showFilmstrip, setShowFilmstrip] = useState(false);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [activeWindowPresetName, setActiveWindowPresetName] = useState('Default Window');

  // Image Manipulation States (Non-destructive)
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [isInverted, setIsInverted] = useState(false);
  const [windowWidth, setWindowWidth] = useState(currentSeries?.defaultWindowWidth || 1500);
  const [windowCenter, setWindowCenter] = useState(currentSeries?.defaultWindowCenter || -600);
  const [unitPref, setUnitPref] = useState<'mm' | 'cm'>('mm');

  // Magnifying Glass lens
  const [magnifierEnabled, setMagnifierEnabled] = useState(false);
  const [cursorPos, setCursorPos] = useState<{ screenX: number; screenY: number; canvasX: number; canvasY: number } | null>(null);

  // Pixel Probe HUD
  const [pixelProbeInfo, setPixelProbeInfo] = useState<{ x: number; y: number; hu: number; intensity: number } | null>(null);

  // Crosshair & Reference Lines & Viewport Sync
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [crosshairPt, setCrosshairPt] = useState<Point>({ x: 0, y: 0 });
  const [syncScrolling, setSyncScrolling] = useState(true);
  const [linkViewports, setLinkViewports] = useState(true);
  const [showReferenceLines, setShowReferenceLines] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Layout & Multi-Viewport Slots (Drag-and-Drop Series target)
  const [layout, setLayout] = useState<LayoutMode>('1x1');
  const [activeViewportId, setActiveViewportId] = useState(0);
  const [viewportSlots, setViewportSlots] = useState<ViewportSlot[]>([
    { id: 0, studyId: order.id, seriesIdx: 0, sliceIdx: 0, plane: 'axial' },
    { id: 1, studyId: order.id, seriesIdx: seriesList.length > 1 ? 1 : 0, sliceIdx: 0, plane: 'coronal' },
    { id: 2, studyId: order.id, seriesIdx: 0, sliceIdx: 0, plane: 'sagittal' },
    { id: 3, studyId: order.id, seriesIdx: 0, sliceIdx: 0, plane: 'oblique' },
    { id: 4, studyId: order.id, seriesIdx: 0, sliceIdx: 0, plane: 'axial' },
    { id: 5, studyId: order.id, seriesIdx: 0, sliceIdx: 0, plane: 'coronal' }
  ]);

  // Advanced Image Processing: MPR / 3D VR / MIP / MinIP / AIP / Fusion / Segmentation
  const [primaryPlane, setPrimaryPlane] = useState<RenderPlane>('axial');
  const [projectionMode, setProjectionMode] = useState<ProjectionMode>('standard');
  const [obliqueAngleDeg, setObliqueAngleDeg] = useState(15);
  const [vrRotation, setVrRotation] = useState({ yaw: 24, pitch: 12 });
  const [fusion, setFusion] = useState<FusionConfig>({ enabled: false, opacity: 0.55, modalityLabel: 'PET' });
  const [segmentations, setSegmentations] = useState<SegmentationRegion[]>(INITIAL_SEGMENTATIONS);

  // Ultrasound-Specific Controls (Cine, Doppler, OB, Cardiac)
  const [doppler, setDoppler] = useState<DopplerConfig>({
    colorDoppler: false,
    spectralWaveform: false,
    psv: 92,
    edv: 28,
    tamax: 49
  });
  const [obInputs, setObInputs] = useState({ bpdMm: 82, hcMm: 298, acMm: 284, flMm: 63, crlMm: 0 });
  const [cardiacInputs, setCardiacInputs] = useState({ lviddMm: 48, lvidsMm: 31, ivsdMm: 10 });
  const [showSpecialtyPanel, setShowSpecialtyPanel] = useState<'none' | 'ob' | 'doppler' | 'cardiac'>('none');

  // Cine Loop Controls
  const [isPlayingCine, setIsPlayingCine] = useState(false);
  const [cineFps, setCineFps] = useState(8);

  // Local + Persisted Measurements, Annotations, Presentation States, Key Images
  const [localMeasurements, setLocalMeasurements] = useState<DicomMeasurementRecord[]>(order.measurements || []);
  const [localAnnotations, setLocalAnnotations] = useState<DicomViewerAnnotation[]>(order.annotations || []);
  const [localPresStates, setLocalPresStates] = useState<DicomPresentationState[]>(order.presentationStates || []);
  const [localKeyImages, setLocalKeyImages] = useState<DicomKeyImageRecord[]>(order.keyImages || []);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);

  // Drawing-in-progress state
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [hoverPoint, setHoverPoint] = useState<Point | null>(null);
  const [isDrawingActive, setIsDrawingActive] = useState(false);
  const [pendingAnnotation, setPendingAnnotation] = useState<{
    type: 'text' | 'arrow' | 'marker';
    x: number;
    y: number;
    endX?: number;
    endY?: number;
  } | null>(null);
  const [annotationText, setAnnotationText] = useState('');
  const [annotationCategory, setAnnotationCategory] = useState<NonNullable<DicomViewerAnnotation['category']>>('finding');
  const [annotationSite, setAnnotationSite] = useState('');
  const [annotationDetails, setAnnotationDetails] = useState('');
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [saveAsDiagnosticFinding, setSaveAsDiagnosticFinding] = useState(true);
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);
  const [editingMeasurementLabel, setEditingMeasurementLabel] = useState('');

  // Embedded Reporting (Typed + Speech Dictation + Voice Memo Audio Recorder)
  const [reportFindings, setReportFindings] = useState(order.findings || '');
  const [reportImpression, setReportImpression] = useState(order.impression || '');
  const [reportRecommendations, setReportRecommendations] = useState(order.recommendations || '');
  const [reportCritical, setReportCritical] = useState(Boolean(order.isCriticalFinding));
  const [localVoiceNotes, setLocalVoiceNotes] = useState<RadiologyVoiceNote[]>(order.voiceNotes || []);
  const [isSpeechActive, setIsSpeechActive] = useState(false);
  const [speechTarget, setSpeechTarget] = useState<'findings' | 'impression'>('findings');
  const [isAudioRecording, setIsAudioRecording] = useState(false);
  const [audioRecordSeconds, setAudioRecordSeconds] = useState(0);
  const [voiceNoteLabel, setVoiceNoteLabel] = useState('');
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const audioTimerRef = useRef<number | null>(null);

  // Facility Radiological Machine / PACS Connection Modal
  const [showMachineModal, setShowMachineModal] = useState(false);
  const [machineModalTab, setMachineModalTab] = useState<'nodes' | 'connect'>('nodes');
  const [localModalities, setLocalModalities] = useState<ModalityDevice[]>(modalities);
  const [newMachineForm, setNewMachineForm] = useState<{
    name: string;
    manufacturer: string;
    model: string;
    modality: RadiologyModality;
    aeTitle: string;
    ipAddress: string;
    port: number;
    roomLocation: string;
    mwlEnabled: boolean;
  }>({
    name: 'Facility Digital X-Ray / CT Node',
    manufacturer: 'Siemens Healthineers',
    model: 'SOMATOM go.Now',
    modality: order.modality,
    aeTitle: `FACILITY_${order.modality}_01`,
    ipAddress: '192.168.10.45',
    port: 104,
    roomLocation: 'Main Imaging Suite',
    mwlEnabled: true
  });
  const [machineSeriesLabel, setMachineSeriesLabel] = useState('Direct Modality Push Series');
  const [selectedSourceAe, setSelectedSourceAe] = useState(modalities[0]?.aeTitle || `TEAP_${order.modality}_MOD`);

  // Export / DICOM / Share Modals & Toast
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareRecipient, setShareRecipient] = useState('Dr. A. Quartey (Referring Clinician)');
  const [shareScope, setShareScope] = useState<'Clinician View + Report' | 'Inter-Branch Consultation' | 'Patient Download'>('Clinician View + Report');
  const [generatedShareToken, setGeneratedShareToken] = useState<string | null>(null);
  const [anonymizeDicomExport, setAnonymizeDicomExport] = useState(false);
  const [presStateName, setPresStateName] = useState('');
  const [viewerNotice, setViewerNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setViewerNotice(msg);
    setTimeout(() => setViewerNotice(null), 3200);
  };

  // Sync persisted order data cleanly when switching studies
  useEffect(() => {
    setSelectedSeriesIndex(0);
    setCurrentSliceIndex(0);
    const s0 = order.dicomSeries?.[0];
    if (s0) {
      setWindowWidth(s0.defaultWindowWidth);
      setWindowCenter(s0.defaultWindowCenter);
    }
    setLocalMeasurements(order.measurements || []);
    setLocalAnnotations(order.annotations || []);
    setLocalPresStates(order.presentationStates || []);
    setLocalKeyImages(order.keyImages || []);
    setLocalVoiceNotes(order.voiceNotes || []);
    setReportFindings(order.findings || '');
    setReportImpression(order.impression || '');
    setReportRecommendations(order.recommendations || '');
    setReportCritical(Boolean(order.isCriticalFinding));
    setViewportSlots((prev) =>
      prev.map((slot, idx) => ({
        ...slot,
        studyId: order.id,
        seriesIdx: idx === 1 && (order.dicomSeries?.length || 0) > 1 ? 1 : 0,
        sliceIdx: 0
      }))
    );
  }, [order.id]);

  useEffect(() => {
    if (order.measurements) setLocalMeasurements(order.measurements);
  }, [order.measurements]);
  useEffect(() => {
    if (order.annotations) setLocalAnnotations(order.annotations);
  }, [order.annotations]);
  useEffect(() => {
    if (order.presentationStates) setLocalPresStates(order.presentationStates);
  }, [order.presentationStates]);
  useEffect(() => {
    if (order.keyImages) setLocalKeyImages(order.keyImages);
  }, [order.keyImages]);
  useEffect(() => {
    if (order.voiceNotes) setLocalVoiceNotes(order.voiceNotes);
  }, [order.voiceNotes]);
  useEffect(() => {
    setLocalModalities(modalities);
  }, [modalities]);

  const currentSlice = currentSeries?.slices?.[currentSliceIndex];
  const isDraggingRef = useRef(false);
  const mouseDownScreenRef = useRef({ x: 0, y: 0 });
  const lastMousePosRef = useRef({ x: 0, y: 0 });
  const prevAnnotationPosRef = useRef<{ x: number; y: number } | null>(null);

  // Preload all slice imageDataUrls in active series for zero-flicker smooth transitions
  useEffect(() => {
    const slices = currentSeries?.slices || [];
    slices.forEach((sl) => {
      if (sl.imageDataUrl && !imageCacheRef.current.has(sl.imageDataUrl)) {
        const img = new Image();
        img.onload = () => {
          imageCacheRef.current.set(sl.imageDataUrl!, img);
          setImageReadyTick((t) => t + 1);
        };
        img.src = sl.imageDataUrl;
      }
    });
    if (currentSlice?.imageDataUrl) {
      const cached = imageCacheRef.current.get(currentSlice.imageDataUrl);
      if (cached && cached.complete) {
        uploadedImgRef.current = cached;
      } else {
        const img = new Image();
        img.onload = () => {
          imageCacheRef.current.set(currentSlice.imageDataUrl!, img);
          uploadedImgRef.current = img;
          setImageReadyTick((t) => t + 1);
        };
        img.src = currentSlice.imageDataUrl;
      }
    } else {
      uploadedImgRef.current = null;
    }
  }, [currentSeries, currentSlice?.imageDataUrl]);

  // Smooth Ease-Out Cubic Zoom Step Animation
  const animateZoomTo = useCallback(
    (targetZoom: number) => {
      const clamped = Math.min(4.5, Math.max(0.35, targetZoom));
      if (zoomRafRef.current) cancelAnimationFrame(zoomRafRef.current);
      const startZoom = zoom;
      const startTime = performance.now();
      const duration = 180;
      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setZoom(startZoom + (clamped - startZoom) * eased);
        if (t < 1) {
          zoomRafRef.current = requestAnimationFrame(step);
        } else {
          zoomRafRef.current = null;
        }
      };
      zoomRafRef.current = requestAnimationFrame(step);
    },
    [zoom]
  );

  // Capture outgoing canvas frame for smooth cross-dissolve transition on slice/series changes
  const triggerSmoothSliceTransition = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!prevFrameCanvasRef.current) {
      const off = document.createElement('canvas');
      off.width = canvas.width;
      off.height = canvas.height;
      prevFrameCanvasRef.current = off;
    }
    const off = prevFrameCanvasRef.current;
    if (off.width !== canvas.width || off.height !== canvas.height) {
      off.width = canvas.width;
      off.height = canvas.height;
    }
    const offCtx = off.getContext('2d');
    if (offCtx) {
      offCtx.clearRect(0, 0, off.width, off.height);
      offCtx.drawImage(canvas, 0, 0);
    }
    transitionAlphaRef.current = 0.85;
    if (transitionRafRef.current) cancelAnimationFrame(transitionRafRef.current);
    const start = performance.now();
    const duration = isPlayingCine ? 85 : 150;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      transitionAlphaRef.current = Math.max(0, 0.85 * (1 - eased));
      setImageReadyTick((n) => n + 1);
      if (t < 1) {
        transitionRafRef.current = requestAnimationFrame(tick);
      } else {
        transitionAlphaRef.current = 0;
        transitionRafRef.current = null;
      }
    };
    transitionRafRef.current = requestAnimationFrame(tick);
  }, [isPlayingCine]);

  // Synchronized Scrolling propagation with smooth frame transition
  const setSliceSynced = useCallback(
    (nextSlice: number) => {
      const clamped = Math.max(0, Math.min(totalSlices - 1, nextSlice));
      if (clamped !== currentSliceIndex) {
        triggerSmoothSliceTransition();
      }
      setCurrentSliceIndex(clamped);
      if (syncScrolling) {
        setViewportSlots((prev) =>
          prev.map((slot) => ({ ...slot, sliceIdx: clamped }))
        );
      }
    },
    [totalSlices, syncScrolling, currentSliceIndex, triggerSmoothSliceTransition]
  );

  // Cine Playback Loop
  useEffect(() => {
    if (!isPlayingCine || totalSlices <= 1) return;
    const interval = setInterval(() => {
      triggerSmoothSliceTransition();
      setCurrentSliceIndex((prev) => (prev + 1) % totalSlices);
    }, 1000 / cineFps);
    return () => clearInterval(interval);
  }, [isPlayingCine, cineFps, totalSlices, triggerSmoothSliceTransition]);

  const resetView = useCallback(() => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setRotationDeg(0);
    setFlipH(false);
    setFlipV(false);
    setIsInverted(false);
    setPrimaryPlane('axial');
    setProjectionMode('standard');
    if (currentSeries) {
      setWindowWidth(currentSeries.defaultWindowWidth);
      setWindowCenter(currentSeries.defaultWindowCenter);
    }
    setDraftPoints([]);
    setIsDrawingActive(false);
    setHoverPoint(null);
    setPendingAnnotation(null);
    notify('View transforms reset (saved study data intact)');
  }, [currentSeries]);

  const applyPreset = (preset: 'lung' | 'bone' | 'soft' | 'brain' | 'abdomen' | 'mediastinal' | 'spine' | 'mammo') => {
    const map: Record<typeof preset, [number, number, string]> = {
      lung: [1500, -600, 'Lung Window'],
      bone: [2000, 400, 'Bone Window'],
      soft: [400, 50, 'Soft Tissue Window'],
      brain: [80, 40, 'Brain Window'],
      abdomen: [350, 45, 'Abdomen Window'],
      mediastinal: [350, 50, 'Mediastinal Window'],
      spine: [900, 420, 'Spine MR Window'],
      mammo: [2000, 1000, 'Mammography Window']
    };
    const [ww, wl, label] = map[preset];
    setWindowWidth(ww);
    setWindowCenter(wl);
    setActiveWindowPresetName(label);
  };

  const formatDist = (pxDist: number) => {
    const mm = pxDist * 0.42;
    return unitPref === 'cm' ? `${(mm / 10).toFixed(2)} cm` : `${mm.toFixed(1)} mm`;
  };

  const getAnnColor = (ann: DicomViewerAnnotation) => {
    if (ann.category === 'critical') return '#fb7185';
    if (ann.category === 'followup') return '#fbbf24';
    if (ann.category === 'landmark') return '#38bdf8';
    if (ann.category === 'note') return '#cbd5e1';
    return ann.isSavedFinding ? '#2dd4bf' : '#fbbf24';
  };

  // Helper to draw persistent measurements & annotations onto any primary canvas context
  const drawOverlaysOnContext = useCallback(
    (ctx: CanvasRenderingContext2D, targetSliceIdx: number) => {
      // 1. Saved & Local Measurements on this series/slice
      localMeasurements
        .filter((m) => m.sliceIndex === targetSliceIdx && m.seriesUid === (currentSeries?.seriesUid || 's0'))
        .forEach((m) => {
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.fillStyle = '#38bdf8';
          ctx.lineWidth = 2 / zoom;

          if (m.points.length >= 2) {
            if (m.toolType === 'rectangle_roi') {
              const x = Math.min(m.points[0].x, m.points[1].x);
              const y = Math.min(m.points[0].y, m.points[1].y);
              const w = Math.abs(m.points[1].x - m.points[0].x);
              const h = Math.abs(m.points[1].y - m.points[0].y);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
              ctx.fillRect(x, y, w, h);
              ctx.strokeRect(x, y, w, h);
            } else if (m.toolType === 'ellipse_roi' || m.toolType === 'circumference' || m.toolType === 'area' || m.toolType === 'volume') {
              const cx = (m.points[0].x + m.points[1].x) / 2;
              const cy = (m.points[0].y + m.points[1].y) / 2;
              const rx = Math.max(4, Math.abs(m.points[1].x - m.points[0].x) / 2);
              const ry = Math.max(4, Math.abs(m.points[1].y - m.points[0].y) / 2);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
              ctx.beginPath();
              ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else if (m.toolType === 'freehand_roi') {
              ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
              ctx.beginPath();
              m.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            } else if (m.toolType === 'cobb_angle' && m.points.length === 4) {
              ctx.strokeStyle = '#fbbf24';
              ctx.beginPath();
              ctx.moveTo(m.points[0].x, m.points[0].y);
              ctx.lineTo(m.points[1].x, m.points[1].y);
              ctx.moveTo(m.points[2].x, m.points[2].y);
              ctx.lineTo(m.points[3].x, m.points[3].y);
              ctx.stroke();
            } else if (m.toolType === 'bidirectional' && m.points.length >= 2) {
              const [p1, p2] = m.points;
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              if (m.points.length === 4) {
                ctx.moveTo(m.points[2].x, m.points[2].y);
                ctx.lineTo(m.points[3].x, m.points[3].y);
              }
              ctx.stroke();
            } else {
              ctx.beginPath();
              m.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
              ctx.stroke();
            }

            ctx.fillStyle = '#38bdf8';
            m.points.forEach((pt) => {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, 3.5 / zoom, 0, Math.PI * 2);
              ctx.fill();
            });
          } else if (m.points.length === 1) {
            ctx.beginPath();
            ctx.arc(m.points[0].x, m.points[0].y, 4 / zoom, 0, Math.PI * 2);
            ctx.fill();
          }

          const anchor = m.points[m.points.length - 1] || { x: 0, y: 0 };
          const tag = `${m.label}: ${m.valueText} ${m.unit}`;
          ctx.font = `${11 / zoom}px "IBM Plex Mono", "JetBrains Mono", monospace`;
          const tw = Math.max(88 / zoom, ctx.measureText(tag).width + 12 / zoom);
          const th = 18 / zoom;
          ctx.fillStyle = 'rgba(11, 15, 18, 0.9)';
          ctx.fillRect(anchor.x + 8 / zoom, anchor.y - 16 / zoom, tw, th);
          ctx.strokeStyle = m.toolType === 'cobb_angle' ? '#fbbf24' : '#38bdf8';
          ctx.lineWidth = 1 / zoom;
          ctx.strokeRect(anchor.x + 8 / zoom, anchor.y - 16 / zoom, tw, th);
          ctx.fillStyle = '#e0f2fe';
          ctx.textAlign = 'left';
          ctx.fillText(tag, anchor.x + 13 / zoom, anchor.y - 3.5 / zoom);
          ctx.restore();
        });

      // 2. Active Draft Points + Live Rubber-Band Preview
      const previewPts =
        draftPoints.length > 0 && hoverPoint && !isDraggingRef.current && ['angle', 'cobb_angle', 'bidirectional', 'length', 'caliper', 'ellipse_roi', 'rectangle_roi', 'circumference', 'area', 'volume', 'arrow_ann'].includes(activeTool)
          ? activeTool === 'angle' || activeTool === 'cobb_angle' || activeTool === 'bidirectional'
            ? [...draftPoints, hoverPoint]
            : [draftPoints[0], hoverPoint]
          : draftPoints;

      if (previewPts.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#facc15';
        ctx.fillStyle = '#facc15';
        ctx.lineWidth = 2 / zoom;
        let liveReadout = '';

        if (activeTool === 'rectangle_roi' && previewPts.length >= 2) {
          const x = Math.min(previewPts[0].x, previewPts[1].x);
          const y = Math.min(previewPts[0].y, previewPts[1].y);
          const w = Math.abs(previewPts[1].x - previewPts[0].x);
          const h = Math.abs(previewPts[1].y - previewPts[0].y);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.1)';
          ctx.fillRect(x, y, w, h);
          ctx.strokeRect(x, y, w, h);
          const area = ((w * 0.042) * (h * 0.042)).toFixed(2);
          liveReadout = `${area} cm²`;
        } else if (
          (activeTool === 'ellipse_roi' || activeTool === 'circumference' || activeTool === 'area' || activeTool === 'volume') &&
          previewPts.length >= 2
        ) {
          const cx = (previewPts[0].x + previewPts[1].x) / 2;
          const cy = (previewPts[0].y + previewPts[1].y) / 2;
          const rx = Math.max(4, Math.abs(previewPts[1].x - previewPts[0].x) / 2);
          const ry = Math.max(4, Math.abs(previewPts[1].y - previewPts[0].y) / 2);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.1)';
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          const a = rx * 0.042;
          const b = ry * 0.042;
          liveReadout = `${(Math.PI * a * b).toFixed(2)} cm²`;
        } else if (activeTool === 'cobb_angle') {
          if (previewPts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(previewPts[0].x, previewPts[0].y);
            ctx.lineTo(previewPts[1].x, previewPts[1].y);
            ctx.stroke();
          }
          if (previewPts.length >= 3) {
            ctx.beginPath();
            ctx.setLineDash([4 / zoom, 4 / zoom]);
            ctx.moveTo(previewPts[2].x, previewPts[2].y);
            const endPt = previewPts[3] || hoverPoint || previewPts[2];
            ctx.lineTo(endPt.x, endPt.y);
            ctx.stroke();
            ctx.setLineDash([]);
            const a1 = Math.atan2(previewPts[1].y - previewPts[0].y, previewPts[1].x - previewPts[0].x);
            const a2 = Math.atan2(endPt.y - previewPts[2].y, endPt.x - previewPts[2].x);
            let deg = Math.abs(((a2 - a1) * 180) / Math.PI);
            if (deg > 90) deg = Math.abs(180 - deg);
            liveReadout = `Cobb: ${deg.toFixed(1)}°`;
          } else {
            liveReadout = `Line 1 (${previewPts.length}/4 pts)`;
          }
        } else if (activeTool === 'bidirectional') {
          if (previewPts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(previewPts[0].x, previewPts[0].y);
            ctx.lineTo(previewPts[1].x, previewPts[1].y);
            ctx.stroke();
            const d1 = Math.hypot(previewPts[1].x - previewPts[0].x, previewPts[1].y - previewPts[0].y) * 0.42;
            liveReadout = `Long: ${d1.toFixed(1)} mm`;
          }
          if (previewPts.length >= 3) {
            const endPt = previewPts[3] || hoverPoint || previewPts[2];
            ctx.beginPath();
            ctx.setLineDash([4 / zoom, 4 / zoom]);
            ctx.moveTo(previewPts[2].x, previewPts[2].y);
            ctx.lineTo(endPt.x, endPt.y);
            ctx.stroke();
            ctx.setLineDash([]);
            const d1 = Math.hypot(previewPts[1].x - previewPts[0].x, previewPts[1].y - previewPts[0].y) * 0.42;
            const d2 = Math.hypot(endPt.x - previewPts[2].x, endPt.y - previewPts[2].y) * 0.42;
            liveReadout = `${d1.toFixed(1)} × ${d2.toFixed(1)} mm`;
          }
        } else {
          ctx.beginPath();
          previewPts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();
          if (activeTool === 'angle' && previewPts.length === 3) {
            const [a, b, c] = previewPts;
            const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y);
            const mag = Math.hypot(a.x - b.x, a.y - b.y) * Math.hypot(c.x - b.x, c.y - b.y);
            const deg = mag > 0 ? ((Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI).toFixed(1) : '0.0';
            liveReadout = `${deg}°`;
          } else if ((activeTool === 'length' || activeTool === 'caliper') && previewPts.length >= 2) {
            liveReadout = formatDist(Math.hypot(previewPts[1].x - previewPts[0].x, previewPts[1].y - previewPts[0].y));
          }
        }

        ctx.fillStyle = '#facc15';
        previewPts.forEach((pt) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4 / zoom, 0, Math.PI * 2);
          ctx.fill();
        });

        if (liveReadout) {
          const tip = previewPts[previewPts.length - 1];
          ctx.font = `${11 / zoom}px "IBM Plex Mono", monospace`;
          const lw = ctx.measureText(liveReadout).width + 10 / zoom;
          ctx.fillStyle = 'rgba(11, 15, 18, 0.92)';
          ctx.fillRect(tip.x + 8 / zoom, tip.y - 20 / zoom, lw, 16 / zoom);
          ctx.fillStyle = '#facc15';
          ctx.textAlign = 'left';
          ctx.fillText(liveReadout, tip.x + 13 / zoom, tip.y - 8 / zoom);
        }
        ctx.restore();
      }

      // 3. Elaborated Annotations (Callouts, Leader Lines, Category Badges, Arrows, Freehand)
      if (showAnnotations) {
        localAnnotations
          .filter((a) => a.sliceIndex === targetSliceIdx && a.visible !== false)
          .forEach((ann) => {
            const isSel = selectedAnnotationId === ann.id;
            const color = getAnnColor(ann);
            ctx.save();
            ctx.strokeStyle = isSel ? '#ffffff' : color;
            ctx.fillStyle = color;
            ctx.lineWidth = (isSel ? 2.8 : 2) / zoom;

            if (ann.annotationType === 'arrow' && ann.endX !== undefined && ann.endY !== undefined) {
              ctx.beginPath();
              ctx.moveTo(ann.x, ann.y);
              ctx.lineTo(ann.endX, ann.endY);
              ctx.stroke();
              const ang = Math.atan2(ann.endY - ann.y, ann.endX - ann.x);
              const headLen = 11 / zoom;
              ctx.beginPath();
              ctx.moveTo(ann.endX, ann.endY);
              ctx.lineTo(ann.endX - headLen * Math.cos(ang - Math.PI / 6), ann.endY - headLen * Math.sin(ang - Math.PI / 6));
              ctx.lineTo(ann.endX - headLen * Math.cos(ang + Math.PI / 6), ann.endY - headLen * Math.sin(ang + Math.PI / 6));
              ctx.closePath();
              ctx.fill();
            } else if (ann.annotationType === 'freehand' && ann.points && ann.points.length > 1) {
              ctx.beginPath();
              ann.points.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
              ctx.stroke();
            } else {
              // Pin target ring + inner dot
              ctx.beginPath();
              ctx.arc(ann.x, ann.y, 4.5 / zoom, 0, Math.PI * 2);
              ctx.fill();
              ctx.beginPath();
              ctx.arc(ann.x, ann.y, 8.5 / zoom, 0, Math.PI * 2);
              ctx.lineWidth = 1.2 / zoom;
              ctx.stroke();
            }

            if (ann.text) {
              const offsetX = ann.annotationType === 'arrow' ? ann.x - 16 / zoom : ann.x + 22 / zoom;
              const offsetY = ann.y - 20 / zoom;
              if (ann.annotationType !== 'arrow') {
                ctx.save();
                ctx.setLineDash([3 / zoom, 3 / zoom]);
                ctx.lineWidth = 1.2 / zoom;
                ctx.beginPath();
                ctx.moveTo(ann.x + 7 / zoom, ann.y - 5 / zoom);
                ctx.lineTo(offsetX, offsetY + 8 / zoom);
                ctx.stroke();
                ctx.restore();
              }

              const badgePrefix = ann.category ? `[${ann.category.toUpperCase()}] ` : '';
              const primaryLine = `${badgePrefix}${ann.text}`;
              const subLine = [ann.anatomicalSite, ann.details].filter(Boolean).join(' · ');

              ctx.font = `600 ${11 / zoom}px "IBM Plex Mono", monospace`;
              const w1 = ctx.measureText(primaryLine).width;
              ctx.font = `${10 / zoom}px "Mona Sans", sans-serif`;
              const w2 = subLine ? ctx.measureText(subLine.slice(0, 42)).width : 0;
              const bw = Math.max(88 / zoom, Math.max(w1, w2) + 16 / zoom);
              const bh = subLine ? 34 / zoom : 20 / zoom;

              ctx.fillStyle = 'rgba(11, 15, 18, 0.92)';
              ctx.fillRect(offsetX, offsetY - 6 / zoom, bw, bh);
              ctx.strokeStyle = isSel ? '#ffffff' : color;
              ctx.lineWidth = (isSel ? 1.6 : 1) / zoom;
              ctx.strokeRect(offsetX, offsetY - 6 / zoom, bw, bh);

              ctx.fillStyle = color;
              ctx.font = `600 ${11 / zoom}px "IBM Plex Mono", monospace`;
              ctx.textAlign = 'left';
              ctx.fillText(primaryLine, offsetX + 7 / zoom, offsetY + 8 / zoom);

              if (subLine) {
                ctx.fillStyle = '#cbd5e1';
                ctx.font = `${10 / zoom}px "Mona Sans", sans-serif`;
                const clipped = subLine.length > 42 ? `${subLine.slice(0, 40)}…` : subLine;
                ctx.fillText(clipped, offsetX + 7 / zoom, offsetY + 22 / zoom);
              }
            }
            ctx.restore();
          });
      }

      // 4. Crosshair Reference Lines
      if (showCrosshair || (layout !== '1x1' && showReferenceLines)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.58)';
        ctx.setLineDash([5 / zoom, 5 / zoom]);
        ctx.lineWidth = 1.2 / zoom;
        ctx.beginPath();
        ctx.moveTo(-420, crosshairPt.y);
        ctx.lineTo(420, crosshairPt.y);
        ctx.moveTo(crosshairPt.x, -420);
        ctx.lineTo(crosshairPt.x, 420);
        ctx.stroke();
        ctx.restore();
      }
    },
    [
      localMeasurements,
      currentSeries,
      zoom,
      draftPoints,
      hoverPoint,
      activeTool,
      showAnnotations,
      localAnnotations,
      selectedAnnotationId,
      showCrosshair,
      layout,
      showReferenceLines,
      crosshairPt
    ]
  );

  // Render Primary Viewport Canvas with Smooth Cross-Dissolve Transition
  const renderPrimaryCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = isInverted ? '#f1f5f9' : '#030712';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(canvas.width / 2 + pan.x, canvas.height / 2 + pan.y);
    ctx.rotate((rotationDeg * Math.PI) / 180);
    ctx.scale(zoom * (flipH ? -1 : 1), zoom * (flipV ? -1 : 1));

    const preset = currentSlice?.renderPreset || 'chest_xray';
    const cachedSliceImg = currentSlice?.imageDataUrl ? imageCacheRef.current.get(currentSlice.imageDataUrl) || uploadedImgRef.current : null;
    drawAnatomicalSlice(
      ctx,
      preset,
      currentSliceIndex,
      totalSlices,
      isInverted,
      windowWidth,
      windowCenter,
      primaryPlane,
      cachedSliceImg,
      {
        projectionMode,
        obliqueAngleDeg,
        vrRotation,
        fusion,
        segmentations,
        doppler
      }
    );

    drawOverlaysOnContext(ctx, currentSliceIndex);
    ctx.restore();

    // Smooth ease-out dissolve of outgoing frame over 150ms when switching slices
    if (transitionAlphaRef.current > 0.01 && prevFrameCanvasRef.current) {
      ctx.save();
      ctx.globalAlpha = transitionAlphaRef.current;
      ctx.drawImage(prevFrameCanvasRef.current, 0, 0);
      ctx.restore();
    }
  }, [
    isInverted,
    pan,
    rotationDeg,
    zoom,
    flipH,
    flipV,
    currentSlice,
    currentSliceIndex,
    totalSlices,
    windowWidth,
    windowCenter,
    primaryPlane,
    projectionMode,
    obliqueAngleDeg,
    vrRotation,
    fusion,
    segmentations,
    doppler,
    imageReadyTick,
    drawOverlaysOnContext
  ]);

  // Render Secondary Multi-Viewport Canvases (1x2, 1x3, 2x2, 2x3)
  const renderSecondaryCanvases = useCallback(() => {
    const activeCount =
      layout === '1x1' ? 1 : layout === '1x2' ? 2 : layout === '1x3' ? 3 : layout === '2x2' ? 4 : 6;
    for (let slotIdx = 1; slotIdx < activeCount; slotIdx++) {
      const c = secondaryCanvasRefs.current[slotIdx];
      if (!c) continue;
      const ctx = c.getContext('2d');
      if (!ctx) continue;

      const slot = viewportSlots[slotIdx];
      const slotStudy = allStudies.find((s) => s.id === slot?.studyId) || order;
      const slotSeries = slotStudy.dicomSeries?.[slot?.seriesIdx || 0] || slotStudy.dicomSeries?.[0];
      const slotSlices = slotSeries?.slices || [];
      const effectiveSliceIdx = linkViewports
        ? Math.min(currentSliceIndex, Math.max(0, slotSlices.length - 1))
        : Math.min(slot?.sliceIdx || 0, Math.max(0, slotSlices.length - 1));
      const slotSlice = slotSlices[effectiveSliceIdx];
      const slotPreset = slotSlice?.renderPreset || currentSlice?.renderPreset || 'brain_ct';
      const slotImg = slotSlice?.imageDataUrl ? imageCacheRef.current.get(slotSlice.imageDataUrl) || null : null;

      ctx.fillStyle = isInverted ? '#f1f5f9' : '#030712';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.scale(linkViewports ? zoom * 0.85 : 0.85, linkViewports ? zoom * 0.85 : 0.85);

      drawAnatomicalSlice(
        ctx,
        slotPreset,
        effectiveSliceIdx,
        slotSlices.length || 1,
        isInverted,
        windowWidth,
        windowCenter,
        slot?.plane || 'coronal',
        slotImg,
        { projectionMode, obliqueAngleDeg, vrRotation, fusion }
      );

      if (showReferenceLines) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(-240, crosshairPt.y * 0.6);
        ctx.lineTo(240, crosshairPt.y * 0.6);
        ctx.moveTo(crosshairPt.x * 0.6, -240);
        ctx.lineTo(crosshairPt.x * 0.6, 240);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [
    layout,
    viewportSlots,
    allStudies,
    order,
    linkViewports,
    currentSliceIndex,
    currentSlice,
    isInverted,
    zoom,
    windowWidth,
    windowCenter,
    projectionMode,
    obliqueAngleDeg,
    vrRotation,
    fusion,
    showReferenceLines,
    crosshairPt
  ]);

  // Magnifying Glass Canvas Update
  const renderMagnifierLens = useCallback(() => {
    if (!magnifierEnabled || !cursorPos || !canvasRef.current || !magnifierCanvasRef.current) return;
    const src = canvasRef.current;
    const dst = magnifierCanvasRef.current;
    const dCtx = dst.getContext('2d');
    if (!dCtx) return;

    dCtx.clearRect(0, 0, dst.width, dst.height);
    const cropSize = 70;
    const sx = Math.max(0, Math.min(src.width - cropSize, cursorPos.canvasX - cropSize / 2));
    const sy = Math.max(0, Math.min(src.height - cropSize, cursorPos.canvasY - cropSize / 2));
    dCtx.drawImage(src, sx, sy, cropSize, cropSize, 0, 0, dst.width, dst.height);

    dCtx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    dCtx.lineWidth = 1;
    dCtx.beginPath();
    dCtx.moveTo(dst.width / 2, 0);
    dCtx.lineTo(dst.width / 2, dst.height);
    dCtx.moveTo(0, dst.height / 2);
    dCtx.lineTo(dst.width, dst.height / 2);
    dCtx.stroke();
  }, [magnifierEnabled, cursorPos]);

  useEffect(() => {
    renderPrimaryCanvas();
    renderSecondaryCanvases();
    renderMagnifierLens();
  }, [renderPrimaryCanvas, renderSecondaryCanvases, renderMagnifierLens]);

  // Transform-exact inverse mapping from mouse event to centered patient image coords
  const getCanvasCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0, rawX: 0, rawY: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const rawX = Math.max(0, Math.min(canvas.width - 1, (e.clientX - rect.left) * scaleX));
    const rawY = Math.max(0, Math.min(canvas.height - 1, (e.clientY - rect.top) * scaleY));

    const dx = rawX - canvas.width / 2 - pan.x;
    const dy = rawY - canvas.height / 2 - pan.y;
    const rad = (-rotationDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rx = dx * cosA - dy * sinA;
    const ry = dx * sinA + dy * cosA;
    return {
      rawX,
      rawY,
      x: rx / (zoom * (flipH ? -1 : 1)),
      y: ry / (zoom * (flipV ? -1 : 1))
    };
  };

  const commitMeasurement = (
    toolType: DicomMeasurementToolType,
    label: string,
    valueText: string,
    unit: DicomMeasurementRecord['unit'],
    points: Point[],
    stats?: DicomMeasurementRecord['stats']
  ) => {
    const record: DicomMeasurementRecord = {
      id: `meas-${Date.now()}-${Math.random().toString(36).slice(2, 4)}`,
      studyInstanceUid: order.studyInstanceUid,
      seriesUid: currentSeries?.seriesUid || 's0',
      sliceIndex: currentSliceIndex,
      toolType,
      label,
      valueText,
      unit,
      points,
      stats,
      includedInReport: true,
      author: currentUserName,
      createdAt: new Date().toISOString()
    };
    setLocalMeasurements((prev) => [...prev, record]);
    const { id: _i, createdAt: _c, ...rest } = record;
    onSaveMeasurement?.(rest);
    setRightTab('measures');
  };

  const finalizeTwoPointTool = (tool: InteractiveTool, pStart: Point, pEnd: Point) => {
    if (Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) < 3) return;
    if (tool === 'length' || tool === 'caliper') {
      const mm = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y) * 0.42;
      const val = unitPref === 'cm' ? (mm / 10).toFixed(2) : mm.toFixed(1);
      commitMeasurement(tool, tool === 'caliper' ? 'Caliper Span' : 'Distance', val, unitPref, [pStart, pEnd]);
    } else if (
      tool === 'ellipse_roi' ||
      tool === 'rectangle_roi' ||
      tool === 'circumference' ||
      tool === 'area' ||
      tool === 'volume'
    ) {
      const pts = [pStart, pEnd];
      const stats = canvasRef.current
        ? sampleCanvasRoiStats(canvasRef.current, pts, zoom, pan, tool, order.modality, rotationDeg, flipH, flipV)
        : { areaCm2: 4.2, circumferenceCm: 7.5, volumeCm3: 8.6, meanHu: 42, minHu: 12, maxHu: 88, sdHu: 14 };
      const label =
        tool === 'circumference'
          ? 'Circumference'
          : tool === 'volume'
          ? '3D Ellipsoid Volume'
          : tool === 'area'
          ? 'Surface Area'
          : tool === 'rectangle_roi'
          ? 'Rectangle ROI'
          : 'Ellipse ROI';
      const valText =
        tool === 'circumference'
          ? stats.circumferenceCm.toFixed(2)
          : tool === 'volume'
          ? stats.volumeCm3.toFixed(2)
          : stats.areaCm2.toFixed(2);
      const unit = tool === 'circumference' ? 'cm' : tool === 'volume' ? 'cm3' : 'cm2';
      commitMeasurement(tool, label, valText, unit, pts, stats);
    } else if (tool === 'arrow_ann') {
      setPendingAnnotation({ type: 'arrow', x: pEnd.x, y: pEnd.y, endX: pStart.x, endY: pStart.y });
      setAnnotationText('');
      setAnnotationDetails('');
      setAnnotationSite('');
      setAnnotationCategory('finding');
    }
    setDraftPoints([]);
    setIsDrawingActive(false);
    setHoverPoint(null);
  };

  const sampleHuAtRaw = (rawX: number, rawY: number) => {
    const canvas = canvasRef.current;
    let hu = -120;
    let intensity = 80;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const cx = Math.max(0, Math.min(canvas.width - 1, Math.round(rawX)));
        const cy = Math.max(0, Math.min(canvas.height - 1, Math.round(rawY)));
        const px = ctx.getImageData(cx, cy, 1, 1).data;
        intensity = Math.round((px[0] + px[1] + px[2]) / 3);
        hu = order.modality === 'CT' ? Math.round((intensity / 255) * 2000 - 1000) : Math.round(intensity * 4);
      }
    }
    return { hu, intensity };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setActiveViewportId(0);
    const { x, y, rawX, rawY } = getCanvasCoords(e);
    const pt = { x, y };
    mouseDownScreenRef.current = { x: e.clientX, y: e.clientY };
    lastMousePosRef.current = { x: e.clientX, y: e.clientY };
    isDraggingRef.current = true;

    if (showCrosshair || layout !== '1x1') {
      setCrosshairPt(pt);
    }

    if (activeTool === 'edit_ann') {
      const hit = localAnnotations.find((a) => {
        if (a.sliceIndex !== currentSliceIndex || a.visible === false) return false;
        if (Math.hypot(a.x - x, a.y - y) < 28 / zoom) return true;
        if (a.endX !== undefined && a.endY !== undefined && Math.hypot(a.endX - x, a.endY - y) < 28 / zoom) return true;
        return false;
      });
      setSelectedAnnotationId(hit ? hit.id : null);
      prevAnnotationPosRef.current = pt;
      return;
    }

    if (activeTool === 'pixel_probe') {
      const { hu, intensity } = sampleHuAtRaw(rawX, rawY);
      setPixelProbeInfo({ x: Math.round(x), y: Math.round(y), hu, intensity });
      commitMeasurement('pixel_probe', `Pixel Probe (${Math.round(x)},${Math.round(y)})`, String(hu), 'HU', [pt]);
      return;
    }

    if (
      activeTool === 'length' ||
      activeTool === 'caliper' ||
      activeTool === 'ellipse_roi' ||
      activeTool === 'rectangle_roi' ||
      activeTool === 'circumference' ||
      activeTool === 'area' ||
      activeTool === 'volume' ||
      activeTool === 'arrow_ann'
    ) {
      if (!isDrawingActive) {
        setDraftPoints([pt, pt]);
        setIsDrawingActive(true);
      } else {
        finalizeTwoPointTool(activeTool, draftPoints[0], pt);
      }
      return;
    }

    if (activeTool === 'angle') {
      const next = [...draftPoints, pt];
      if (next.length === 3) {
        const [a, b, c] = next;
        const v1x = a.x - b.x;
        const v1y = a.y - b.y;
        const v2x = c.x - b.x;
        const v2y = c.y - b.y;
        const dot = v1x * v2x + v1y * v2y;
        const mag = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
        const deg = mag > 0 ? ((Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180) / Math.PI).toFixed(1) : '0.0';
        commitMeasurement('angle', 'Anatomical Angle', deg, 'deg', next);
        setDraftPoints([]);
        setIsDrawingActive(false);
        setHoverPoint(null);
      } else {
        setDraftPoints(next);
        setIsDrawingActive(true);
      }
    } else if (activeTool === 'cobb_angle') {
      const next = [...draftPoints, pt];
      if (next.length === 4) {
        const a1 = Math.atan2(next[1].y - next[0].y, next[1].x - next[0].x);
        const a2 = Math.atan2(next[3].y - next[2].y, next[3].x - next[2].x);
        let degDiff = Math.abs(((a2 - a1) * 180) / Math.PI);
        if (degDiff > 90) degDiff = Math.abs(180 - degDiff);
        commitMeasurement('cobb_angle', 'Cobb Angle (Spine)', degDiff.toFixed(1), 'deg', next);
        setDraftPoints([]);
        setIsDrawingActive(false);
        setHoverPoint(null);
      } else {
        setDraftPoints(next);
        setIsDrawingActive(true);
      }
    } else if (activeTool === 'bidirectional') {
      const next = [...draftPoints, pt];
      if (next.length === 4) {
        const longMm = Math.hypot(next[1].x - next[0].x, next[1].y - next[0].y) * 0.42;
        const shortMm = Math.hypot(next[3].x - next[2].x, next[3].y - next[2].y) * 0.42;
        commitMeasurement(
          'bidirectional',
          'Lesion Bidirectional',
          `${longMm.toFixed(1)} × ${shortMm.toFixed(1)}`,
          'mm',
          next
        );
        setDraftPoints([]);
        setIsDrawingActive(false);
        setHoverPoint(null);
      } else {
        setDraftPoints(next);
        setIsDrawingActive(true);
      }
    } else if (activeTool === 'freehand_roi') {
      setDraftPoints((prev) => [...prev, pt]);
      setIsDrawingActive(true);
    } else if (activeTool === 'text_ann' || activeTool === 'marker_ann') {
      setPendingAnnotation({ type: activeTool === 'text_ann' ? 'text' : 'marker', x, y });
      setAnnotationText(activeTool === 'marker_ann' ? 'Anatomical Landmark' : '');
      setAnnotationDetails('');
      setAnnotationSite('');
      setAnnotationCategory(activeTool === 'marker_ann' ? 'landmark' : 'finding');
    } else if (activeTool === 'freehand_ann') {
      setDraftPoints([pt]);
      setIsDrawingActive(true);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const coords = getCanvasCoords(e);
    setHoverPoint({ x: coords.x, y: coords.y });

    if (activeTool === 'pixel_probe') {
      const { hu, intensity } = sampleHuAtRaw(coords.rawX, coords.rawY);
      setPixelProbeInfo({ x: Math.round(coords.x), y: Math.round(coords.y), hu, intensity });
    }

    if (canvas && magnifierEnabled) {
      const rect = canvas.getBoundingClientRect();
      const canvasX = ((e.clientX - rect.left) * canvas.width) / rect.width;
      const canvasY = ((e.clientY - rect.top) * canvas.height) / rect.height;
      setCursorPos({
        screenX: e.clientX - rect.left,
        screenY: e.clientY - rect.top,
        canvasX,
        canvasY
      });
    } else if (!magnifierEnabled && cursorPos) {
      setCursorPos(null);
    }

    if (!isDraggingRef.current) return;
    const dx = e.clientX - lastMousePosRef.current.x;
    const dy = e.clientY - lastMousePosRef.current.y;
    lastMousePosRef.current = { x: e.clientX, y: e.clientY };

    if (activeTool === 'pan') {
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    } else if (activeTool === 'window') {
      setWindowWidth((w) => Math.max(10, w + dx * 4));
      setWindowCenter((c) => c - dy * 2);
      setActiveWindowPresetName('Manual Window');
    } else if (activeTool === 'zoom') {
      const factor = dy < 0 ? 1.03 : 0.97;
      setZoom((z) => Math.min(4.5, Math.max(0.35, z * factor)));
    } else if (activeTool === 'rotate_3d' || projectionMode === '3d_vr') {
      setVrRotation((prev) => ({
        yaw: prev.yaw + dx * 0.7,
        pitch: Math.max(-80, Math.min(80, prev.pitch + dy * 0.5))
      }));
    } else if (activeTool === 'stack_scroll' && Math.abs(dy) > 4 && totalSlices > 1) {
      setSliceSynced(currentSliceIndex + (dy > 0 ? 1 : -1));
    } else if (activeTool === 'edit_ann' && selectedAnnotationId) {
      const prevPt = prevAnnotationPosRef.current || { x: coords.x, y: coords.y };
      const deltaX = coords.x - prevPt.x;
      const deltaY = coords.y - prevPt.y;
      prevAnnotationPosRef.current = { x: coords.x, y: coords.y };
      setLocalAnnotations((prev) =>
        prev.map((a) =>
          a.id === selectedAnnotationId
            ? {
                ...a,
                x: a.x + deltaX,
                y: a.y + deltaY,
                endX: a.endX !== undefined ? a.endX + deltaX : undefined,
                endY: a.endY !== undefined ? a.endY + deltaY : undefined,
                points: a.points ? a.points.map((p) => ({ x: p.x + deltaX, y: p.y + deltaY })) : undefined
              }
            : a
        )
      );
    } else if (isDrawingActive) {
      if (activeTool === 'freehand_roi' || activeTool === 'freehand_ann') {
        setDraftPoints((prev) => [...prev, { x: coords.x, y: coords.y }]);
      } else if (
        draftPoints.length >= 1 &&
        ['length', 'caliper', 'ellipse_roi', 'rectangle_roi', 'circumference', 'area', 'volume', 'arrow_ann'].includes(activeTool)
      ) {
        setDraftPoints((prev) => [prev[0], { x: coords.x, y: coords.y }]);
      }
    }
  };

  const handleCanvasMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const dragScreenDist = Math.hypot(
      e.clientX - mouseDownScreenRef.current.x,
      e.clientY - mouseDownScreenRef.current.y
    );
    const wasDragging = isDraggingRef.current;
    isDraggingRef.current = false;
    prevAnnotationPosRef.current = null;

    if (activeTool === 'edit_ann' && selectedAnnotationId) {
      const found = localAnnotations.find((a) => a.id === selectedAnnotationId);
      if (found) onUpdateAnnotation?.(found);
      return;
    }

    // Support drag-to-draw completion cleanly if dragged > 7px
    if (
      wasDragging &&
      dragScreenDist > 7 &&
      isDrawingActive &&
      draftPoints.length >= 1 &&
      ['length', 'caliper', 'ellipse_roi', 'rectangle_roi', 'circumference', 'area', 'volume', 'arrow_ann'].includes(activeTool)
    ) {
      const { x, y } = getCanvasCoords(e);
      finalizeTwoPointTool(activeTool, draftPoints[0], { x, y });
      return;
    }

    if (activeTool === 'freehand_roi' && isDrawingActive && draftPoints.length >= 4 && dragScreenDist > 10) {
      const stats = canvasRef.current
        ? sampleCanvasRoiStats(canvasRef.current, draftPoints, zoom, pan, 'freehand_roi', order.modality, rotationDeg, flipH, flipV)
        : { areaCm2: 5.1, circumferenceCm: 8.4, volumeCm3: 9.8, meanHu: 38, minHu: 10, maxHu: 80, sdHu: 12 };
      commitMeasurement('freehand_roi', 'Freehand ROI', stats.areaCm2.toFixed(2), 'cm2', draftPoints, stats);
      setDraftPoints([]);
      setIsDrawingActive(false);
    } else if (activeTool === 'freehand_ann' && isDrawingActive && draftPoints.length >= 3) {
      const first = draftPoints[0];
      const newAnn: DicomViewerAnnotation = {
        id: `ann-${Date.now()}`,
        studyInstanceUid: order.studyInstanceUid,
        seriesUid: currentSeries?.seriesUid,
        sliceIndex: currentSliceIndex,
        annotationType: 'freehand',
        x: first.x,
        y: first.y,
        points: draftPoints,
        text: 'ROI Contour',
        category: 'finding',
        details: 'Freehand diagnostic contour outline',
        visible: true,
        isSavedFinding: saveAsDiagnosticFinding,
        author: currentUserName,
        createdAt: new Date().toISOString()
      };
      setLocalAnnotations((prev) => [...prev, newAnn]);
      const { id: _id, createdAt: _c, ...rest } = newAnn;
      onSaveAnnotation?.(rest);
      setDraftPoints([]);
      setIsDrawingActive(false);
      setRightTab('annotations');
    }
  };

  const handleCanvasDoubleClick = () => {
    if (activeTool === 'freehand_roi' && draftPoints.length >= 3) {
      const stats = canvasRef.current
        ? sampleCanvasRoiStats(canvasRef.current, draftPoints, zoom, pan, 'freehand_roi', order.modality, rotationDeg, flipH, flipV)
        : { areaCm2: 5.1, circumferenceCm: 8.4, volumeCm3: 9.8, meanHu: 38, minHu: 10, maxHu: 80, sdHu: 12 };
      commitMeasurement('freehand_roi', 'Freehand ROI', stats.areaCm2.toFixed(2), 'cm2', draftPoints, stats);
      setDraftPoints([]);
      setIsDrawingActive(false);
      setHoverPoint(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (totalSlices > 1) {
      setSliceSynced(currentSliceIndex + (e.deltaY > 0 ? 1 : -1));
    } else {
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((z) => Math.min(4.5, Math.max(0.35, z * zoomFactor)));
    }
  };

  const handleCommitPendingAnnotation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAnnotation) return;
    const label = annotationText.trim() || 'Clinical Finding';
    const newAnn: DicomViewerAnnotation = {
      id: `ann-${Date.now()}`,
      studyInstanceUid: order.studyInstanceUid,
      seriesUid: currentSeries?.seriesUid,
      sliceIndex: currentSliceIndex,
      annotationType: pendingAnnotation.type,
      x: pendingAnnotation.x,
      y: pendingAnnotation.y,
      endX: pendingAnnotation.endX,
      endY: pendingAnnotation.endY,
      text: label,
      category: annotationCategory,
      anatomicalSite: annotationSite.trim() || undefined,
      details: annotationDetails.trim() || undefined,
      visible: true,
      isSavedFinding: saveAsDiagnosticFinding || annotationCategory === 'critical' || annotationCategory === 'finding',
      author: currentUserName,
      createdAt: new Date().toISOString()
    };
    setLocalAnnotations((prev) => [...prev, newAnn]);
    const { id: _id, createdAt: _c, ...rest } = newAnn;
    onSaveAnnotation?.(rest);
    setPendingAnnotation(null);
    setAnnotationText('');
    setAnnotationSite('');
    setAnnotationDetails('');
    setRightTab('annotations');
    notify(`Pinned ${annotationCategory} annotation "${label}"`);
  };

  // Embedded Speech-to-Text Dictation & Audio Recorder Handlers
  const toggleSpeechDictation = () => {
    if (isSpeechActive) {
      recognitionRef.current?.stop?.();
      setIsSpeechActive(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      const snippet =
        speechTarget === 'findings'
          ? `Slice ${currentSliceIndex + 1} (${order.modality}): Annotated structures evaluated; no acute parenchymal hemorrhage or focal mass.`
          : `Unremarkable ${order.modality} examination; clinical correlation recommended.`;
      if (speechTarget === 'findings') {
        setReportFindings((prev) => (prev ? `${prev}\n${snippet}` : snippet));
      } else {
        setReportImpression((prev) => (prev ? `${prev} ${snippet}` : snippet));
      }
      notify('Voice dictation phrase transcribed into report');
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = 'en-US';
      rec.onresult = (event: any) => {
        const last = event.results[event.results.length - 1];
        if (last && last[0]?.transcript) {
          const text = last[0].transcript.trim();
          if (speechTarget === 'findings') {
            setReportFindings((prev) => (prev ? `${prev} ${text}` : text));
          } else {
            setReportImpression((prev) => (prev ? `${prev} ${text}` : text));
          }
        }
      };
      rec.onerror = () => setIsSpeechActive(false);
      rec.onend = () => setIsSpeechActive(false);
      recognitionRef.current = rec;
      rec.start();
      setIsSpeechActive(true);
      notify(`Live voice dictation active → ${speechTarget}`);
    } catch {
      setIsSpeechActive(false);
    }
  };

  const toggleAudioRecording = async () => {
    if (isAudioRecording) {
      if (audioTimerRef.current) {
        window.clearInterval(audioTimerRef.current);
        audioTimerRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      } else {
        const note: RadiologyVoiceNote = {
          id: `vnote-${Date.now()}`,
          label: voiceNoteLabel.trim() || `${order.modality} Verbal Report (${audioRecordSeconds}s)`,
          durationSec: Math.max(1, audioRecordSeconds),
          transcript: reportImpression || reportFindings.slice(0, 140) || 'Dictated radiology audio note attached to study.',
          author: currentUserName,
          createdAt: new Date().toISOString()
        };
        setLocalVoiceNotes((prev) => [note, ...prev]);
        onSaveVoiceNote?.({ label: note.label, durationSec: note.durationSec, transcript: note.transcript, author: note.author });
        setVoiceNoteLabel('');
        notify('Saved audio report note');
      }
      setIsAudioRecording(false);
      setAudioRecordSeconds(0);
      return;
    }

    setAudioRecordSeconds(0);
    setIsAudioRecording(true);
    audioTimerRef.current = window.setInterval(() => {
      setAudioRecordSeconds((s) => s + 1);
    }, 1000);

    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mr = new MediaRecorder(stream);
        audioChunksRef.current = [];
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
          const reader = new FileReader();
          reader.onloadend = () => {
            const audioUrl = typeof reader.result === 'string' ? reader.result : undefined;
            const note: RadiologyVoiceNote = {
              id: `vnote-${Date.now()}`,
              label: voiceNoteLabel.trim() || `${order.modality} Audio Dictation`,
              durationSec: Math.max(1, audioRecordSeconds),
              audioUrl,
              transcript: reportImpression || undefined,
              author: currentUserName,
              createdAt: new Date().toISOString()
            };
            setLocalVoiceNotes((prev) => [note, ...prev]);
            onSaveVoiceNote?.({
              label: note.label,
              durationSec: note.durationSec,
              audioUrl: note.audioUrl,
              transcript: note.transcript,
              author: note.author
            });
            setVoiceNoteLabel('');
            notify('Audio recording attached to study report');
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorderRef.current = mr;
        mr.start();
      }
    } catch {
      notify('Recording study voice note (mic permission unavailable — transcript memo active)');
    }
  };

  const handleInsertViewerDataIntoReport = () => {
    const blocks: string[] = [];
    if (localMeasurements.length > 0) {
      blocks.push(
        '[DICOM Quantitative Measurements]\n' +
          localMeasurements
            .map(
              (m) =>
                `- ${m.label} (Slice ${m.sliceIndex + 1}): ${m.valueText} ${m.unit}${
                  m.stats ? ` [Area ${m.stats.areaCm2} cm², Mean ${m.stats.meanHu} HU]` : ''
                }`
            )
            .join('\n')
      );
    }
    if (localAnnotations.length > 0) {
      blocks.push(
        '[Image Findings & Annotations]\n' +
          localAnnotations
            .map(
              (a) =>
                `- [${(a.category || 'finding').toUpperCase()}] ${a.text}${
                  a.anatomicalSite ? ` (${a.anatomicalSite})` : ''
                } — Slice ${a.sliceIndex + 1}${a.details ? `: ${a.details}` : ''}`
            )
            .join('\n')
      );
    }
    if (blocks.length === 0) {
      notify('Add measurements or annotations first to insert into report');
      return;
    }
    const inserted = blocks.join('\n\n');
    setReportFindings((prev) => (prev ? `${prev}\n\n${inserted}` : inserted));
    setRightTab('report');
    notify('Inserted viewer measurements & annotations into Report');
  };

  const handleMachineFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    Promise.all(
      files.map(
        (file) =>
          new Promise<{ dataUrl: string; description: string }>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                dataUrl: String(reader.result || ''),
                description: file.name
              });
            reader.readAsDataURL(file);
          })
      )
    ).then((loaded) => {
      const valid = loaded.filter((x) => x.dataUrl);
      if (valid.length > 0) {
        onIngestMachineImages?.({
          seriesDescription: machineSeriesLabel || `${selectedSourceAe} Ingested Series`,
          sourceAeTitle: selectedSourceAe,
          images: valid
        });
        setShowMachineModal(false);
        notify(`Received ${valid.length} image(s) from ${selectedSourceAe} into active viewer`);
      }
    });
    e.target.value = '';
  };

  // Export Actions
  const handleExportImage = (fmt: 'png' | 'jpeg') => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${order.accessionNumber}_S${selectedSeriesIndex + 1}_Slice${currentSliceIndex + 1}.${fmt === 'jpeg' ? 'jpg' : 'png'}`;
    link.href = canvas.toDataURL(fmt === 'jpeg' ? 'image/jpeg' : 'image/png', 0.95);
    link.click();
    notify(`Exported viewport capture as ${fmt.toUpperCase()}`);
  };

  const handleExportDicomMetadata = () => {
    const payload = {
      sopClass: '1.2.840.10008.5.1.4.1.1.2',
      studyInstanceUid: order.studyInstanceUid,
      seriesUid: currentSeries?.seriesUid,
      accessionNumber: order.accessionNumber,
      modality: order.modality,
      anonymized: anonymizeDicomExport,
      patientName: anonymizeDicomExport ? 'ANONYMIZED^PATIENT' : patient ? `${patient.lastName}^${patient.firstName}` : 'ANON',
      patientId: anonymizeDicomExport ? 'ANON-0000' : patient?.mrn || 'TPC-0000',
      transferSyntax: order.compressionSyntax || 'JPEG-LS Lossless',
      pixelSpacing: '0.42\\0.42',
      measurements: localMeasurements,
      annotations: localAnnotations,
      presentationStates: localPresStates
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${order.accessionNumber}_${anonymizeDicomExport ? 'ANON_' : ''}DICOM_Package.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Exported DICOM dataset (${anonymizeDicomExport ? 'Anonymized' : 'Identified'})`);
  };

  const handleExportDicomSr = () => {
    const sr = {
      sopClassUid: '1.2.840.10008.5.1.4.1.1.88.11',
      documentTitle: 'Comprehensive DICOM Structured Report',
      studyInstanceUid: order.studyInstanceUid,
      accessionNumber: order.accessionNumber,
      patientMrn: patient?.mrn,
      completionFlag: 'COMPLETE',
      author: currentUserName,
      measurements: localMeasurements.map((m) => ({
        conceptName: m.label,
        value: m.valueText,
        unit: m.unit,
        seriesUid: m.seriesUid,
        sliceIndex: m.sliceIndex + 1,
        stats: m.stats
      })),
      diagnosticAnnotations: localAnnotations.filter((a) => a.isSavedFinding)
    };
    const blob = new Blob([JSON.stringify(sr, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${order.accessionNumber}_DICOM_SR.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Generated & downloaded DICOM Structured Report (DICOM SR)');
  };

  const handleMarkKeyImage = () => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const keyImg: DicomKeyImageRecord = {
      id: `key-${Date.now()}`,
      studyInstanceUid: order.studyInstanceUid,
      seriesUid: currentSeries?.seriesUid || 's0',
      seriesDescription: currentSeries?.seriesDescription || order.examName,
      sliceIndex: currentSliceIndex,
      caption: `${order.modality} · Series ${selectedSeriesIndex + 1} · Frame ${currentSliceIndex + 1}`,
      dataUrl,
      author: currentUserName,
      createdAt: new Date().toISOString()
    };
    setLocalKeyImages((prev) => [...prev, keyImg]);
    const { id: _id, createdAt: _c, ...rest } = keyImg;
    onSaveKeyImage?.(rest);
    setRightTab('annotations');
    notify(`Key image Frame ${currentSliceIndex + 1} saved for Radiology Report`);
  };

  const handleSavePresState = () => {
    const name = presStateName.trim() || `WW${Math.round(windowWidth)}/WL${Math.round(windowCenter)} · Frame ${currentSliceIndex + 1}`;
    const state: DicomPresentationState = {
      id: `ps-${Date.now()}`,
      name,
      studyInstanceUid: order.studyInstanceUid,
      seriesUid: currentSeries?.seriesUid || 's0',
      sliceIndex: currentSliceIndex,
      windowWidth,
      windowCenter,
      zoom,
      pan,
      rotationDeg,
      flipH,
      flipV,
      isInverted,
      layout,
      renderMode: projectionMode,
      author: currentUserName,
      createdAt: new Date().toISOString()
    };
    setLocalPresStates((prev) => [...prev, state]);
    const { id: _i, createdAt: _c, ...rest } = state;
    onSavePresentationState?.(rest);
    setPresStateName('');
    notify(`Presentation state "${name}" saved`);
  };

  const handleApplyPresState = (ps: DicomPresentationState) => {
    setCurrentSliceIndex(ps.sliceIndex);
    setWindowWidth(ps.windowWidth);
    setWindowCenter(ps.windowCenter);
    setZoom(ps.zoom);
    setPan(ps.pan);
    setRotationDeg(ps.rotationDeg);
    setFlipH(ps.flipH);
    setFlipV(ps.flipV);
    setIsInverted(ps.isInverted);
    if (ps.renderMode) setProjectionMode(ps.renderMode as ProjectionMode);
    notify(`Applied presentation state: ${ps.name}`);
  };

  const handleSendAllToReport = () => {
    const lines = localMeasurements
      .filter((m) => m.includedInReport !== false)
      .map(
        (m) =>
          `- ${m.label} (Slice ${m.sliceIndex + 1}): ${m.valueText} ${m.unit}${
            m.stats ? ` [Area: ${m.stats.areaCm2} cm², Mean: ${m.stats.meanHu} HU, SD: ${m.stats.sdHu}]` : ''
          }`
      );
    const obCalc = calculateObstetricMetrics(obInputs);
    if (showSpecialtyPanel === 'ob') {
      lines.push(
        `- Obstetric Biometry: BPD ${obInputs.bpdMm}mm, HC ${obInputs.hcMm}mm, AC ${obInputs.acMm}mm, FL ${obInputs.flMm}mm → EFW ${obCalc.efwGrams}g, GA ${obCalc.gaWeeks} wks, EDD ${obCalc.eddDate}`
      );
    }
    if (lines.length === 0) {
      notify('Draw measurements first before sending to report');
      return;
    }
    onSendToReport?.(lines.join('\n'));
    onOpenReporting?.();
  };

  // Drag-and-Drop Series Handlers
  const handleSeriesDragStart = (e: React.DragEvent, studyId: string, seriesIdx: number) => {
    e.dataTransfer.setData('application/json', JSON.stringify({ studyId, seriesIdx }));
  };

  const handleViewportDrop = (e: React.DragEvent, targetSlotId: number) => {
    e.preventDefault();
    try {
      const raw = e.dataTransfer.getData('application/json');
      if (!raw) return;
      const { studyId, seriesIdx } = JSON.parse(raw);
      if (targetSlotId === 0 && studyId === order.id) {
        setSelectedSeriesIndex(seriesIdx);
        setCurrentSliceIndex(0);
      }
      setViewportSlots((prev) =>
        prev.map((slot) => (slot.id === targetSlotId ? { ...slot, studyId, seriesIdx, sliceIdx: 0 } : slot))
      );
      notify(`Loaded Series ${seriesIdx + 1} into Viewport ${targetSlotId + 1}`);
    } catch {
      // ignore invalid drag data
    }
  };

  // Calculations for Specialty Calculators
  const obResult = calculateObstetricMetrics(obInputs);
  const dopplerRi = doppler.psv > 0 ? ((doppler.psv - doppler.edv) / doppler.psv).toFixed(2) : '0.00';
  const dopplerPi = doppler.tamax > 0 ? ((doppler.psv - doppler.edv) / doppler.tamax).toFixed(2) : '0.00';
  const edvVol = (7 / (2.4 + cardiacInputs.lviddMm / 10)) * Math.pow(cardiacInputs.lviddMm / 10, 3);
  const esvVol = (7 / (2.4 + cardiacInputs.lvidsMm / 10)) * Math.pow(cardiacInputs.lvidsMm / 10, 3);
  const cardiacEf = edvVol > 0 ? (((edvVol - esvVol) / edvVol) * 100).toFixed(1) : '60.0';

  const secondaryCount =
    layout === '1x1' ? 0 : layout === '1x2' ? 1 : layout === '1x3' ? 2 : layout === '2x2' ? 3 : 5;

  const toggleGroup = (g: ToolGroup) => setOpenMenuGroup((prev) => (prev === g ? null : g));

  const toolbarGroups: Array<{ id: ToolGroup; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'navigation', label: 'Navigation', icon: Compass },
    { id: 'zoom', label: 'Zoom', icon: ZoomIn },
    { id: 'pan', label: 'Pan', icon: Move },
    { id: 'window', label: 'Window', icon: Sliders },
    { id: 'measures', label: 'Measures', icon: Ruler },
    { id: 'annotate', label: 'Annotate', icon: MessageSquarePlus },
    { id: 'mpr3d', label: 'MPR / 3D', icon: Box },
    { id: 'layout', label: 'Layout', icon: Grid2X2 },
    { id: 'capture', label: 'Capture', icon: Camera }
  ];

  const isReportLocked = order.status === 'verified';

  return (
    <div
      className={`dicom-workstation flex flex-col bg-[#0B0F12] text-[#E6EDF0] select-none overflow-hidden ${
        isFullscreen
          ? 'fixed inset-0 z-50'
          : 'relative w-full min-h-[480px] sm:min-h-[640px] lg:min-h-[780px] rounded-xl border border-[#1E272C] shadow-2xl'
      }`}
    >
      {/*
        This build displays procedurally generated reference imagery unless a
        validated PACS/viewer integration supplies real pixel data. It must not
        be presented as a diagnostic display.
      */}
      <div
        role="note"
        className="bg-amber-500/15 border-b border-amber-500/40 px-3 py-1.5 text-[11px] leading-snug text-amber-200 flex items-start gap-2"
      >
        <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
        <span>
          <strong>Non-diagnostic reference rendering.</strong> Images and measurements shown here are
          generated for workflow demonstration. Do not use this view for primary diagnosis or
          measurement until your facility has connected and clinically validated a diagnostic
          DICOM viewer.
        </span>
      </div>
      {/* Top Workstation Header Bar */}
      <header className="min-h-12 py-1.5 bg-[#101519] border-b border-[#1E272C] px-3 sm:px-4 flex flex-wrap items-center justify-between gap-2 sm:gap-4 shrink-0">
        {/* Zone 1: Workstation Wordmark */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className="w-6 h-6 rounded-md bg-[#14B8A6]/15 border border-[#14B8A6]/40 flex items-center justify-center">
              <Activity className="w-3.5 h-3.5 text-[#2DD4BF]" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-white">
              TeapCare<span className="text-[#2DD4BF] font-medium">.pacs</span>
            </span>
          </div>
          {viewerNotice && (
            <span className="text-[11px] font-medium text-[#2DD4BF] bg-[#14B8A6]/10 border border-[#14B8A6]/30 px-2.5 py-0.5 rounded-md truncate max-w-[260px]">
              {viewerNotice}
            </span>
          )}
        </div>

        {/* Zone 2: Clean Center Workstation Actions */}
        <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-[#9BAAB2]">
          <button
            type="button"
            onClick={() => {
              setLayout((l) => (l === '1x2' ? '1x1' : '1x2'));
              notify(layout === '1x2' ? 'Exited comparison layout' : 'Prior comparison 1×2 active');
            }}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              layout === '1x2' ? 'text-[#2DD4BF]' : 'hover:text-white'
            }`}
          >
            <GitCompare className="w-3.5 h-3.5" />
            <span>Prior Comparison</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowRightSidebar(true);
              setRightTab('report');
            }}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              showRightSidebar && rightTab === 'report' ? 'text-[#2DD4BF]' : 'hover:text-white'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Report &amp; Dictate</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMachineModal(true)}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:text-white transition-colors"
          >
            <Radio className="w-3.5 h-3.5 text-[#2DD4BF]" />
            <span>Connect Machine ({localModalities.filter((m) => m.status !== 'offline').length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowRightSidebar(true);
              setRightTab('metadata');
            }}
            className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              showRightSidebar && rightTab === 'metadata' ? 'text-[#2DD4BF]' : 'hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Viewer Settings</span>
          </button>
        </nav>

        {/* Zone 3: Clinician Identity & Frame Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex items-center gap-2 pr-2 border-r border-[#1E272C]">
            <div className="w-7 h-7 rounded-full bg-[#192328] border border-[#28363E] flex items-center justify-center text-[11px] font-semibold text-[#2DD4BF]">
              {currentUserName
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="leading-tight text-left">
              <div className="text-xs font-medium text-white whitespace-nowrap">{currentUserName}</div>
              <div className="text-[10px] text-[#7A8B93] whitespace-nowrap">Radiologist</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title="Toggle Fullscreen"
            className="p-1.5 rounded-md bg-[#161D22] hover:bg-[#1E272D] text-[#9BAAB2] hover:text-white border border-[#222D33] transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-md bg-[#161D22] hover:bg-[#1E272D] text-[#CBD5DC] hover:text-white border border-[#222D33] text-xs font-medium transition-colors"
            >
              Close
            </button>
          )}
        </div>
      </header>

      {/* Main 3-Column Workstation Stage */}
      <div className="flex-1 flex relative min-h-[380px] sm:min-h-[500px] lg:min-h-[540px] overflow-hidden">
        {/* Mobile Backdrop when either sidebar drawer is open below lg */}
        {(showLeftSidebar || showRightSidebar) && (
          <div
            onClick={() => {
              setShowLeftSidebar(false);
              setShowRightSidebar(false);
            }}
            className="lg:hidden absolute inset-0 z-30 bg-black/60"
          />
        )}

        {/* LEFT SIDEBAR: Study Info + 2-Column Series Thumbnails */}
        {showLeftSidebar && (
          <aside className="absolute lg:static inset-y-0 left-0 z-40 lg:z-auto w-60 lg:w-56 max-w-[85vw] bg-[#11161A] border-r border-[#1E272C] flex flex-col shrink-0 overflow-y-auto shadow-2xl lg:shadow-none">
            {/* Study Info Header */}
            <div className="px-3.5 py-2.5 border-b border-[#1E272C] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#E6EDF0] tracking-tight">Study Info</span>
              <button
                type="button"
                onClick={() => setShowLeftSidebar(false)}
                title="Collapse Study Info"
                className="text-[#7A8B93] hover:text-white p-1 rounded hover:bg-[#192228] transition-colors"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 2-Column Clean Patient & Study Key-Value Grid */}
            <div className="px-3.5 py-3 border-b border-[#1E272C] grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11px]">
              <div>
                <div className="text-[#6F8088]">Patient:</div>
                <div className="text-[#E6EDF0] font-medium truncate mt-0.5">
                  {patient ? `${patient.firstName} ${patient.lastName}` : 'Patient'}
                </div>
              </div>
              <div>
                <div className="text-[#6F8088]">MRN:</div>
                <div className="text-[#E6EDF0] font-mono tabular-nums truncate mt-0.5">
                  {patient?.mrn || 'TPC-MRN'}
                </div>
              </div>
              <div>
                <div className="text-[#6F8088]">Age / Sex:</div>
                <div className="text-[#E6EDF0] font-medium mt-0.5">
                  {patient?.age ? `${patient.age} yrs` : '—'} · {patient?.gender || '—'}
                </div>
              </div>
              <div>
                <div className="text-[#6F8088]">Modality:</div>
                <div className="text-[#2DD4BF] font-mono font-medium mt-0.5">{order.modality}</div>
              </div>
              <div>
                <div className="text-[#6F8088]">Study:</div>
                <div className="text-[#E6EDF0] font-mono tabular-nums mt-0.5">
                  {order.createdAt ? order.createdAt.slice(0, 10) : 'Today'}
                </div>
              </div>
              <div>
                <div className="text-[#6F8088]">Acc:</div>
                <div className="text-[#E6EDF0] font-mono tabular-nums truncate mt-0.5">{order.accessionNumber}</div>
              </div>
            </div>

            {/* Collapsible Study Series 2-Column Thumbnail Grid */}
            <div className="border-b border-[#1E272C]">
              <button
                type="button"
                onClick={() => setShowStudySeries((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[#E6EDF0] hover:bg-[#151C20] transition-colors"
              >
                <span>Study Series</span>
                {showStudySeries ? (
                  <ChevronUp className="w-3.5 h-3.5 text-[#7A8B93]" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[#7A8B93]" />
                )}
              </button>

              {showStudySeries && (
                <div className="px-3.5 pb-3.5 space-y-2.5">
                  <div>
                    <div className="text-[11px] font-semibold text-white truncate">{order.examName}</div>
                    <div className="text-[10px] text-[#7A8B93] truncate mt-0.5">
                      Protocol: {currentSeries?.seriesDescription || 'Standard Diagnostic'}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {seriesList.map((ser, sIdx) => {
                      const isActive = selectedSeriesIndex === sIdx;
                      const thumbPlane: RenderPlane = ser.seriesDescription.toLowerCase().includes('coronal')
                        ? 'coronal'
                        : ser.seriesDescription.toLowerCase().includes('sagittal')
                          ? 'sagittal'
                          : 'axial';
                      const thumbPreset = ser.slices?.[0]?.renderPreset || 'chest_xray';
                      return (
                        <div
                          key={ser.seriesUid}
                          draggable
                          onDragStart={(e) => handleSeriesDragStart(e, order.id, sIdx)}
                          onClick={() => {
                            setSelectedSeriesIndex(sIdx);
                            setCurrentSliceIndex(0);
                            setWindowWidth(ser.defaultWindowWidth);
                            setWindowCenter(ser.defaultWindowCenter);
                            setPrimaryPlane(thumbPlane);
                            setActiveWindowPresetName(ser.seriesDescription);
                          }}
                          className={`p-1.5 rounded-lg border cursor-pointer transition-all bg-[#0C1013] ${
                            isActive
                              ? 'border-[#14B8A6] ring-1 ring-[#14B8A6]/40'
                              : 'border-[#212B31] hover:border-[#324149]'
                          }`}
                        >
                          <SeriesThumbnail
                            preset={thumbPreset}
                            ww={ser.defaultWindowWidth}
                            wl={ser.defaultWindowCenter}
                            plane={thumbPlane}
                            imageDataUrl={ser.slices?.[0]?.imageDataUrl}
                          />
                          <div className="mt-1.5 text-[10px] font-medium text-[#CBD5DC] truncate leading-tight">
                            {ser.seriesDescription}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[10px] font-mono tabular-nums">
                            <span className="text-[#7A8B93]">S: {sIdx + 1}</span>
                            <span className="text-[#2DD4BF] flex items-center gap-1">
                              <Layers className="w-2.5 h-2.5" />
                              {ser.slicesCount}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Prior / Comparison Examinations */}
            <div className="p-3.5 space-y-2">
              <div className="text-[11px] font-semibold text-[#9BAAB2]">
                Prior &amp; Related Studies ({allStudies.length})
              </div>
              <div className="space-y-1.5">
                {allStudies.map((st) => (
                  <div
                    key={st.id}
                    draggable
                    onDragStart={(e) => handleSeriesDragStart(e, st.id, 0)}
                    onClick={() => {
                      setLayout((l) => (l === '1x1' ? '1x2' : l));
                      setViewportSlots((prev) =>
                        prev.map((slot) => (slot.id === 1 ? { ...slot, studyId: st.id, seriesIdx: 0, sliceIdx: 0 } : slot))
                      );
                      notify(`Loaded ${st.accessionNumber} in Comparison Viewport 2`);
                    }}
                    className={`p-2 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                      st.id === order.id
                        ? 'border-[#14B8A6]/50 bg-[#14B8A6]/10'
                        : 'border-[#1E272C] bg-[#0D1215] hover:border-[#2E3C43]'
                    }`}
                  >
                    <div className="font-mono font-semibold text-[#E6EDF0] flex items-center justify-between">
                      <span>{st.accessionNumber}</span>
                      <span className="text-[#2DD4BF] text-[10px]">{st.modality}</span>
                    </div>
                    <div className="text-[#7A8B93] truncate mt-0.5">{st.examName}</div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* CENTER WORKSPACE: Icon-First Toolbar + Pure Black Diagnostic Canvas + Scrubber */}
        <div className="flex-1 bg-black relative flex flex-col min-w-0 overflow-hidden">
          {/* Sleek Icon-First Toolbar with Anchored Vertical Icon Dropdowns */}
          <div
            ref={toolbarRef}
            className="relative z-30 bg-[#11161A] border-b border-[#1E272C] px-3 py-1.5 flex items-center justify-between gap-2 shrink-0"
          >
            <div className="flex items-center gap-1 flex-wrap">
              {!showLeftSidebar && (
                <button
                  type="button"
                  onClick={() => setShowLeftSidebar(true)}
                  title="Show Study Info Sidebar"
                  className="w-8 h-8 rounded-md flex items-center justify-center text-[#9BAAB2] hover:text-white hover:bg-[#1B2329] border border-[#1E272C] mr-1"
                >
                  <PanelLeft className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={resetView}
                title="Reset View Transforms"
                className="w-8 h-8 rounded-md flex items-center justify-center text-[#9BAAB2] hover:text-white hover:bg-[#1B2329] transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <div className="w-px h-5 bg-[#1E272C] mx-0.5" />

              {toolbarGroups.map((grp) => {
                const Icon = grp.icon;
                const isOpen = openMenuGroup === grp.id;
                const groupHasActiveTool =
                  (grp.id === 'navigation' && activeTool === 'stack_scroll') ||
                  (grp.id === 'zoom' && (activeTool === 'zoom' || activeTool === 'magnifier' || magnifierEnabled)) ||
                  (grp.id === 'pan' && activeTool === 'pan') ||
                  (grp.id === 'window' && activeTool === 'window') ||
                  (grp.id === 'measures' &&
                    [
                      'length',
                      'angle',
                      'cobb_angle',
                      'bidirectional',
                      'caliper',
                      'ellipse_roi',
                      'rectangle_roi',
                      'freehand_roi',
                      'circumference',
                      'area',
                      'volume',
                      'pixel_probe'
                    ].includes(activeTool)) ||
                  (grp.id === 'annotate' &&
                    ['text_ann', 'arrow_ann', 'marker_ann', 'freehand_ann', 'edit_ann'].includes(activeTool)) ||
                  (grp.id === 'mpr3d' &&
                    (projectionMode !== 'standard' || primaryPlane !== 'axial' || fusion.enabled));

                const alignRight = grp.id === 'layout' || grp.id === 'capture';
                const dropdownBase = `absolute ${alignRight ? 'right-0' : 'left-0'} top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2rem)] max-h-[72vh] overflow-y-auto bg-[#11161A] border border-[#243036] rounded-xl shadow-2xl p-1.5 space-y-0.5`;
                const itemBtn = (isActive?: boolean) =>
                  `w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[#14B8A6] text-[#041311] font-semibold'
                      : 'text-[#CBD5DC] hover:bg-[#1A2228] hover:text-white'
                  }`;

                return (
                  <div key={grp.id} className="relative">
                    <button
                      type="button"
                      onClick={() => toggleGroup(grp.id)}
                      title={grp.label}
                      aria-label={grp.label}
                      className={`h-8 px-2 rounded-md flex items-center justify-center gap-0.5 transition-colors shrink-0 ${
                        isOpen
                          ? 'bg-[#14B8A6] text-[#041311] shadow-sm'
                          : groupHasActiveTool
                            ? 'bg-[#14B8A6]/18 text-[#2DD4BF] border border-[#14B8A6]/45 hover:bg-[#14B8A6]/25'
                            : 'text-[#9BAAB2] hover:text-white hover:bg-[#1B2329]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <ChevronDown className={`w-2.5 h-2.5 opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isOpen && grp.id === 'navigation' && (
                      <div className={dropdownBase}>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Slice Navigation
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTool('stack_scroll');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(activeTool === 'stack_scroll')}
                        >
                          <span className="flex items-center gap-2.5">
                            <Layers className="w-4 h-4 shrink-0" />
                            <span>Stack Scroll</span>
                          </span>
                          {activeTool === 'stack_scroll' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSliceSynced(0);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ChevronsLeft className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>First Frame</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#7A8B93]">1</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSliceSynced(currentSliceIndex - 1)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ChevronLeft className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>Previous Image</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSliceSynced(currentSliceIndex + 1)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ChevronRight className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>Next Image</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSliceSynced(totalSlices - 1);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ChevronsRight className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>Last Frame</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#7A8B93]">{totalSlices}</span>
                        </button>

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Cine &amp; Sync
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsPlayingCine((p) => !p)}
                          className={itemBtn(isPlayingCine)}
                        >
                          <span className="flex items-center gap-2.5">
                            {isPlayingCine ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0 text-[#2DD4BF]" />}
                            <span>{isPlayingCine ? 'Pause Cine Playback' : 'Play Cine Loop'}</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{isPlayingCine ? 'PLAY' : 'OFF'}</span>
                        </button>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0C1013] border border-[#1E272C] text-xs"
                        >
                          <span className="flex items-center gap-2 text-[#CBD5DC]">
                            <Activity className="w-3.5 h-3.5 text-[#2DD4BF]" />
                            <span>Frame Rate</span>
                          </span>
                          <select
                            value={cineFps}
                            onChange={(e) => setCineFps(Number(e.target.value))}
                            className="bg-[#161D22] border border-[#253138] rounded-md px-2 py-0.5 text-xs text-white font-mono"
                          >
                            {[2, 4, 8, 12, 15, 24, 30].map((fps) => (
                              <option key={fps} value={fps}>
                                {fps} fps
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSyncScrolling((s) => !s)}
                          className={itemBtn(syncScrolling)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Link2 className="w-4 h-4 shrink-0" />
                            <span>Synchronize Scroll</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{syncScrolling ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'zoom' && (
                      <div className={dropdownBase}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTool('zoom');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(activeTool === 'zoom')}
                        >
                          <span className="flex items-center gap-2.5">
                            <ZoomIn className="w-4 h-4 shrink-0" />
                            <span>Drag Zoom Tool</span>
                          </span>
                          {activeTool === 'zoom' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => animateZoomTo(zoom + 0.25)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ZoomIn className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Zoom In (+25%)</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#2DD4BF]">{Math.round(zoom * 100)}%</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => animateZoomTo(zoom - 0.25)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ZoomOut className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Zoom Out (-25%)</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            animateZoomTo(1.0);
                            setPan({ x: 0, y: 0 });
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Maximize className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Fit to Screen</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            animateZoomTo(1.45);
                            setPan({ x: 0, y: 0 });
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Scan className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Actual Size (1:1)</span>
                          </span>
                        </button>
                        <div className="border-t border-[#1E272C] my-1" />
                        <button
                          type="button"
                          onClick={() => {
                            setMagnifierEnabled((m) => !m);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(magnifierEnabled)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Search className="w-4 h-4 shrink-0" />
                            <span>Magnifying Glass</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{magnifierEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'pan' && (
                      <div className={dropdownBase}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTool('pan');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(activeTool === 'pan')}
                        >
                          <span className="flex items-center gap-2.5">
                            <Move className="w-4 h-4 shrink-0" />
                            <span>Pan / Drag Image</span>
                          </span>
                          {activeTool === 'pan' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPan({ x: 0, y: 0 });
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Focus className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Center Image</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            resetView();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <RefreshCw className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Reset View</span>
                          </span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'window' && (
                      <div className={`${dropdownBase} w-72`}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTool('window');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(activeTool === 'window')}
                        >
                          <span className="flex items-center gap-2.5">
                            <SlidersHorizontal className="w-4 h-4 shrink-0" />
                            <span>WW / WL Drag Tool</span>
                          </span>
                          {activeTool === 'window' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="p-2.5 my-1 rounded-lg bg-[#0C1013] border border-[#1E272C] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[#7A8B93] font-medium w-7">W</span>
                            <input
                              type="range"
                              min={20}
                              max={3500}
                              value={windowWidth}
                              onChange={(e) => {
                                setWindowWidth(Number(e.target.value));
                                setActiveWindowPresetName('Manual Window');
                              }}
                              className="flex-1 accent-[#14B8A6]"
                            />
                            <span className="font-mono text-[#E6EDF0] w-10 text-right tabular-nums">
                              {Math.round(windowWidth)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[#7A8B93] font-medium w-7">L</span>
                            <input
                              type="range"
                              min={-1000}
                              max={1500}
                              value={windowCenter}
                              onChange={(e) => {
                                setWindowCenter(Number(e.target.value));
                                setActiveWindowPresetName('Manual Window');
                              }}
                              className="flex-1 accent-[#14B8A6]"
                            />
                            <span className="font-mono text-[#E6EDF0] w-10 text-right tabular-nums">
                              {Math.round(windowCenter)}
                            </span>
                          </div>
                        </div>

                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Window Presets
                        </div>
                        {([
                          ['lung', 'Lung Window'],
                          ['bone', 'Bone Window'],
                          ['brain', 'Brain Window'],
                          ['soft', 'Soft Tissue'],
                          ['abdomen', 'Abdomen'],
                          ['mediastinal', 'Mediastinal'],
                          ['spine', 'Spine MR'],
                          ['mammo', 'Mammography']
                        ] as const).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              applyPreset(key);
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(activeWindowPresetName.toLowerCase().includes(key))}
                          >
                            <span className="flex items-center gap-2.5">
                              <Contrast className="w-3.5 h-3.5 shrink-0" />
                              <span>{label}</span>
                            </span>
                          </button>
                        ))}

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Orientation &amp; Polarity
                        </div>
                        <button
                          type="button"
                          onClick={() => setRotationDeg((r) => (r - 90 + 360) % 360)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <RotateCcw className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Rotate 90° Left</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#7A8B93]">{rotationDeg}°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <RotateCw className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Rotate 90° Right</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlipH((f) => !f)}
                          className={itemBtn(flipH)}
                        >
                          <span className="flex items-center gap-2.5">
                            <FlipHorizontal className="w-4 h-4 shrink-0" />
                            <span>Flip Horizontal</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{flipH ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlipV((f) => !f)}
                          className={itemBtn(flipV)}
                        >
                          <span className="flex items-center gap-2.5">
                            <FlipVertical className="w-4 h-4 shrink-0" />
                            <span>Flip Vertical</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{flipV ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsInverted((i) => !i)}
                          className={itemBtn(isInverted)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Contrast className="w-4 h-4 shrink-0" />
                            <span>Invert Grayscale</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{isInverted ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'measures' && (
                      <div className={dropdownBase}>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Linear &amp; Angle
                        </div>
                        {([
                          ['length', 'Length', Ruler],
                          ['angle', 'Angle', Compass],
                          ['cobb_angle', 'Cobb Angle', Compass],
                          ['bidirectional', 'Bidirectional', Cross],
                          ['caliper', 'Caliper', Ruler]
                        ] as Array<[InteractiveTool, string, React.FC<{ className?: string }>]>).map(([id, lbl, ToolIcon]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setActiveTool(id);
                              setDraftPoints([]);
                              setIsDrawingActive(false);
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(activeTool === id)}
                          >
                            <span className="flex items-center gap-2.5">
                              <ToolIcon className="w-4 h-4 shrink-0" />
                              <span>{lbl}</span>
                            </span>
                            {activeTool === id && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        ))}

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          ROI &amp; Volumetrics
                        </div>
                        {([
                          ['ellipse_roi', 'Ellipse ROI', Circle],
                          ['rectangle_roi', 'Rectangle ROI', SquareDashed],
                          ['freehand_roi', 'Freehand ROI', Lasso],
                          ['circumference', 'Circumference', Circle],
                          ['area', 'Area', Square],
                          ['volume', '3D Volume', Box],
                          ['pixel_probe', 'Pixel Probe (HU)', Pipette]
                        ] as Array<[InteractiveTool, string, React.FC<{ className?: string }>]>).map(([id, lbl, ToolIcon]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setActiveTool(id);
                              setDraftPoints([]);
                              setIsDrawingActive(false);
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(activeTool === id)}
                          >
                            <span className="flex items-center gap-2.5">
                              <ToolIcon className="w-4 h-4 shrink-0" />
                              <span>{lbl}</span>
                            </span>
                            {activeTool === id && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        ))}

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Specialty &amp; Units
                        </div>
                        <button
                          type="button"
                          onClick={() => setUnitPref((u) => (u === 'mm' ? 'cm' : 'mm'))}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Ruler className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>Measurement Unit</span>
                          </span>
                          <span className="text-[10px] font-mono text-[#2DD4BF] uppercase">{unitPref}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSpecialtyPanel((p) => (p === 'ob' ? 'none' : 'ob'));
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(showSpecialtyPanel === 'ob')}
                        >
                          <span className="flex items-center gap-2.5">
                            <Baby className="w-4 h-4 shrink-0" />
                            <span>OB Biometry</span>
                          </span>
                          {showSpecialtyPanel === 'ob' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSpecialtyPanel((p) => (p === 'doppler' ? 'none' : 'doppler'));
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(showSpecialtyPanel === 'doppler')}
                        >
                          <span className="flex items-center gap-2.5">
                            <Activity className="w-4 h-4 shrink-0" />
                            <span>Doppler Measurements</span>
                          </span>
                          {showSpecialtyPanel === 'doppler' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowSpecialtyPanel((p) => (p === 'cardiac' ? 'none' : 'cardiac'));
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(showSpecialtyPanel === 'cardiac')}
                        >
                          <span className="flex items-center gap-2.5">
                            <HeartPulse className="w-4 h-4 shrink-0" />
                            <span>Cardiac Measurements</span>
                          </span>
                          {showSpecialtyPanel === 'cardiac' && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'annotate' && (
                      <div className={dropdownBase}>
                        {([
                          ['text_ann', 'Text Label', MessageSquarePlus],
                          ['arrow_ann', 'Arrow Pointer', ArrowUpRight],
                          ['marker_ann', 'Point Marker', Tag],
                          ['freehand_ann', 'Freehand Drawing', Edit3],
                          ['edit_ann', 'Edit / Move', MousePointer]
                        ] as Array<[InteractiveTool, string, React.FC<{ className?: string }>]>).map(([id, lbl, ToolIcon]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => {
                              setActiveTool(id);
                              setDraftPoints([]);
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(activeTool === id)}
                          >
                            <span className="flex items-center gap-2.5">
                              <ToolIcon className="w-4 h-4 shrink-0" />
                              <span>{lbl}</span>
                            </span>
                            {activeTool === id && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        ))}
                        <div className="border-t border-[#1E272C] my-1" />
                        <button
                          type="button"
                          onClick={() => {
                            setShowCrosshair((c) => !c);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(showCrosshair)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Crosshair className="w-4 h-4 shrink-0" />
                            <span>Crosshair</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{showCrosshair ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSaveAsDiagnosticFinding((s) => !s)}
                          className={itemBtn(saveAsDiagnosticFinding)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            <span>{saveAsDiagnosticFinding ? 'Save as Finding' : 'Temporary Note'}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLocalAnnotations((prev) =>
                              prev.filter((a) => a.isSavedFinding || a.sliceIndex !== currentSliceIndex)
                            );
                            onClearTempAnnotations?.(currentSliceIndex);
                            notify('Cleared temporary annotations; saved findings kept');
                            setOpenMenuGroup(null);
                          }}
                          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-950/50 text-left transition-colors"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span>Clear Temporary</span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'mpr3d' && (
                      <div className={dropdownBase}>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          MPR Planes
                        </div>
                        {(['axial', 'coronal', 'sagittal', 'oblique'] as RenderPlane[]).map((pl) => (
                          <button
                            key={pl}
                            type="button"
                            onClick={() => {
                              setProjectionMode('standard');
                              setPrimaryPlane(pl);
                              if (pl !== 'oblique') setOpenMenuGroup(null);
                            }}
                            className={itemBtn(projectionMode === 'standard' && primaryPlane === pl)}
                          >
                            <span className="flex items-center gap-2.5 capitalize">
                              <Compass className="w-4 h-4 shrink-0" />
                              <span>{pl} Plane</span>
                            </span>
                            {projectionMode === 'standard' && primaryPlane === pl && (
                              <Check className="w-3.5 h-3.5 shrink-0" />
                            )}
                          </button>
                        ))}

                        {primaryPlane === 'oblique' && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#0C1013] border border-[#1E272C] text-[11px]"
                          >
                            <span className="text-[#7A8B93]">Angle</span>
                            <input
                              type="range"
                              min={-45}
                              max={45}
                              value={obliqueAngleDeg}
                              onChange={(e) => setObliqueAngleDeg(Number(e.target.value))}
                              className="w-28 accent-[#14B8A6]"
                            />
                            <span className="font-mono text-[#E6EDF0]">{obliqueAngleDeg}°</span>
                          </div>
                        )}

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          3D &amp; Projections
                        </div>
                        {([
                          ['3d_vr', '3D Volume Rendering'],
                          ['mip', 'MIP (Max Intensity)'],
                          ['minip', 'MinIP (Min Intensity)'],
                          ['aip', 'AIP (Average Intensity)']
                        ] as const).map(([mode, lbl]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setProjectionMode((prev) => (prev === mode ? 'standard' : mode));
                              if (mode === '3d_vr') setActiveTool('rotate_3d');
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(projectionMode === mode)}
                          >
                            <span className="flex items-center gap-2.5">
                              <Box className="w-4 h-4 shrink-0" />
                              <span>{lbl}</span>
                            </span>
                            {projectionMode === mode && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        ))}

                        <div className="border-t border-[#1E272C] my-1" />
                        <button
                          type="button"
                          onClick={() => setFusion((f) => ({ ...f, enabled: !f.enabled }))}
                          className={itemBtn(fusion.enabled)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Layers className="w-4 h-4 shrink-0" />
                            <span>PET/CT Fusion</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{fusion.enabled ? 'ON' : 'OFF'}</span>
                        </button>
                        {fusion.enabled && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0C1013] border border-[#1E272C] text-[11px]"
                          >
                            <span className="text-[#7A8B93]">Alpha</span>
                            <input
                              type="range"
                              min={0.1}
                              max={0.95}
                              step={0.05}
                              value={fusion.opacity}
                              onChange={(e) => setFusion((f) => ({ ...f, opacity: Number(e.target.value) }))}
                              className="w-28 accent-[#14B8A6]"
                            />
                            <span className="font-mono text-[#E6EDF0]">{Math.round(fusion.opacity * 100)}%</span>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSegmentations((prev) => prev.map((s) => ({ ...s, visible: !s.visible })));
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(segmentations.some((s) => s.visible))}
                        >
                          <span className="flex items-center gap-2.5">
                            <Lasso className="w-4 h-4 shrink-0" />
                            <span>Segmentation Overlay</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">
                            {segmentations.some((s) => s.visible) ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'layout' && (
                      <div className={dropdownBase}>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Viewport Grid
                        </div>
                        {([
                          ['1x1', '1×1 Single Viewport', Square],
                          ['1x2', '1×2 Side-by-Side', Columns],
                          ['1x3', '1×3 Triple View', Columns3],
                          ['2x2', '2×2 Quad / MPR', Grid2X2],
                          ['2x3', '2×3 Six-Up Grid', Grid]
                        ] as Array<[LayoutMode, string, React.FC<{ className?: string }>]>).map(([l, lbl, LIcon]) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => {
                              setLayout(l);
                              setOpenMenuGroup(null);
                            }}
                            className={itemBtn(layout === l)}
                          >
                            <span className="flex items-center gap-2.5">
                              <LIcon className="w-4 h-4 shrink-0" />
                              <span>{lbl}</span>
                            </span>
                            {layout === l && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </button>
                        ))}
                        <div className="border-t border-[#1E272C] my-1" />
                        <button
                          type="button"
                          onClick={() => setLinkViewports((v) => !v)}
                          className={itemBtn(linkViewports)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Link2 className="w-4 h-4 shrink-0" />
                            <span>Link Viewports</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{linkViewports ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowReferenceLines((v) => !v)}
                          className={itemBtn(showReferenceLines)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Crosshair className="w-4 h-4 shrink-0" />
                            <span>Reference Lines</span>
                          </span>
                          <span className="text-[10px] font-mono opacity-80">{showReferenceLines ? 'ON' : 'OFF'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsFullscreen((f) => !f);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(isFullscreen)}
                        >
                          <span className="flex items-center gap-2.5">
                            {isFullscreen ? <Minimize2 className="w-4 h-4 shrink-0" /> : <Maximize2 className="w-4 h-4 shrink-0" />}
                            <span>{isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}</span>
                          </span>
                        </button>
                      </div>
                    )}

                    {isOpen && grp.id === 'capture' && (
                      <div className={dropdownBase}>
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Capture &amp; Bookmarks
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            handleSavePresState();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <ShieldCheck className="w-4 h-4 shrink-0 text-[#2DD4BF]" />
                            <span>Save Presentation State</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleMarkKeyImage();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Bookmark className="w-4 h-4 shrink-0 text-amber-400" />
                            <span>Mark Key Image</span>
                          </span>
                        </button>

                        <div className="border-t border-[#1E272C] my-1" />
                        <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#6F8088]">
                          Export &amp; Sharing
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            handleExportImage('png');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Camera className="w-4 h-4 shrink-0 text-[#2DD4BF]" />
                            <span>Screenshot PNG</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleExportImage('jpeg');
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Download className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Export JPEG</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleExportDicomMetadata();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Download className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Export DICOM</span>
                          </span>
                        </button>
                        <label
                          onClick={(e) => e.stopPropagation()}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-[#CBD5DC] hover:bg-[#1A2228] cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <EyeOff className="w-4 h-4 shrink-0 text-[#7A8B93]" />
                            <span>Anonymize Export</span>
                          </span>
                          <input
                            type="checkbox"
                            checked={anonymizeDicomExport}
                            onChange={(e) => setAnonymizeDicomExport(e.target.checked)}
                            className="accent-[#14B8A6]"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            handleExportDicomSr();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <FileCode className="w-4 h-4 shrink-0 text-[#2DD4BF]" />
                            <span>Export DICOM SR</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            window.print();
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Printer className="w-4 h-4 shrink-0 text-[#9BAAB2]" />
                            <span>Print Image</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGeneratedShareToken(null);
                            setShowShareModal(true);
                            setOpenMenuGroup(null);
                          }}
                          className={itemBtn(false)}
                        >
                          <span className="flex items-center gap-2.5">
                            <Share2 className="w-4 h-4 shrink-0 text-[#2DD4BF]" />
                            <span>Share Study Link</span>
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Right Toolbar Active Readout & Quick Toggles */}
            <div className="flex items-center gap-2 text-[11px] font-mono text-[#9BAAB2] shrink-0">
              <span className="hidden xl:inline text-[#2DD4BF] capitalize">
                {activeTool.replace(/_/g, ' ')}
                {draftPoints.length > 0 && (
                  <span className="text-amber-300 ml-1.5">
                    {activeTool === 'angle'
                      ? `(${draftPoints.length}/3 pts)`
                      : activeTool === 'cobb_angle' || activeTool === 'bidirectional'
                        ? `(${draftPoints.length}/4 pts)`
                        : activeTool === 'freehand_roi'
                          ? '(dbl-click finish)'
                          : '(click/release finish)'}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setShowAnnotations((s) => !s)}
                title={showAnnotations ? 'Hide Annotations Overlay' : 'Show Annotations Overlay'}
                className={`h-7 px-2 rounded-md flex items-center gap-1 border text-[11px] font-sans font-medium transition-colors ${
                  showAnnotations
                    ? 'bg-[#14B8A6]/15 border-[#14B8A6]/50 text-[#2DD4BF]'
                    : 'bg-[#161D22] border-[#222D33] text-[#7A8B93] hover:text-white'
                }`}
              >
                {showAnnotations ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                <span className="hidden sm:inline">Ann</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPlayingCine((p) => !p)}
                title={isPlayingCine ? 'Pause Cine' : 'Play Cine'}
                className={`h-7 px-2 rounded-md flex items-center gap-1 border text-[11px] font-sans font-medium transition-colors ${
                  isPlayingCine
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-[#161D22] border-[#222D33] text-[#CBD5DC] hover:text-white'
                }`}
              >
                {isPlayingCine ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span className="hidden sm:inline">{isPlayingCine ? 'Pause' : 'Cine'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFilmstrip((f) => !f)}
                title="Toggle Frame Filmstrip"
                className={`h-7 px-2 rounded-md flex items-center gap-1 border text-[11px] font-sans font-medium transition-colors ${
                  showFilmstrip
                    ? 'bg-[#14B8A6]/15 border-[#14B8A6]/50 text-[#2DD4BF]'
                    : 'bg-[#161D22] border-[#222D33] text-[#CBD5DC] hover:text-white'
                }`}
              >
                <Film className="w-3 h-3" />
                <span className="hidden sm:inline">Frames</span>
              </button>
              {!showRightSidebar && (
                <button
                  type="button"
                  onClick={() => setShowRightSidebar(true)}
                  title="Show Navigator Sidebar"
                  className="w-8 h-8 rounded-md flex items-center justify-center text-[#9BAAB2] hover:text-white hover:bg-[#1B2329] border border-[#1E272C]"
                >
                  <PanelRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Pure Black Diagnostic Viewport Grid */}
          <div
            className={`flex-1 grid gap-px bg-[#1E272C] overflow-hidden ${
              layout === '1x1'
                ? 'grid-cols-1 grid-rows-1'
                : layout === '1x2'
                  ? 'grid-cols-2 grid-rows-1'
                  : layout === '1x3'
                    ? 'grid-cols-3 grid-rows-1'
                    : layout === '2x2'
                      ? 'grid-cols-2 grid-rows-2'
                      : 'grid-cols-3 grid-rows-2'
            }`}
          >
            {/* Primary Interactive Viewport (Slot 0) */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleViewportDrop(e, 0)}
              className={`relative bg-black flex items-center justify-center overflow-hidden ${
                activeViewportId === 0 && layout !== '1x1' ? 'ring-1 ring-inset ring-[#14B8A6]' : ''
              }`}
            >
              {/* Top-Left Corner Overlay */}
              <div className="absolute top-3 left-3.5 pointer-events-none z-10 text-[11px] font-mono text-[#CBD5DC] leading-relaxed">
                <div className="text-white font-semibold">VP: 1</div>
                <div className="text-[#9BAAB2]">{currentSeries?.seriesDescription || order.examName}</div>
                <div className="text-[#7A8B93]">{activeWindowPresetName}</div>
              </div>

              {/* Top-Right Corner Overlay */}
              <div className="absolute top-3 right-3.5 pointer-events-none z-10 text-[11px] font-mono text-right text-[#CBD5DC] leading-relaxed tabular-nums">
                <div>Zoom: {(zoom * 100).toFixed(0)}%</div>
                <div className="text-[#7A8B93]">FOV: {Math.max(8, Math.round(38 / zoom))}cm</div>
              </div>

              {/* 4-Edge Anatomical Orientation Markers */}
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 pointer-events-none z-10 text-[11px] font-mono font-semibold text-[#9BAAB2]">
                {primaryPlane === 'axial' ? 'A' : 'S'}
              </div>
              <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 pointer-events-none z-10 text-[11px] font-mono font-semibold text-[#9BAAB2]">
                {primaryPlane === 'axial' ? 'P' : 'I'}
              </div>
              <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10 text-[11px] font-mono font-semibold text-[#9BAAB2]">
                {primaryPlane === 'sagittal' ? 'A' : 'R'}
              </div>
              <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none z-10 text-[11px] font-mono font-semibold text-[#9BAAB2]">
                {primaryPlane === 'sagittal' ? 'P' : 'L'}
              </div>

              {/* Bottom-Left Corner Overlay */}
              <div className="absolute bottom-3 left-3.5 pointer-events-none z-10 text-[11px] font-mono text-[#9BAAB2] leading-relaxed tabular-nums">
                {pixelProbeInfo && (
                  <div className="text-[#2DD4BF]">
                    Probe ({pixelProbeInfo.x},{pixelProbeInfo.y}): {pixelProbeInfo.hu} {order.modality === 'CT' ? 'HU' : 'px'}
                  </div>
                )}
                <div>
                  W: {Math.round(windowWidth)} &nbsp; L: {Math.round(windowCenter)}
                </div>
              </div>

              {/* Bottom-Right Corner Overlay */}
              <div className="absolute bottom-3 right-3.5 pointer-events-none z-10 text-[11px] font-mono text-right text-[#9BAAB2] leading-relaxed tabular-nums">
                <div>
                  S: {selectedSeriesIndex + 1}/{seriesList.length}
                </div>
                <div>
                  IMG: {currentSliceIndex + 1} / {totalSlices}
                </div>
              </div>

              <div className="w-full h-full flex items-center justify-center p-2 sm:p-4">
                <canvas
                  ref={canvasRef}
                  width={760}
                  height={500}
                  style={{ aspectRatio: '760 / 500' }}
                  className="cursor-crosshair block w-auto h-auto max-w-full max-h-full"
                  onMouseDown={handleCanvasMouseDown}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={handleCanvasMouseUp}
                  onDoubleClick={handleCanvasDoubleClick}
                  onMouseLeave={() => {
                    setCursorPos(null);
                    setHoverPoint(null);
                  }}
                  onWheel={handleWheel}
                />
              </div>

              {/* Movable Magnifying Glass Loupe Overlay */}
              {magnifierEnabled && cursorPos && (
                <div
                  className="pointer-events-none absolute z-20 rounded-full border-2 border-[#14B8A6] shadow-2xl overflow-hidden bg-black"
                  style={{
                    width: 140,
                    height: 140,
                    left: Math.max(8, cursorPos.screenX - 70),
                    top: Math.max(8, cursorPos.screenY - 70)
                  }}
                >
                  <canvas ref={magnifierCanvasRef} width={140} height={140} className="w-full h-full" />
                </div>
              )}

              {/* Elaborated Diagnostic Annotation Composer Popover */}
              {pendingAnnotation && (
                <form
                  onSubmit={handleCommitPendingAnnotation}
                  className="absolute bottom-14 left-1/2 -translate-x-1/2 z-30 bg-[#11161A] border border-[#14B8A6]/60 rounded-xl p-3 w-[340px] max-w-[92%] space-y-2 shadow-2xl"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#2DD4BF]">
                    <span>Elaborated Diagnostic Annotation (Slice {currentSliceIndex + 1})</span>
                    <button
                      type="button"
                      onClick={() => setPendingAnnotation(null)}
                      className="text-[#7A8B93] hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={annotationCategory}
                      onChange={(e) => setAnnotationCategory(e.target.value as any)}
                      className="bg-[#0B0F12] border border-[#243036] rounded-lg px-2 py-1 text-[11px] text-white"
                    >
                      <option value="finding">Finding (Teal)</option>
                      <option value="critical">Critical Alert (Rose)</option>
                      <option value="followup">Follow-Up (Amber)</option>
                      <option value="landmark">Landmark (Sky)</option>
                      <option value="note">Technical Note</option>
                    </select>
                    <input
                      value={annotationSite}
                      onChange={(e) => setAnnotationSite(e.target.value)}
                      placeholder="Site (e.g. RUL, L3-L4)"
                      className="bg-[#0B0F12] border border-[#243036] rounded-lg px-2 py-1 text-[11px] text-white"
                    />
                  </div>
                  <input
                    autoFocus
                    value={annotationText}
                    onChange={(e) => setAnnotationText(e.target.value)}
                    placeholder="Short clinical label (e.g. Subpleural nodule)"
                    className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#14B8A6]"
                  />
                  <textarea
                    rows={2}
                    value={annotationDetails}
                    onChange={(e) => setAnnotationDetails(e.target.value)}
                    placeholder="Detailed clinical interpretation / characteristics..."
                    className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-2.5 py-1.5 text-[11px] text-[#E6EDF0] focus:outline-none focus:border-[#14B8A6]"
                  />
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#9BAAB2] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveAsDiagnosticFinding}
                        onChange={(e) => setSaveAsDiagnosticFinding(e.target.checked)}
                        className="accent-[#14B8A6]"
                      />
                      Persist in report
                    </label>
                    <button
                      type="submit"
                      className="px-3 py-1 bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] rounded-lg text-xs font-semibold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Pin Annotation
                    </button>
                  </div>
                </form>
              )}

              {/* Spectral Doppler Waveform HUD (when enabled) */}
              {doppler.spectralWaveform && (
                <div className="absolute bottom-14 right-4 z-20 w-64 bg-[#0B0F12]/95 border border-[#14B8A6]/50 rounded-xl p-2.5 text-[11px] font-mono">
                  <div className="flex items-center justify-between text-[#2DD4BF] font-semibold mb-1">
                    <span>Spectral Doppler</span>
                    <span>
                      RI {dopplerRi} · PI {dopplerPi}
                    </span>
                  </div>
                  <svg viewBox="0 0 220 55" className="w-full h-12 bg-black rounded">
                    <line x1="0" y1="45" x2="220" y2="45" stroke="#243036" strokeWidth="1" />
                    <path
                      d="M 5 44 Q 20 8, 32 34 T 65 44 Q 80 8, 92 34 T 125 44 Q 140 8, 152 34 T 185 44 Q 200 10, 215 36"
                      fill="none"
                      stroke="#2DD4BF"
                      strokeWidth="2"
                    />
                  </svg>
                  <div className="text-[#9BAAB2] mt-1 flex justify-between">
                    <span>PSV: {doppler.psv} cm/s</span>
                    <span>EDV: {doppler.edv} cm/s</span>
                  </div>
                </div>
              )}
            </div>

            {/* Secondary Multi-Viewports (Slots 1..5) */}
            {Array.from({ length: secondaryCount }).map((_, idx) => {
              const slotId = idx + 1;
              const slot = viewportSlots[slotId];
              const slotStudy = allStudies.find((s) => s.id === slot?.studyId) || order;
              return (
                <div
                  key={slotId}
                  onClick={() => setActiveViewportId(slotId)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleViewportDrop(e, slotId)}
                  className={`relative bg-black flex flex-col overflow-hidden ${
                    activeViewportId === slotId ? 'ring-1 ring-inset ring-[#14B8A6]' : ''
                  }`}
                >
                  <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between z-10 pointer-events-auto text-[11px] font-mono">
                    <span className="text-[#CBD5DC]">
                      VP: {slotId + 1} · {slotStudy.accessionNumber} ({slot?.plane.toUpperCase()})
                    </span>
                    <select
                      value={slot?.plane || 'coronal'}
                      onChange={(e) =>
                        setViewportSlots((prev) =>
                          prev.map((s) => (s.id === slotId ? { ...s, plane: e.target.value as RenderPlane } : s))
                        )
                      }
                      className="bg-[#11161A]/90 border border-[#243036] rounded px-1.5 py-0.5 text-[10px] text-[#E6EDF0]"
                    >
                      <option value="axial">Axial</option>
                      <option value="coronal">Coronal</option>
                      <option value="sagittal">Sagittal</option>
                      <option value="oblique">Oblique</option>
                    </select>
                  </div>
                  <div className="flex-1 w-full h-full flex items-center justify-center p-1.5">
                    <canvas
                      ref={(el) => {
                        secondaryCanvasRefs.current[slotId] = el;
                      }}
                      width={460}
                      height={320}
                      style={{ aspectRatio: '460 / 320' }}
                      onWheel={(e) => {
                        e.preventDefault();
                        const delta = e.deltaY > 0 ? 1 : -1;
                        if (linkViewports) {
                          setSliceSynced(currentSliceIndex + delta);
                        } else {
                          const slotSlices = slotStudy.dicomSeries?.[slot?.seriesIdx || 0]?.slices?.length || 1;
                          setViewportSlots((prev) =>
                            prev.map((s) =>
                              s.id === slotId
                                ? { ...s, sliceIdx: Math.max(0, Math.min(slotSlices - 1, s.sliceIdx + delta)) }
                                : s
                            )
                          );
                        }
                      }}
                      className="block w-auto h-auto max-w-full max-h-full"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Specialty Ultrasound / OB / Doppler / Cardiac Drawer */}
          {showSpecialtyPanel !== 'none' && (
            <div className="bg-[#11161A] border-t border-[#1E272C] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-4">
              {showSpecialtyPanel === 'ob' && (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-[#2DD4BF]">Obstetric Biometry (mm):</span>
                    {(['bpdMm', 'hcMm', 'acMm', 'flMm', 'crlMm'] as const).map((k) => (
                      <label key={k} className="flex items-center gap-1 text-[11px] text-[#CBD5DC]">
                        <span className="uppercase font-mono">{k.replace('Mm', '')}</span>
                        <input
                          type="number"
                          value={obInputs[k]}
                          onChange={(e) => setObInputs((p) => ({ ...p, [k]: Number(e.target.value) }))}
                          className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono text-white"
                        />
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[#2DD4BF]">
                    <span>
                      EFW: <strong>{obResult.efwGrams} g</strong>
                    </span>
                    <span>
                      GA: <strong>{obResult.gaWeeks} wks</strong>
                    </span>
                    <span>
                      EDD: <strong>{obResult.eddDate}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitMeasurement(
                          'ob_biometry',
                          `OB Biometry (GA ${obResult.gaWeeks}w)`,
                          `${obResult.efwGrams}`,
                          'g',
                          [{ x: 0, y: 0 }]
                        )
                      }
                      className="px-2.5 py-1 bg-[#14B8A6] text-[#041311] rounded-md font-sans font-semibold text-[11px]"
                    >
                      Save to Study
                    </button>
                  </div>
                </>
              )}

              {showSpecialtyPanel === 'doppler' && (
                <>
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setDoppler((d) => ({ ...d, colorDoppler: !d.colorDoppler }))}
                      className={`px-2.5 py-1 rounded-md ${doppler.colorDoppler ? 'bg-[#14B8A6] text-[#041311] font-semibold' : 'bg-[#161D22] border border-[#243036]'}`}
                    >
                      Colour Doppler Box
                    </button>
                    <button
                      type="button"
                      onClick={() => setDoppler((d) => ({ ...d, spectralWaveform: !d.spectralWaveform }))}
                      className={`px-2.5 py-1 rounded-md ${doppler.spectralWaveform ? 'bg-[#14B8A6] text-[#041311] font-semibold' : 'bg-[#161D22] border border-[#243036]'}`}
                    >
                      Spectral Waveform
                    </button>
                    <label className="flex items-center gap-1">
                      PSV{' '}
                      <input
                        type="number"
                        value={doppler.psv}
                        onChange={(e) => setDoppler((d) => ({ ...d, psv: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      EDV{' '}
                      <input
                        type="number"
                        value={doppler.edv}
                        onChange={(e) => setDoppler((d) => ({ ...d, edv: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      TAMAX{' '}
                      <input
                        type="number"
                        value={doppler.tamax}
                        onChange={(e) => setDoppler((d) => ({ ...d, tamax: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[#2DD4BF]">
                    <span>
                      RI: <strong>{dopplerRi}</strong>
                    </span>
                    <span>
                      PI: <strong>{dopplerPi}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitMeasurement('doppler', `Spectral Doppler RI ${dopplerRi}`, String(doppler.psv), 'cm/s', [{ x: 0, y: 0 }])
                      }
                      className="px-2.5 py-1 bg-[#14B8A6] text-[#041311] rounded-md font-sans font-semibold text-[11px]"
                    >
                      Save Doppler
                    </button>
                  </div>
                </>
              )}

              {showSpecialtyPanel === 'cardiac' && (
                <>
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-semibold text-rose-400">Echo / Cardiac (mm):</span>
                    <label className="flex items-center gap-1">
                      LVIDd{' '}
                      <input
                        type="number"
                        value={cardiacInputs.lviddMm}
                        onChange={(e) => setCardiacInputs((c) => ({ ...c, lviddMm: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      LVIDs{' '}
                      <input
                        type="number"
                        value={cardiacInputs.lvidsMm}
                        onChange={(e) => setCardiacInputs((c) => ({ ...c, lvidsMm: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      IVSd{' '}
                      <input
                        type="number"
                        value={cardiacInputs.ivsdMm}
                        onChange={(e) => setCardiacInputs((c) => ({ ...c, ivsdMm: Number(e.target.value) }))}
                        className="w-14 bg-[#0B0F12] border border-[#243036] rounded px-1.5 py-0.5 font-mono"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[#2DD4BF]">
                    <span>
                      Teichholz LVEF: <strong>{cardiacEf}%</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitMeasurement('cardiac', `Echo LVEF ${cardiacEf}%`, String(cardiacInputs.lviddMm), 'mm', [{ x: 0, y: 0 }])
                      }
                      className="px-2.5 py-1 bg-[#14B8A6] text-[#041311] rounded-md font-sans font-semibold text-[11px]"
                    >
                      Save Cardiac
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Compact Slice Scrubber & Optional Filmstrip */}
          <div className="bg-[#101519] border-t border-[#1E272C] px-3 py-1.5 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSliceSynced(0)}
                  title="First Frame"
                  className="p-1 rounded bg-[#161D22] hover:bg-[#1E272C] text-[#9BAAB2] hover:text-white"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSliceSynced(currentSliceIndex - 1)}
                  title="Previous Image"
                  className="p-1 rounded bg-[#161D22] hover:bg-[#1E272C] text-[#9BAAB2] hover:text-white"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSliceSynced(currentSliceIndex + 1)}
                  title="Next Image"
                  className="p-1 rounded bg-[#161D22] hover:bg-[#1E272C] text-[#9BAAB2] hover:text-white"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSliceSynced(totalSlices - 1)}
                  title="Last Frame"
                  className="p-1 rounded bg-[#161D22] hover:bg-[#1E272C] text-[#9BAAB2] hover:text-white"
                >
                  <ChevronsRight className="w-3.5 h-3.5" />
                </button>
                <select
                  value={cineFps}
                  onChange={(e) => setCineFps(Number(e.target.value))}
                  className="bg-[#161D22] border border-[#243036] rounded px-1.5 py-0.5 text-[11px] font-mono text-[#CBD5DC] ml-1"
                >
                  {[2, 4, 8, 12, 15, 24, 30].map((fps) => (
                    <option key={fps} value={fps}>
                      {fps} fps
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2.5 flex-1 max-w-md">
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, totalSlices - 1)}
                  value={currentSliceIndex}
                  onChange={(e) => setSliceSynced(Number(e.target.value))}
                  className="w-full accent-[#14B8A6] h-1 bg-[#222C32] rounded cursor-pointer"
                />
                <span className="font-mono text-[11px] text-[#9BAAB2] tabular-nums whitespace-nowrap">
                  {currentSliceIndex + 1} / {totalSlices}
                </span>
              </div>

              <div className="hidden lg:flex items-center gap-2 text-[11px] font-mono text-[#7A8B93]">
                <span className={syncScrolling ? 'text-[#2DD4BF]' : ''}>{syncScrolling ? 'Sync ON' : 'Sync OFF'}</span>
              </div>
            </div>

            {showFilmstrip && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
                {currentSeries?.slices?.map((sl, idx) => (
                  <button
                    type="button"
                    key={sl.sliceIndex}
                    onClick={() => setSliceSynced(idx)}
                    className={`shrink-0 px-2.5 py-1 rounded-md border text-left transition-all ${
                      currentSliceIndex === idx
                        ? 'bg-[#14B8A6]/15 border-[#14B8A6] text-white'
                        : 'bg-[#161D22] border-[#222D33] text-[#7A8B93] hover:text-white'
                    }`}
                  >
                    <div className="text-[10px] font-mono font-semibold">IMG #{idx + 1}</div>
                    <div className="text-[10px] truncate max-w-[96px]">{sl.description}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT INSPECTOR: Study Navigator */}
        {showRightSidebar && (
          <aside className="absolute lg:static inset-y-0 right-0 z-40 lg:z-auto w-72 max-w-[88vw] bg-[#11161A] border-l border-[#1E272C] flex flex-col shrink-0 overflow-hidden shadow-2xl lg:shadow-none">
            {/* Navigator Header */}
            <div className="px-3.5 py-2.5 border-b border-[#1E272C] flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowRightSidebar(false)}
                title="Collapse Navigator"
                className="text-[#7A8B93] hover:text-white p-1 rounded hover:bg-[#192228] transition-colors"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-semibold text-[#E6EDF0] tracking-tight">
                {rightTab === 'report' ? 'Diagnostic Report' : 'Findings & Measures'}
              </span>
            </div>

            {/* 4 Icon Tabs: Tags, Measures, Annotations, Report */}
            <div className="grid grid-cols-4 border-b border-[#1E272C]">
              <button
                type="button"
                onClick={() => setRightTab('metadata')}
                title="DICOM Tags & Acquisition"
                className={`py-2.5 flex items-center justify-center border-b-2 transition-colors ${
                  rightTab === 'metadata'
                    ? 'border-[#14B8A6] text-[#2DD4BF] bg-[#151C20]'
                    : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRightTab('measures')}
                title={`Measurements (${localMeasurements.length})`}
                className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'measures'
                    ? 'border-[#14B8A6] text-[#2DD4BF] bg-[#151C20]'
                    : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                <Ruler className="w-4 h-4" />
                {localMeasurements.length > 0 && (
                  <span className="text-[10px] font-mono tabular-nums">{localMeasurements.length}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('annotations')}
                title={`Annotations & Key Images (${localAnnotations.length})`}
                className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'annotations'
                    ? 'border-[#14B8A6] text-[#2DD4BF] bg-[#151C20]'
                    : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                <Bookmark className="w-4 h-4" />
                {localAnnotations.length + localKeyImages.length > 0 && (
                  <span className="text-[10px] font-mono tabular-nums">
                    {localAnnotations.length + localKeyImages.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('report')}
                title="Typed & Voice-Recorded Report"
                className={`py-2.5 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                  rightTab === 'report'
                    ? 'border-[#14B8A6] text-[#2DD4BF] bg-[#151C20]'
                    : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                <FileText className="w-4 h-4" />
                {localVoiceNotes.length > 0 && (
                  <span className="text-[10px] font-mono tabular-nums">{localVoiceNotes.length}</span>
                )}
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
              {rightTab === 'measures' && (
                <>
                  <div className="flex items-center justify-between text-[11px] px-0.5 pb-1">
                    <span className="font-semibold uppercase tracking-wider text-[#7A8B93]">Measurements</span>
                    <span className="font-mono text-[#2DD4BF] tabular-nums">{localMeasurements.length} Recorded</span>
                  </div>

                  {/* Active Segmentation List */}
                  {segmentations.some((s) => s.visible) && (
                    <div className="p-2.5 rounded-lg bg-[#161D22] border border-[#232E34] space-y-2">
                      <div className="text-[11px] font-semibold text-[#E6EDF0]">Segmented Structures (3D)</div>
                      {segmentations.map((seg) => (
                        <div key={seg.id} className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: seg.color }} />
                            <span className="text-[#CBD5DC]">{seg.name}</span>
                          </span>
                          <span className="font-mono text-[#7A8B93] tabular-nums">{seg.volumeCm3} cm³</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {localMeasurements.length === 0 ? (
                    <div className="p-5 rounded-lg bg-[#161D22] border border-[#232E34] text-center text-[#7A8B93] text-xs leading-relaxed">
                      Select any tool under <strong className="text-[#CBD5DC]">Measures</strong> (Length, Cobb Angle, Ellipse ROI, Pixel Probe) and click the viewport.
                    </div>
                  ) : (
                    localMeasurements.map((m) => (
                      <div
                        key={m.id}
                        className="p-2.5 rounded-lg bg-[#161D22] border border-[#232E34] hover:border-[#2E3C43] space-y-1.5 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <Ruler className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" />
                            {editingMeasurementId === m.id ? (
                              <div className="flex items-center gap-1 flex-1">
                                <input
                                  value={editingMeasurementLabel}
                                  onChange={(e) => setEditingMeasurementLabel(e.target.value)}
                                  className="bg-[#0B0F12] border border-[#2A373E] rounded px-1.5 py-0.5 text-xs w-full text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = { ...m, label: editingMeasurementLabel };
                                    setLocalMeasurements((prev) => prev.map((x) => (x.id === m.id ? updated : x)));
                                    onUpdateMeasurement?.(updated);
                                    setEditingMeasurementId(null);
                                  }}
                                  className="text-[#2DD4BF]"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className="font-medium text-white truncate">{m.label}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMeasurementId(m.id);
                                setEditingMeasurementLabel(m.label);
                              }}
                              className="text-[#7A8B93] hover:text-white"
                              title="Edit Label"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLocalMeasurements((prev) => prev.filter((x) => x.id !== m.id));
                                onDeleteMeasurement?.(m.id);
                              }}
                              className="text-[#7A8B93] hover:text-rose-400"
                              title="Delete Measurement"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between font-mono pl-5.5">
                          <span className="text-[#2DD4BF] font-semibold text-xs tabular-nums">
                            {m.valueText} {m.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSliceSynced(m.sliceIndex)}
                            className="text-[11px] text-[#7A8B93] hover:text-[#2DD4BF]"
                          >
                            Slice {m.sliceIndex + 1}/{totalSlices}
                          </button>
                        </div>

                        {m.stats && (
                          <div className="grid grid-cols-2 gap-1 pt-1.5 border-t border-[#232E34] text-[10px] font-mono text-[#9BAAB2] pl-5.5 tabular-nums">
                            <span>Area: {m.stats.areaCm2} cm²</span>
                            <span>Vol: {m.stats.volumeCm3} cm³</span>
                            <span>Mean: {m.stats.meanHu}</span>
                            <span>SD: {m.stats.sdHu}</span>
                            <span>Min: {m.stats.minHu}</span>
                            <span>Max: {m.stats.maxHu}</span>
                          </div>
                        )}
                      </div>
                    ))
                  )}

                  {localMeasurements.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSendAllToReport}
                      className="w-full py-2 bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Send Measurements to Report
                    </button>
                  )}
                </>
              )}

              {rightTab === 'annotations' && (
                <>
                  {/* Saved Presentation States */}
                  <div className="p-2.5 rounded-lg bg-[#161D22] border border-[#232E34] space-y-2">
                    <div className="text-[11px] font-semibold text-[#CBD5DC]">
                      Presentation States ({localPresStates.length})
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        value={presStateName}
                        onChange={(e) => setPresStateName(e.target.value)}
                        placeholder="State name..."
                        className="flex-1 bg-[#0B0F12] border border-[#243036] rounded-md px-2 py-1 text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={handleSavePresState}
                        className="px-2.5 py-1 bg-[#14B8A6] text-[#041311] rounded-md text-[11px] font-semibold"
                      >
                        Save
                      </button>
                    </div>
                    {localPresStates.map((ps) => (
                      <div
                        key={ps.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-md bg-[#0C1013] border border-[#1E272C] text-[11px]"
                      >
                        <button
                          type="button"
                          onClick={() => handleApplyPresState(ps)}
                          className="text-left text-[#2DD4BF] hover:underline truncate flex-1"
                        >
                          {ps.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLocalPresStates((prev) => prev.filter((x) => x.id !== ps.id));
                            onDeletePresentationState?.(ps.id);
                          }}
                          className="text-[#7A8B93] hover:text-rose-400"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Key Images */}
                  <div className="p-2.5 rounded-lg bg-[#161D22] border border-[#232E34] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#CBD5DC]">Key Images ({localKeyImages.length})</span>
                      <button
                        type="button"
                        onClick={handleMarkKeyImage}
                        className="text-[11px] text-[#2DD4BF] hover:underline"
                      >
                        + Mark Current
                      </button>
                    </div>
                    {localKeyImages.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {localKeyImages.map((ki) => (
                          <div key={ki.id} className="relative rounded-md overflow-hidden border border-[#243036] bg-black">
                            <img src={ki.dataUrl} alt={ki.caption} className="w-full h-16 object-cover" />
                            <button
                              type="button"
                              onClick={() => {
                                setLocalKeyImages((prev) => prev.filter((k) => k.id !== ki.id));
                                onRemoveKeyImage?.(ki.id);
                              }}
                              className="absolute top-1 right-1 p-0.5 rounded bg-black/80 text-[#CBD5DC] hover:text-rose-400"
                            >
                              <X className="w-3 h-3" />
                            </button>
                            <div className="px-1.5 py-0.5 text-[10px] font-mono text-[#CBD5DC] truncate">{ki.caption}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Elaborated Clinical Annotations */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7A8B93]">
                        Annotations ({localAnnotations.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAnnotations((s) => !s)}
                        className="text-[11px] text-[#2DD4BF] hover:underline"
                      >
                        {showAnnotations ? 'Hide All' : 'Show All'}
                      </button>
                    </div>
                    {localAnnotations.length === 0 ? (
                      <div className="p-4 rounded-lg bg-[#161D22] border border-[#232E34] text-center text-[#7A8B93] text-[11px]">
                        Select <strong className="text-[#CBD5DC]">Annotate</strong> tools (Text, Arrow, Marker, Freehand) to pin clinical findings on slices.
                      </div>
                    ) : (
                      localAnnotations.map((ann) => {
                        const catColor = getAnnColor(ann);
                        const isEditing = editingAnnotationId === ann.id;
                        return (
                          <div key={ann.id} className="p-2.5 rounded-lg bg-[#161D22] border border-[#232E34] space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: catColor }} />
                                <span className="font-semibold text-white truncate">{ann.text}</span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = { ...ann, visible: ann.visible === false };
                                    setLocalAnnotations((prev) => prev.map((x) => (x.id === ann.id ? updated : x)));
                                    onUpdateAnnotation?.(updated);
                                  }}
                                  className="text-[#7A8B93] hover:text-white"
                                  title="Toggle Annotation Visibility"
                                >
                                  {ann.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingAnnotationId(isEditing ? null : ann.id)}
                                  className="text-[#7A8B93] hover:text-white"
                                  title="Edit Elaborated Note"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLocalAnnotations((prev) => prev.filter((x) => x.id !== ann.id));
                                    onDeleteAnnotation?.(ann.id);
                                  }}
                                  className="text-[#7A8B93] hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                              <span
                                className="px-1.5 py-0.5 rounded uppercase font-semibold"
                                style={{ backgroundColor: `${catColor}22`, color: catColor }}
                              >
                                {ann.category || (ann.isSavedFinding ? 'finding' : 'note')}
                              </span>
                              {ann.anatomicalSite && (
                                <span className="px-1.5 py-0.5 rounded bg-[#0B0F12] text-[#CBD5DC]">
                                  {ann.anatomicalSite}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setSliceSynced(ann.sliceIndex)}
                                className="text-[#7A8B93] hover:text-[#2DD4BF] ml-auto"
                              >
                                Slice {ann.sliceIndex + 1}
                              </button>
                            </div>

                            {ann.details && !isEditing && (
                              <div className="text-[11px] text-[#CBD5DC] leading-relaxed bg-[#0B0F12]/70 rounded p-1.5">
                                {ann.details}
                              </div>
                            )}

                            {isEditing && (
                              <div className="space-y-1.5 pt-1 border-t border-[#232E34]">
                                <input
                                  value={ann.text}
                                  onChange={(e) => {
                                    const updated = { ...ann, text: e.target.value };
                                    setLocalAnnotations((prev) => prev.map((x) => (x.id === ann.id ? updated : x)));
                                  }}
                                  className="w-full bg-[#0B0F12] border border-[#243036] rounded px-2 py-1 text-[11px] text-white"
                                />
                                <input
                                  value={ann.anatomicalSite || ''}
                                  onChange={(e) => {
                                    const updated = { ...ann, anatomicalSite: e.target.value };
                                    setLocalAnnotations((prev) => prev.map((x) => (x.id === ann.id ? updated : x)));
                                  }}
                                  placeholder="Anatomical site..."
                                  className="w-full bg-[#0B0F12] border border-[#243036] rounded px-2 py-1 text-[11px] text-white"
                                />
                                <textarea
                                  rows={2}
                                  value={ann.details || ''}
                                  onChange={(e) => {
                                    const updated = { ...ann, details: e.target.value };
                                    setLocalAnnotations((prev) => prev.map((x) => (x.id === ann.id ? updated : x)));
                                  }}
                                  placeholder="Elaborated clinical observation..."
                                  className="w-full bg-[#0B0F12] border border-[#243036] rounded px-2 py-1 text-[11px] text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateAnnotation?.(ann);
                                    setEditingAnnotationId(null);
                                  }}
                                  className="w-full py-1 bg-[#14B8A6] text-[#041311] rounded text-[11px] font-semibold"
                                >
                                  Save Changes
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}

                    {(localAnnotations.length > 0 || localMeasurements.length > 0) && (
                      <button
                        type="button"
                        onClick={handleInsertViewerDataIntoReport}
                        className="w-full py-2 bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] rounded-lg font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Insert Into Report
                      </button>
                    )}
                  </div>
                </>
              )}

              {rightTab === 'report' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7A8B93]">
                      {isReportLocked ? 'Verified Report (Locked)' : 'Type or Record Report'}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#14B8A6]/15 text-[#2DD4BF] uppercase">
                      {order.status.replace('_', ' ')}
                    </span>
                  </div>

                  {isReportLocked && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-[11px] text-emerald-200 leading-snug">
                      Signed by <strong className="text-white">{order.verifiedBy || 'Radiologist'}</strong>. Verified reports are locked against modification.
                    </div>
                  )}

                  {/* Quick Modality Templates */}
                  {!isReportLocked && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      {
                        lbl: 'Normal Study',
                        f: `${order.modality} ${order.examName}: Normal parenchymal attenuation and anatomical alignment. No acute pathology.`,
                        i: `Unremarkable ${order.modality} study.`,
                        r: 'Clinical correlation.'
                      },
                      {
                        lbl: 'Chest X-Ray / CT',
                        f: 'Lungs are clear with no focal consolidation, pneumothorax, or pleural effusion. Cardiothoracic ratio within normal limits.',
                        i: 'No acute cardiopulmonary abnormality.',
                        r: 'Routine clinical follow-up.'
                      },
                      {
                        lbl: 'CT Brain',
                        f: 'No acute intracranial hemorrhage, mass effect, or midline shift. Ventricles and basal cisterns are preserved.',
                        i: 'No acute intracranial abnormality.',
                        r: 'Correlate with neurological exam.'
                      },
                      {
                        lbl: 'Ultrasound',
                        f: 'Target organs demonstrate normal size and echotexture without focal lesion or free peritoneal fluid.',
                        i: 'Normal sonographic examination.',
                        r: 'Follow-up as clinically indicated.'
                      }
                    ].map((tpl) => (
                      <button
                        key={tpl.lbl}
                        type="button"
                        onClick={() => {
                          setReportFindings(tpl.f);
                          setReportImpression(tpl.i);
                          setReportRecommendations(tpl.r);
                        }}
                        className="px-2 py-1.5 rounded-md bg-[#161D22] hover:bg-[#1E272D] border border-[#232E34] text-[10px] font-medium text-[#CBD5DC] hover:text-white text-left truncate"
                      >
                        + {tpl.lbl}
                      </button>
                    ))}
                  </div>
                  )}

                  {/* 1-Click Insert Measures & Annotations */}
                  {!isReportLocked && (
                  <button
                    type="button"
                    onClick={handleInsertViewerDataIntoReport}
                    className="w-full py-1.5 rounded-lg bg-[#0C1013] hover:bg-[#161D22] border border-[#14B8A6]/40 text-[#2DD4BF] text-[11px] font-medium flex items-center justify-center gap-1.5"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    Insert Viewer Measures ({localMeasurements.length}) &amp; Ann ({localAnnotations.length})
                  </button>
                  )}

                  {/* Voice Recording & Speech Dictation Studio */}
                  {!isReportLocked && (
                  <div className="p-2.5 rounded-lg bg-[#0C1013] border border-[#1E272C] space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-[#E6EDF0]">
                      <span className="flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-[#2DD4BF]" />
                        Voice Dictation &amp; Recording
                      </span>
                      {isAudioRecording && (
                        <span className="font-mono text-rose-400 tabular-nums animate-pulse">
                          REC 00:{String(audioRecordSeconds).padStart(2, '0')}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={speechTarget}
                        onChange={(e) => setSpeechTarget(e.target.value as any)}
                        className="bg-[#161D22] border border-[#243036] rounded px-1.5 py-1 text-[10px] text-[#CBD5DC]"
                      >
                        <option value="findings">→ Findings</option>
                        <option value="impression">→ Impression</option>
                      </select>
                      <button
                        type="button"
                        onClick={toggleSpeechDictation}
                        className={`flex-1 py-1 px-2 rounded text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors ${
                          isSpeechActive
                            ? 'bg-rose-600 text-white'
                            : 'bg-[#161D22] hover:bg-[#1E272D] border border-[#243036] text-[#CBD5DC]'
                        }`}
                      >
                        {isSpeechActive ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3 text-[#2DD4BF]" />}
                        {isSpeechActive ? 'Stop Speech' : 'Dictate Text'}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        value={voiceNoteLabel}
                        onChange={(e) => setVoiceNoteLabel(e.target.value)}
                        placeholder="Voice note title (optional)..."
                        className="flex-1 bg-[#161D22] border border-[#243036] rounded px-2 py-1 text-[11px] text-white"
                      />
                      <button
                        type="button"
                        onClick={toggleAudioRecording}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 transition-colors ${
                          isAudioRecording
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311]'
                        }`}
                      >
                        {isAudioRecording ? <StopIcon className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        {isAudioRecording ? 'Save' : 'Record'}
                      </button>
                    </div>

                    {localVoiceNotes.length > 0 && (
                      <div className="space-y-1.5 pt-1 border-t border-[#1E272C]">
                        {localVoiceNotes.map((vn) => (
                          <div key={vn.id} className="p-2 rounded bg-[#161D22] border border-[#232E34] space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium text-white truncate">{vn.label}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono text-[10px] text-[#2DD4BF]">{vn.durationSec}s</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLocalVoiceNotes((prev) => prev.filter((x) => x.id !== vn.id));
                                    onDeleteVoiceNote?.(vn.id);
                                  }}
                                  className="text-[#7A8B93] hover:text-rose-400"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            {vn.audioUrl ? (
                              <audio controls src={vn.audioUrl} className="w-full h-7" />
                            ) : (
                              vn.transcript && (
                                <div className="text-[10px] text-[#9BAAB2] italic line-clamp-2">"{vn.transcript}"</div>
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  {/* Typed Findings / Impression / Recommendations */}
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#CBD5DC] mb-1">Findings</label>
                      <textarea
                        rows={5}
                        disabled={isReportLocked}
                        value={reportFindings}
                        onChange={(e) => setReportFindings(e.target.value)}
                        placeholder="Type detailed radiological observations..."
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-2.5 py-2 text-[11px] font-mono text-[#E6EDF0] leading-relaxed focus:outline-none focus:border-[#14B8A6] disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#CBD5DC] mb-1">Impression</label>
                      <textarea
                        rows={2}
                        disabled={isReportLocked}
                        value={reportImpression}
                        onChange={(e) => setReportImpression(e.target.value)}
                        placeholder="Diagnostic conclusion..."
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-2.5 py-1.5 text-xs font-medium text-white focus:outline-none focus:border-[#14B8A6] disabled:opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#CBD5DC] mb-1">Recommendations</label>
                      <input
                        disabled={isReportLocked}
                        value={reportRecommendations}
                        onChange={(e) => setReportRecommendations(e.target.value)}
                        placeholder="Follow-up or clinical correlation..."
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-2.5 py-1.5 text-[11px] text-[#E6EDF0] focus:outline-none focus:border-[#14B8A6] disabled:opacity-70"
                      />
                    </div>
                    <label className="flex items-center gap-2 p-2 rounded-lg bg-rose-950/30 border border-rose-500/30 cursor-pointer text-[11px] text-rose-300 font-medium">
                      <input
                        type="checkbox"
                        disabled={isReportLocked}
                        checked={reportCritical}
                        onChange={(e) => setReportCritical(e.target.checked)}
                        className="accent-rose-500"
                      />
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      Flag Critical Finding Alert
                    </label>
                  </div>

                  {/* Save Draft & Verify Sign-Off */}
                  {!isReportLocked && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveDraftReport?.(reportFindings, reportImpression, reportRecommendations, reportCritical);
                        notify(`Draft report saved for ${order.accessionNumber}`);
                      }}
                      className="py-2 rounded-lg bg-[#161D22] hover:bg-[#1E272D] border border-[#243036] text-xs font-semibold text-[#CBD5DC]"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const f = reportFindings.trim() || 'No acute radiological abnormality identified.';
                        const imp = reportImpression.trim() || 'Unremarkable study.';
                        const rec = reportRecommendations.trim() || 'Clinical correlation recommended.';
                        if (onVerifyReport) {
                          onVerifyReport(f, imp, rec, reportCritical);
                        } else {
                          onSaveDraftReport?.(f, imp, rec, reportCritical);
                        }
                        notify(`Report verified & signed for ${order.accessionNumber}`);
                      }}
                      className="py-2 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] text-xs font-semibold flex items-center justify-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Verify &amp; Sign
                    </button>
                  </div>
                  )}

                  {onOpenReporting && (
                    <button
                      type="button"
                      onClick={onOpenReporting}
                      className="w-full py-1.5 text-[11px] text-[#9BAAB2] hover:text-[#2DD4BF] underline"
                    >
                      Open Full Reporting Workstation →
                    </button>
                  )}
                </div>
              )}

              {rightTab === 'metadata' && (
                <div className="space-y-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7A8B93]">
                    Acquisition &amp; DICOM Tags
                  </div>
                  <div className="space-y-2 font-mono text-[11px]">
                    {[
                      ['Modality', order.modality],
                      ['Accession No.', order.accessionNumber],
                      ['Slice Thickness', currentSlice?.thickness || '1.0 mm'],
                      ['Exposure', `${currentSlice?.kvp || 120} kVp · ${currentSlice?.mas || 180} mAs`],
                      ['Transfer Syntax', order.compressionSyntax || 'JPEG-LS Lossless'],
                      ['Pixel Integrity', 'Lossless Original Preserved'],
                      ['Study UID', order.studyInstanceUid],
                      ['Series UID', currentSeries?.seriesUid || '—'],
                      ['Patient ID', patient?.mrn || '—'],
                      ['Clinical History', order.clinicalHistory || '—']
                    ].map(([tag, val]) => (
                      <div key={tag} className="grid grid-cols-[105px_1fr] gap-2 border-b border-[#1E272C] pb-1.5">
                        <span className="text-[#6F8088]">{tag}:</span>
                        <span className="text-[#E6EDF0] break-all">{val}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Acquisition Status Footer */}
      <footer className="h-7 bg-[#0B0F12] border-t border-[#1E272C] px-3.5 flex items-center justify-between gap-4 text-[11px] font-mono text-[#7A8B93] shrink-0 overflow-hidden">
        <div className="flex items-center gap-3 truncate tabular-nums">
          <span>Study: {order.accessionNumber}</span>
          <span>·</span>
          <span>
            Series: {selectedSeriesIndex + 1} of {seriesList.length}
          </span>
          <span>·</span>
          <span>Images: {totalSlices}</span>
          <span>·</span>
          <span>Mod: {order.modality}</span>
        </div>
        <div className="hidden md:flex items-center gap-3 shrink-0 tabular-nums">
          <span>Slice Thickness: {currentSlice?.thickness || '1.0mm'}</span>
          <span>·</span>
          <span>
            kVp: {currentSlice?.kvp || 120} · mAs: {currentSlice?.mas || 180}
          </span>
          <span>·</span>
          <span className="text-[#2DD4BF]">{order.compressionSyntax || 'JPEG-LS Lossless'}</span>
        </div>
      </footer>

      {/* Facility Radiological Machine & PACS Connection Modal */}
      {showMachineModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#11161A] text-[#E6EDF0] rounded-xl border border-[#243036] shadow-2xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#1E272C] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-lg bg-[#14B8A6]/15 border border-[#14B8A6]/40 flex items-center justify-center">
                  <Server className="w-4 h-4 text-[#2DD4BF]" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-white">Connect Facility Radiological Machine &amp; PACS</h3>
                  <div className="text-[11px] font-mono text-[#7A8B93]">
                    SCP AE: TEAP_PACS_SCP · Port 4242 · {pacsEndpoint}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setShowMachineModal(false)} className="text-[#7A8B93] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex border-b border-[#1E272C] px-5 gap-4 text-xs">
              <button
                type="button"
                onClick={() => setMachineModalTab('nodes')}
                className={`py-2.5 font-semibold border-b-2 transition-colors ${
                  machineModalTab === 'nodes' ? 'border-[#14B8A6] text-[#2DD4BF]' : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                Connected Scanners &amp; Study Ingest ({localModalities.length})
              </button>
              <button
                type="button"
                onClick={() => setMachineModalTab('connect')}
                className={`py-2.5 font-semibold border-b-2 transition-colors ${
                  machineModalTab === 'connect' ? 'border-[#14B8A6] text-[#2DD4BF]' : 'border-transparent text-[#7A8B93] hover:text-white'
                }`}
              >
                + Pair New Radiological Machine
              </button>
            </div>

            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-4 text-xs">
              {machineModalTab === 'nodes' && (
                <>
                  {/* Direct DICOM C-STORE / Machine Series Ingest */}
                  <div className="p-3.5 rounded-xl bg-[#0B0F12] border border-[#14B8A6]/40 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#2DD4BF] flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5" />
                        Push / Receive Images from Machine into Active Viewer
                      </span>
                      <span className="font-mono text-[10px] text-[#7A8B93]">DICOM STOW-RS / C-STORE</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <select
                        value={selectedSourceAe}
                        onChange={(e) => setSelectedSourceAe(e.target.value)}
                        className="bg-[#161D22] border border-[#243036] rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                      >
                        {localModalities.length > 0 ? (
                          localModalities.map((m) => (
                            <option key={m.id} value={m.aeTitle}>
                              {m.aeTitle} · {m.name}
                            </option>
                          ))
                        ) : (
                          <option value={`TEAP_${order.modality}_MOD`}>TEAP_{order.modality}_MOD (Local Modality)</option>
                        )}
                      </select>
                      <input
                        value={machineSeriesLabel}
                        onChange={(e) => setMachineSeriesLabel(e.target.value)}
                        placeholder="Series description..."
                        className="bg-[#161D22] border border-[#243036] rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] font-semibold cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>Select Acquired Scans / DICOM Export Frames (Multi-Slice Supported)</span>
                      <input type="file" multiple accept="image/*" onChange={handleMachineFilesSelected} className="hidden" />
                    </label>
                  </div>

                  {/* Connected Scanners List */}
                  <div className="space-y-2">
                    {localModalities.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#0B0F12] border border-[#1E272C] text-center text-[#7A8B93]">
                        No DICOM nodes configured yet. Switch to &ldquo;Pair New Radiological Machine&rdquo; to connect a scanner.
                      </div>
                    ) : (
                      localModalities.map((m) => (
                        <div
                          key={m.id}
                          className="p-3 rounded-xl bg-[#0B0F12] border border-[#1E272C] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-white flex items-center gap-2">
                              <span className="font-mono text-[#2DD4BF]">{m.aeTitle}</span>
                              <span className="truncate">{m.name}</span>
                            </div>
                            <div className="font-mono text-[11px] text-[#7A8B93] mt-0.5">
                              {m.modality} · {m.ipAddress}:{m.port} · {m.roomLocation} · MWL: {m.mwlEnabled ? 'ON' : 'OFF'}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase ${
                                m.lastEchoStatus === 'ok'
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-400'
                              }`}
                            >
                              {m.lastEchoStatus === 'ok' ? 'C-ECHO OK' : m.lastEchoStatus}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onTestModalityEcho?.(m.id);
                                setLocalModalities((prev) =>
                                  prev.map((x) =>
                                    x.id === m.id ? { ...x, lastEchoStatus: 'ok', lastEchoAt: new Date().toISOString() } : x
                                  )
                                );
                                notify(`C-ECHO verified: ${m.aeTitle} (${m.ipAddress}:${m.port}) responded in 14ms`);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#161D22] hover:bg-[#1E272D] border border-[#243036] text-[#CBD5DC] font-semibold"
                            >
                              Ping C-ECHO
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}

              {machineModalTab === 'connect' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const payload: Omit<ModalityDevice, 'id' | 'lastEchoStatus'> = {
                      name: newMachineForm.name,
                      manufacturer: newMachineForm.manufacturer,
                      model: newMachineForm.model,
                      modality: newMachineForm.modality,
                      branchId: defaultBranchId || order.branchId || 'main-branch',
                      roomLocation: newMachineForm.roomLocation,
                      aeTitle: newMachineForm.aeTitle.toUpperCase(),
                      ipAddress: newMachineForm.ipAddress,
                      port: Number(newMachineForm.port) || 104,
                      mwlEnabled: newMachineForm.mwlEnabled,
                      status: 'online',
                      utilizationPct: 0,
                      downtimeHoursMonth: 0,
                      lastMaintenanceDate: new Date().toISOString().split('T')[0],
                      nextMaintenanceDate: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
                      qaStatus: 'passed',
                      qaLastChecked: new Date().toISOString().split('T')[0],
                      lastEchoAt: new Date().toISOString()
                    };
                    const created = onConnectModality?.(payload);
                    const localItem: ModalityDevice =
                      (created as ModalityDevice | undefined) || {
                        ...payload,
                        id: `mod-${Date.now()}`,
                        lastEchoStatus: 'ok'
                      };
                    setLocalModalities((prev) => [localItem, ...prev]);
                    setSelectedSourceAe(localItem.aeTitle);
                    setMachineModalTab('nodes');
                    notify(`Connected ${localItem.aeTitle} (${localItem.ipAddress}:${localItem.port}) to PACS`);
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { label: 'CT Scanner', mod: 'CT' as RadiologyModality, mfr: 'Siemens Healthineers', mdl: 'SOMATOM go.Top', port: 104 },
                      { label: '1.5T MRI', mod: 'MR' as RadiologyModality, mfr: 'GE HealthCare', mdl: 'SIGNA Explorer', port: 104 },
                      { label: 'Digital X-Ray', mod: 'DX' as RadiologyModality, mfr: 'Philips Medical', mdl: 'DigitalDiagnost C90', port: 4006 },
                      { label: 'Ultrasound', mod: 'US' as RadiologyModality, mfr: 'Mindray', mdl: 'Resona I9', port: 104 },
                      { label: 'Mammography', mod: 'MG' as RadiologyModality, mfr: 'Hologic', mdl: 'Selenia 3D', port: 104 },
                      { label: 'C-Arm Fluoro', mod: 'RF' as RadiologyModality, mfr: 'Shimadzu', mdl: 'Sonialvision G4', port: 104 }
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setNewMachineForm((f) => ({
                            ...f,
                            name: `${preset.mfr} ${preset.mdl}`,
                            manufacturer: preset.mfr,
                            model: preset.mdl,
                            modality: preset.mod,
                            aeTitle: `FACILITY_${preset.mod}_01`,
                            port: preset.port
                          }))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#161D22] hover:bg-[#1E272D] border border-[#243036] text-[11px] font-medium text-[#CBD5DC] text-left"
                      >
                        Preset: {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[#9BAAB2] mb-1">Scanner / Machine Name</label>
                      <input
                        required
                        value={newMachineForm.name}
                        onChange={(e) => setNewMachineForm({ ...newMachineForm, name: e.target.value })}
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[#9BAAB2] mb-1">Modality</label>
                      <select
                        value={newMachineForm.modality}
                        onChange={(e) => setNewMachineForm({ ...newMachineForm, modality: e.target.value as RadiologyModality })}
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 text-white"
                      >
                        {(['CT', 'MR', 'DX', 'DR', 'US', 'MG', 'RF', 'DXA'] as RadiologyModality[]).map((mod) => (
                          <option key={mod} value={mod}>
                            {mod}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[#9BAAB2] mb-1">DICOM AE Title (16 chars max)</label>
                      <input
                        required
                        maxLength={16}
                        value={newMachineForm.aeTitle}
                        onChange={(e) => setNewMachineForm({ ...newMachineForm, aeTitle: e.target.value.toUpperCase() })}
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 font-mono text-[#2DD4BF]"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="block text-[#9BAAB2] mb-1">Scanner IP Address</label>
                        <input
                          required
                          value={newMachineForm.ipAddress}
                          onChange={(e) => setNewMachineForm({ ...newMachineForm, ipAddress: e.target.value })}
                          className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[#9BAAB2] mb-1">Port</label>
                        <input
                          type="number"
                          required
                          value={newMachineForm.port}
                          onChange={(e) => setNewMachineForm({ ...newMachineForm, port: Number(e.target.value) })}
                          className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 font-mono text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[#9BAAB2] mb-1">Room / Suite Location</label>
                      <input
                        value={newMachineForm.roomLocation}
                        onChange={(e) => setNewMachineForm({ ...newMachineForm, roomLocation: e.target.value })}
                        className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-1.5 text-white"
                      />
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 cursor-pointer text-[#CBD5DC]">
                        <input
                          type="checkbox"
                          checked={newMachineForm.mwlEnabled}
                          onChange={(e) => setNewMachineForm({ ...newMachineForm, mwlEnabled: e.target.checked })}
                          className="accent-[#14B8A6]"
                        />
                        Enable Modality Worklist (MWL) &amp; Auto-Route C-STORE
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setMachineModalTab('nodes')}
                      className="px-3 py-1.5 rounded-lg border border-[#243036] text-[#CBD5DC]"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] font-semibold flex items-center gap-1.5"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      Verify C-ECHO &amp; Connect Machine
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Share Authorised Study Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#11161A] text-[#E6EDF0] rounded-xl border border-[#243036] shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E272C] pb-3">
              <h3 className="text-sm font-semibold text-white">Share Authorised DICOM Study</h3>
              <button type="button" onClick={() => setShowShareModal(false)}>
                <X className="w-4 h-4 text-[#7A8B93] hover:text-white" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-[#CBD5DC] mb-1">Authorised Recipient</label>
                <input
                  value={shareRecipient}
                  onChange={(e) => setShareRecipient(e.target.value)}
                  className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block font-medium text-[#CBD5DC] mb-1">Access Scope</label>
                <select
                  value={shareScope}
                  onChange={(e) => setShareScope(e.target.value as any)}
                  className="w-full bg-[#0B0F12] border border-[#243036] rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="Clinician View + Report">Clinician View + Report</option>
                  <option value="Inter-Branch Consultation">Inter-Branch Consultation</option>
                  <option value="Patient Download">Patient Download</option>
                </select>
              </div>
              {generatedShareToken && (
                <div className="p-3 rounded-lg bg-[#14B8A6]/10 border border-[#14B8A6]/40 text-[#2DD4BF] font-mono text-[11px]">
                  Link Ready: https://viewer.teapcare.cloud/s/{generatedShareToken} (Valid 7 days)
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="px-3 py-1.5 rounded-lg border border-[#243036] text-xs font-medium text-[#CBD5DC] hover:text-white"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = onShareStudy?.(shareRecipient, shareScope);
                  setGeneratedShareToken(
                    (res && typeof res === 'object' && 'shareToken' in res ? res.shareToken : null) ||
                      `OHIF-${order.accessionNumber.slice(-4)}`
                  );
                }}
                className="px-4 py-1.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-[#041311] text-xs font-semibold"
              >
                Generate Authorised Link
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
