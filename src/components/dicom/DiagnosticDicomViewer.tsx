import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Contrast,
  Download,
  FileText,
  FlipHorizontal,
  FlipVertical,
  Grid2X2,
  Grid3X3,
  History,
  Info,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Move,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Save,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Square,
  Type,
  Undo2,
  Upload,
  X,
  ZoomIn
} from 'lucide-react';
import * as cornerstone from '@cornerstonejs/core';
import * as cornerstoneTools from '@cornerstonejs/tools';
import dicomImageLoader from '@cornerstonejs/dicom-image-loader';
import dicomParser from 'dicom-parser';
import { unzipSync } from 'fflate';
import { RichTextEditor } from '../common/RichTextEditor';
import { RichText } from '../common/RichText';
import {
  appendTextToRichText,
  hasNarrativeContent,
  splitLegacyCombinedFindings
} from '../../utils/richText';
import type { DicomMeasurementRecord, RadiologyOrder } from '../../types';

/**
 * Real DICOM diagnostic workstation backed by Cornerstone3D.
 *
 * The layout follows a conventional radiology reading environment: study and
 * series rail on the left, multi-pane image grid in the centre, and a
 * clinician-authored reporting rail on the right. No AI findings, overlays or
 * automated triage are used.
 *
 * This component renders actual DICOM pixel data only. The clinical validation
 * reminder remains until the facility has completed acceptance testing.
 */

interface PriorStudySummary {
  id: string;
  accessionNumber: string;
  studyDate?: string;
  modality?: string;
  description?: string;
  studyInstanceUid?: string;
}

interface DiagnosticDicomViewerProps {
  order: RadiologyOrder;
  patientName?: string;
  patientMrn?: string;
  patientDob?: string;
  patientSex?: string;
  priorStudies?: PriorStudySummary[];
  onClose?: () => void;
  onSendToReport?: (summary: string) => void;
  onSaveDraftReport?: (
    findings: string,
    impression: string,
    recommendations?: string,
    meta?: { clinicalIndication?: string; technique?: string }
  ) => void;
  onOpenFullReport?: () => void;
  onSaveMeasurement?: (
    measurement: Omit<DicomMeasurementRecord, 'id' | 'createdAt'>
  ) => string | void;
  onUpdateMeasurement?: (measurement: DicomMeasurementRecord) => void;
  onDeleteMeasurement?: (measurementId: string) => void;
}

interface SeriesInfo {
  seriesInstanceUid: string;
  studyInstanceUid?: string;
  description: string;
  modality: string;
  instanceCount: number;
  imageIds: string[];
  seriesNumber?: number;
  sliceThickness?: number;
  orientation?: string;
  status?: 'available' | 'loading';
}

interface MeasurementItem {
  id: string;
  persistedId?: string;
  annotationUID?: string;
  tool: string;
  label: string;
  value: string;
  unit: string;
  secondary?: string;
  seriesDescription: string;
  viewport: string;
  sliceIndex: number;
  calibrated: boolean;
  points?: Array<{ x: number; y: number }>;
  record?: DicomMeasurementRecord;
}

interface PacsStudyResult {
  studyUid: string;
  patientName: string;
  patientId: string;
  studyDate: string;
  studyTime?: string;
  modality: string;
  accessionNumber: string;
  description: string;
}

type ViewerLayout = '1x1' | '1x2' | '2x2' | '2x3' | '3x3';

interface MetadataSummary {
  patientName?: string;
  patientId?: string;
  studyDate?: string;
  studyTime?: string;
  modality?: string;
  seriesDescription?: string;
  bodyPart?: string;
  rows?: number;
  columns?: number;
  bitsAllocated?: number;
  photometricInterpretation?: string;
  transferSyntaxUid?: string;
  pixelSpacing?: number[];
  sliceThickness?: number;
  windowCenter?: number;
  windowWidth?: number;
  rescaleSlope?: number;
  rescaleIntercept?: number;
  imagePositionPatient?: number[];
  imageOrientationPatient?: number[];
  instanceNumber?: number;
  frameCount?: number;
}

type PaneStatus = 'idle' | 'loading' | 'ready' | 'error';
type WorkstationTab = 'report' | 'measurements' | 'info';
const PANE_COUNT = 9;

const LAYOUT_OPTIONS: Array<{ id: ViewerLayout; count: number; label: string; short: string }> = [
  { id: '1x1', count: 1, label: '1 viewport', short: '1' },
  { id: '1x2', count: 2, label: '2 viewports', short: '2' },
  { id: '2x2', count: 4, label: '4 viewports', short: '4' },
  { id: '2x3', count: 6, label: '6 viewports', short: '6' },
  { id: '3x3', count: 9, label: '9 viewports', short: '9' }
];

const LAYOUT_GRID: Record<ViewerLayout, { columns: number; rows: number; count: number }> = {
  '1x1': { columns: 1, rows: 1, count: 1 },
  '1x2': { columns: 2, rows: 1, count: 2 },
  '2x2': { columns: 2, rows: 2, count: 4 },
  '2x3': { columns: 3, rows: 2, count: 6 },
  '3x3': { columns: 3, rows: 3, count: 9 }
};

function suggestedLayout(seriesCount: number, modality: string): ViewerLayout {
  const normalized = (modality || '').toUpperCase();
  if (seriesCount <= 1) return '1x1';
  if (normalized === 'US' && seriesCount <= 2) return '1x2';
  if (seriesCount === 2) return '1x2';
  if (seriesCount <= 4) return '2x2';
  if (seriesCount <= 6) return '2x3';
  return '3x3';
}

function studyStatusLabel(order: RadiologyOrder): {
  label: string;
  tone: 'emerald' | 'amber' | 'slate' | 'rose' | 'sky';
} {
  if (order.verifiedAt) return { label: 'Signed', tone: 'emerald' };
  if (order.status === 'reported') return { label: 'Pending review', tone: 'amber' };
  if (hasNarrativeContent(order.findings) || hasNarrativeContent(order.impression)) {
    return { label: 'Draft', tone: 'sky' };
  }
  if (order.status === 'acquired') return { label: 'Unreported', tone: 'rose' };
  if (order.status === 'checked_in') return { label: 'Checked in', tone: 'amber' };
  return { label: 'Scheduled', tone: 'slate' };
}

function orientationLabel(orientation?: number[]): string {
  if (!orientation || orientation.length < 6) return 'Unknown orientation';
  const [rx, ry, rz, cx, cy, cz] = orientation;
  const axial = Math.abs(rx - 1) < 0.15 && Math.abs(cy - 1) < 0.15 && Math.abs(rz) < 0.2;
  const sagittal = Math.abs(ry - 1) < 0.15 && Math.abs(cz + 1) < 0.2;
  const coronal = Math.abs(rx - 1) < 0.15 && Math.abs(cz + 1) < 0.2;
  if (axial) return 'Axial';
  if (sagittal) return 'Sagittal';
  if (coronal) return 'Coronal';
  return `Oblique (${[rx, ry, rz].map((v) => v.toFixed(1)).join(', ')})`;
}

function studyMetadataValue(value?: string | null): string {
  if (!value) return '—';
  return String(value).replace(/\^/g, ' ').trim() || '—';
}

function dicomLoadErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'error' in err) {
    const nested = (err as { error?: unknown }).error;
    if (nested instanceof Error && nested.message) return nested.message;
    if (typeof nested === 'string' && nested.trim()) return nested;
    if (nested && typeof nested === 'object' && 'message' in nested) {
      const message = (nested as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) return message;
    }
  }
  return fallback;
}

type CornerstoneAnnotationLike = {
  annotationUID?: string;
  toolName?: string;
  metadata?: {
    toolName?: string;
    referencedImageId?: string;
    FrameOfReferenceUID?: string;
  };
  data?: {
    label?: string;
    referencedImageId?: string;
    handles?: { points?: unknown[] };
    cachedStats?: Record<string, Record<string, unknown>>;
  };
};

const TOOL_TYPE_MAP: Record<string, DicomMeasurementRecord['toolType']> = {
  Length: 'length',
  LengthTool: 'length',
  Angle: 'angle',
  AngleTool: 'angle',
  CobbAngle: 'cobb_angle',
  CobbAngleTool: 'cobb_angle',
  EllipticalROI: 'ellipse_roi',
  EllipticalROITool: 'ellipse_roi',
  RectangleROI: 'rectangle_roi',
  RectangleROITool: 'rectangle_roi',
  Probe: 'pixel_probe',
  ProbeTool: 'pixel_probe'
};

const TOOL_LABELS: Record<string, string> = {
  Length: 'Distance',
  LengthTool: 'Distance',
  Angle: 'Angle',
  AngleTool: 'Angle',
  CobbAngle: 'Cobb Angle',
  CobbAngleTool: 'Cobb Angle',
  EllipticalROI: 'Ellipse ROI',
  EllipticalROITool: 'Ellipse ROI',
  RectangleROI: 'Rectangle ROI',
  RectangleROITool: 'Rectangle ROI',
  Probe: 'Probe',
  ProbeTool: 'Probe',
  ArrowAnnotate: 'Arrow',
  ArrowAnnotateTool: 'Arrow',
  Label: 'Text',
  LabelTool: 'Text'
};

function annotationToolName(annotation: CornerstoneAnnotationLike): string {
  return String(annotation.metadata?.toolName || annotation.toolName || 'Measurement');
}

function annotationToolLabel(toolName: string): string {
  return (
    TOOL_LABELS[toolName] ||
    toolName
      .replace(/Tool$/, '')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace('Elliptical ROI', 'Ellipse ROI')
  );
}

function annotationStatEntry(
  annotation: CornerstoneAnnotationLike
): Record<string, unknown> | undefined {
  const stats = annotation.data?.cachedStats;
  if (!stats) return undefined;
  return Object.values(stats).find(
    (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
  );
}

function annotationPoints(annotation: CornerstoneAnnotationLike): Array<{ x: number; y: number }> {
  const raw = annotation.data?.handles?.points;
  if (!Array.isArray(raw)) return [];
  return raw.map((point) => {
    if (Array.isArray(point)) {
      return { x: Number(point[0]) || 0, y: Number(point[1]) || 0 };
    }
    if (point && typeof point === 'object') {
      const record = point as { x?: unknown; y?: unknown };
      return { x: Number(record.x) || 0, y: Number(record.y) || 0 };
    }
    return { x: 0, y: 0 };
  });
}

function annotationBelongsToImageIds(
  annotation: CornerstoneAnnotationLike,
  imageIds: string[]
): boolean {
  const referenced =
    annotation.metadata?.referencedImageId || annotation.data?.referencedImageId;
  if (!referenced) return false;
  if (imageIds.includes(referenced)) return true;
  // Some Cornerstone loaders normalise frame query parameters on the
  // referenced image id. Compare base IDs as a fallback.
  const baseReferenced = referenced.split('&frame=')[0].split('?frame=')[0];
  return imageIds.some((id) => id.split('&frame=')[0].split('?frame=')[0] === baseReferenced);
}

function cleanCalibrationUnit(unit: string): string {
  return unit.replace(/\s+(User|ERMF|Proj|Region|Error|Uncalibrated|Calibrated|Unknown)$/i, '').trim();
}

function extractAnnotationMeasurement(
  annotation: CornerstoneAnnotationLike,
  spacingValid: boolean
): {
  toolName: string;
  toolLabel: string;
  label: string;
  value: string;
  unit: string;
  secondary: string;
  calibrated: boolean;
  isTextAnnotation: boolean;
  statsSummary?: DicomMeasurementRecord['stats'];
} {
  const toolName = annotationToolName(annotation);
  const toolLabel = annotationToolLabel(toolName);
  const rawLabel = annotation.data?.label?.trim();
  const label = rawLabel || toolLabel || 'Measurement';
  const isTextAnnotation = /Arrow|Label|Text/i.test(toolName);
  if (isTextAnnotation) {
    return {
      toolName,
      toolLabel,
      label,
      value: rawLabel || toolLabel,
      unit: '',
      secondary: 'Annotation',
      calibrated: true,
      isTextAnnotation: true
    };
  }
  const stat = annotationStatEntry(annotation);
  let value = '—';
  let unit = '';
  let secondary = '';
  let calibrated = false;
  let statsSummary: DicomMeasurementRecord['stats'] | undefined;

  if (/Length/i.test(toolName)) {
    const raw = stat?.length ?? stat?.value;
    const numeric = typeof raw === 'number' ? raw : undefined;
    const rawUnit = typeof stat?.unit === 'string' ? cleanCalibrationUnit(stat.unit) : undefined;
    unit = rawUnit || (spacingValid ? 'mm' : 'px');
    calibrated = !/^px/i.test(unit);
    value =
      numeric !== undefined && Number.isFinite(numeric) ? numeric.toFixed(2) : '—';
  } else if (/Angle|Cobb/i.test(toolName)) {
    const raw = stat?.angle ?? stat?.value;
    unit = '°';
    calibrated = true;
    if (typeof raw === 'number') {
      value = Number.isFinite(raw) ? raw.toFixed(2) : 'Incomplete';
    } else if (typeof raw === 'string' && raw.trim()) {
      value = raw;
    }
  } else if (/ROI/i.test(toolName)) {
    const rawArea = stat?.area ?? stat?.value;
    const area = typeof rawArea === 'number' && Number.isFinite(rawArea) ? rawArea : undefined;
    const rawAreaUnit = typeof stat?.areaUnit === 'string' ? cleanCalibrationUnit(stat.areaUnit) : undefined;
    unit = rawAreaUnit || (spacingValid ? 'mm²' : 'px²');
    calibrated = /mm|cm/i.test(unit);
    value = area !== undefined ? area.toFixed(2) : '—';
    const mean = typeof stat?.mean === 'number' ? stat.mean : undefined;
    const stdDev = typeof stat?.stdDev === 'number' ? stat.stdDev : undefined;
    const min = typeof stat?.min === 'number' ? stat.min : undefined;
    const max = typeof stat?.max === 'number' ? stat.max : undefined;
    const modalityUnit =
      typeof stat?.modalityUnit === 'string'
        ? stat.modalityUnit
        : typeof stat?.Modality === 'string' && stat.Modality === 'CT'
        ? 'HU'
        : '';
    const parts: string[] = [];
    if (mean !== undefined) parts.push(`mean ${mean.toFixed(1)}${modalityUnit ? ` ${modalityUnit}` : ''}`);
    if (stdDev !== undefined) parts.push(`SD ${stdDev.toFixed(1)}`);
    if (min !== undefined && max !== undefined) parts.push(`range ${min.toFixed(0)}–${max.toFixed(0)}`);
    secondary = parts.join(' · ');
    if (area !== undefined || mean !== undefined) {
      statsSummary = {};
      if (area !== undefined && /mm/i.test(unit)) {
        statsSummary.areaCm2 = Number((area / 100).toFixed(3));
      }
      if (mean !== undefined) statsSummary.meanHu = mean;
      if (min !== undefined) statsSummary.minHu = min;
      if (max !== undefined) statsSummary.maxHu = max;
      if (stdDev !== undefined) statsSummary.sdHu = stdDev;
    }
  } else if (/Probe/i.test(toolName)) {
    const raw = stat?.value;
    if (Array.isArray(raw)) {
      value = raw
        .map((entry) => (typeof entry === 'number' ? String(Number(entry.toFixed(2))) : String(entry)))
        .join(' / ');
    } else if (typeof raw === 'number' && Number.isFinite(raw)) {
      value = String(Number(raw.toFixed(2)));
    } else if (typeof raw === 'string' && raw.trim()) {
      value = raw;
    }
    const rawUnit = stat?.modalityUnit ?? stat?.unit;
    unit = Array.isArray(rawUnit)
      ? rawUnit.map(String).join(' / ')
      : typeof rawUnit === 'string'
      ? rawUnit
      : 'HU';
    calibrated = true;
    if (Array.isArray(stat?.index)) {
      secondary = `pixel (${stat.index.map((entry) => Number(entry)).join(', ')})`;
    }
  } else {
    const raw = stat?.value ?? stat?.length ?? stat?.area;
    if (typeof raw === 'number' && Number.isFinite(raw)) value = raw.toFixed(2);
    else if (raw !== undefined && raw !== null) value = String(raw);
    const rawUnit = stat?.unit ?? stat?.areaUnit ?? stat?.modalityUnit;
    if (typeof rawUnit === 'string') unit = rawUnit;
    calibrated = Boolean(stat) || spacingValid;
  }

  return {
    toolName,
    toolLabel,
    label,
    value,
    unit,
    secondary,
    calibrated,
    isTextAnnotation,
    statsSummary
  };
}

function saveUnitFromDisplay(unit: string): DicomMeasurementRecord['unit'] {
  const normalized = unit.toLowerCase();
  if (normalized.includes('deg') || normalized.includes('°')) return 'deg';
  if (normalized.includes('mm²') || normalized.includes('mm2')) return 'mm2';
  if (normalized.includes('cm²') || normalized.includes('cm2')) return 'cm2';
  if (normalized.includes('cm/s')) return 'cm/s';
  if (normalized.includes('cm')) return 'cm';
  if (normalized.includes('mm')) return 'mm';
  if (normalized.includes('hu')) return 'HU';
  if (normalized.includes('week')) return 'weeks';
  if (normalized === 'g') return 'g';
  return 'ratio';
}

let initPromise: Promise<void> | null = null;
const webMetadata = new Map<
  string,
  {
    pixelSpacing?: number[];
    imagePositionPatient?: number[];
    imageOrientationPatient?: number[];
    rows?: number;
    columns?: number;
    bitsAllocated?: number;
    photometricInterpretation?: string;
    sliceThickness?: number;
  }
>();
let metadataProviderRegistered = false;

async function initializeCornerstone(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      cornerstone.init();
      try {
        cornerstone.setUseCPURendering(true);
      } catch {
        // Fall back to the detected backend.
      }
      dicomImageLoader.init({
        maxWebWorkers: Math.max(
          1,
          Math.min(4, Math.floor((navigator.hardwareConcurrency || 4) / 2))
        )
      });
      await (cornerstoneTools as unknown as { init?: () => void | Promise<void> }).init?.();
      if (!metadataProviderRegistered) {
        metadataProviderRegistered = true;
        cornerstone.metaData.addProvider(
          (type: string, imageId: string) => {
            const meta = webMetadata.get(imageId);
            if (!meta) return undefined;
            if (type === 'imagePlaneModule') {
              const spacing = meta.pixelSpacing;
              const orientation = meta.imageOrientationPatient;
              const position = meta.imagePositionPatient;
              const spacingValid =
                Array.isArray(spacing) &&
                spacing.length >= 2 &&
                Number(spacing[0]) > 0 &&
                Number(spacing[1]) > 0;
              const orientationValid =
                Array.isArray(orientation) &&
                orientation.length === 6 &&
                orientation.every((value) => Number.isFinite(Number(value)));
              const positionValid =
                Array.isArray(position) &&
                position.length === 3 &&
                position.every((value) => Number.isFinite(Number(value)));
              if (!spacingValid) return undefined;
              const iop = orientationValid ? orientation.map(Number) : [1, 0, 0, 0, 1, 0];
              return {
                frameOfReferenceUID: undefined,
                rows: meta.rows ?? 0,
                columns: meta.columns ?? 0,
                imageOrientationPatient: iop,
                rowCosines: iop.slice(0, 3),
                columnCosines: iop.slice(3, 6),
                imagePositionPatient: positionValid ? position.map(Number) : [0, 0, 0],
                sliceLocation: 0,
                pixelSpacing: [Number(spacing[0]), Number(spacing[1])],
                rowPixelSpacing: Number(spacing[0]),
                columnPixelSpacing: Number(spacing[1]),
                sliceThickness: meta.sliceThickness,
                spacingBetweenSlices: undefined,
                usingDefaultValues: false
              };
            }
            // Let the DICOM loader's naturalized metadata provider supply the
            // full pixel module (bits stored, pixel representation, samples,
            // high bit, etc.). Returning a partial object here shadows it and
            // breaks both decoding and spatial calibration.
            return undefined;
          },
          1000
        );
      }
      const tools = [
        cornerstoneTools.WindowLevelTool,
        cornerstoneTools.PanTool,
        cornerstoneTools.ZoomTool,
        cornerstoneTools.StackScrollTool,
        cornerstoneTools.LengthTool,
        cornerstoneTools.AngleTool,
        cornerstoneTools.CobbAngleTool,
        cornerstoneTools.EllipticalROITool,
        cornerstoneTools.RectangleROITool,
        cornerstoneTools.ProbeTool,
        cornerstoneTools.ArrowAnnotateTool,
        cornerstoneTools.LabelTool
      ];
      for (const tool of tools) {
        try {
          cornerstoneTools.addTool(tool as never);
        } catch {
          // Tool may already be registered after a hot reload.
        }
      }
    })();
  }
  return initPromise;
}

function dicomJsonNumbers(instance: Record<string, unknown>, tag: string): number[] | undefined {
  const raw = instance?.[tag];
  if (!raw) return undefined;
  const field = Array.isArray(raw) ? raw[0] : raw;
  const value = (field as { Value?: unknown[] } | undefined)?.Value;
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const flat = value.flatMap((entry) =>
    typeof entry === 'string' && entry.includes('\\') ? entry.split('\\') : [entry]
  );
  const numbers = flat.map(Number);
  return numbers.every((n) => Number.isFinite(n)) ? numbers : undefined;
}

function dicomJsonValue(instance: Record<string, unknown>, tag: string): string | undefined {
  const raw = instance?.[tag] ?? instance?.[tag.toLowerCase()] ?? instance?.[tag.toUpperCase()];
  if (!raw) return undefined;
  const field = Array.isArray(raw) ? raw[0] : raw;
  const value = (field as { Value?: unknown[] } | undefined)?.Value?.[0];
  return value === undefined || value === null ? undefined : String(value);
}

function shortUid(uid?: string): string {
  if (!uid) return '—';
  return uid.length > 26 ? `${uid.slice(0, 12)}…${uid.slice(-9)}` : uid;
}

function studyDateLabel(value?: string): string {
  if (!value) return '—';
  if (/^\d{8}$/.test(value)) {
    return `${value.slice(6, 8)}/${value.slice(4, 6)}/${value.slice(0, 4)}`;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function initials(name?: string): string {
  if (!name) return 'RD';
  return name
    .replace(/^(Dr\.?|Pharm\.?)\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

const ToolButton: React.FC<{
  title: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: React.ReactNode;
  label?: string;
}> = ({ title, active, disabled, onClick, children, label }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={`inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
      active
        ? 'bg-teal-500/20 text-teal-200 ring-1 ring-teal-400/50'
        : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`}
  >
    {children}
    {label && <span className="text-[10px]">{label}</span>}
  </button>
);

const ToolGroup: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex min-h-[40px] items-center gap-0.5 rounded-md border border-slate-800/90 bg-[#0A0F14] px-1 py-1">
    <span className="px-1 text-[8px] font-bold uppercase tracking-[0.12em] text-slate-600">
      {label}
    </span>
    <div className="flex items-center gap-0.5">{children}</div>
  </div>
);

const SeriesThumbnail: React.FC<{ imageId?: string; label: string }> = ({ imageId, label }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!imageId) return;
    let cancelled = false;
    setFailed(false);
    (async () => {
      try {
        await initializeCornerstone();
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        await cornerstone.utilities.loadImageToCanvas({
          canvas,
          imageId,
          thumbnail: true,
          useCPURendering: true
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [imageId]);

  if (!imageId || failed) {
    return (
      <div className="flex h-16 w-full items-center justify-center rounded-md border border-slate-800 bg-[radial-gradient(circle_at_center,#1f2937_0,#05070a_70%)]">
        <ScanLine className="h-6 w-6 text-slate-600" aria-label={label} />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-label={`${label} thumbnail`}
      className="h-16 w-full rounded-md border border-slate-800 bg-black object-contain"
    />
  );
};

const DiagnosticDicomViewerLegacy: React.FC<DiagnosticDicomViewerProps> = ({
  order,
  patientName,
  patientMrn,
  patientDob,
  patientSex,
  priorStudies = [],
  onSendToReport,
  onSaveDraftReport,
  onOpenFullReport,
  onSaveMeasurement,
  onUpdateMeasurement,
  onDeleteMeasurement
}) => {
  const elementsRef = useRef<Array<HTMLDivElement | null>>([]);
  const paneRefSetters = useMemo(
    () =>
      Array.from({ length: PANE_COUNT }, (_, index) => (element: HTMLDivElement | null) => {
        elementsRef.current[index] = element;
      }),
    []
  );
  const engineRef = useRef<cornerstone.RenderingEngine | null>(null);
  const toolGroupId = useMemo(() => `teapcare-dicom-tools-${order.id}`, [order.id]);
  const viewportIds = useMemo(
    () => Array.from({ length: PANE_COUNT }, (_, index) => `teapcare-dicom-viewport-${order.id}-${index}`),
    [order.id]
  );

  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [series, setSeries] = useState<SeriesInfo[]>([]);
  const [layout, setLayout] = useState<ViewerLayout>('1x1');
  const [maximizedPane, setMaximizedPane] = useState<number | null>(null);
  const [activePane, setActivePane] = useState(0);
  const [paneSeries, setPaneSeries] = useState<number[]>(Array(PANE_COUNT).fill(-1));
  const [paneSlices, setPaneSlices] = useState<number[]>(Array(PANE_COUNT).fill(0));
  const [paneMeta, setPaneMeta] = useState<Array<MetadataSummary | null>>(Array(PANE_COUNT).fill(null));
  const [paneStatus, setPaneStatus] = useState<PaneStatus[]>(Array(PANE_COUNT).fill('idle'));
  const [paneZoom, setPaneZoom] = useState<number[]>(Array(PANE_COUNT).fill(100));
  const [activeTool, setActiveTool] = useState('Window/Level');
  const [playing, setPlaying] = useState(false);
  const [measurementItems, setMeasurementItems] = useState<MeasurementItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState('No source loaded');
  const [showReportPanel, setShowReportPanel] = useState(true);
  const [reportTab, setReportTab] = useState<WorkstationTab>('report');
  const [draftFindings, setDraftFindings] = useState(order.findings || '');
  const [draftImpression, setDraftImpression] = useState(order.impression || '');
  const [draftRecommendations, setDraftRecommendations] = useState(order.recommendations || '');
  const [draftIndication, setDraftIndication] = useState(order.clinicalHistory || '');
  const [draftTechnique, setDraftTechnique] = useState('');
  const [draftNotice, setDraftNotice] = useState('');
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showSeriesPanel, setShowSeriesPanel] = useState(true);
  const [showStudyDetails, setShowStudyDetails] = useState(false);
  const [copiedAccession, setCopiedAccession] = useState(false);
  const [syncScroll, setSyncScroll] = useState(false);
  const [pacsModalOpen, setPacsModalOpen] = useState(false);
  const [pacsSearchBusy, setPacsSearchBusy] = useState(false);
  const [pacsSearchError, setPacsSearchError] = useState('');
  const [pacsResults, setPacsResults] = useState<PacsStudyResult[]>([]);
  const [pacsSelectedStudy, setPacsSelectedStudy] = useState<PacsStudyResult | null>(null);
  const [pacsSeriesPreview, setPacsSeriesPreview] = useState<SeriesInfo[]>([]);
  const [pacsPatientQuery, setPacsPatientQuery] = useState('');
  const [pacsPatientIdQuery, setPacsPatientIdQuery] = useState('');
  const [pacsAccessionQuery, setPacsAccessionQuery] = useState('');
  const [pacsModalityQuery, setPacsModalityQuery] = useState('');
  const [pacsDescriptionQuery, setPacsDescriptionQuery] = useState('');
  const [pacsDateFrom, setPacsDateFrom] = useState('');
  const [pacsDateTo, setPacsDateTo] = useState('');
  const [localProgress, setLocalProgress] = useState<{
    active: boolean;
    total: number;
    processed: number;
    rejected: number;
    message: string;
  } | null>(null);
  const [localNotice, setLocalNotice] = useState('');
  const [priorMenuOpen, setPriorMenuOpen] = useState(false);
  const [showViewerAlerts, setShowViewerAlerts] = useState(false);

  const layoutTouchedRef = useRef(false);
  const syncScrollRef = useRef(false);
  const syncInProgressRef = useRef(false);
  const viewHistoryRef = useRef<Array<Record<string, unknown>>>([]);
  const viewFutureRef = useRef<Array<Record<string, unknown>>>([]);
  const measurementItemsRef = useRef<MeasurementItem[]>([]);
  measurementItemsRef.current = measurementItems;
  const persistTimersRef = useRef<Map<string, number>>(new Map());
  const paneSlicesRef = useRef(paneSlices);
  paneSlicesRef.current = paneSlices;

  useEffect(() => {
    syncScrollRef.current = syncScroll;
  }, [syncScroll]);

  const layoutConfig = LAYOUT_GRID[layout];
  const visiblePaneCount = layoutConfig.count;
  const layoutStyle = useMemo<React.CSSProperties>(() => {
    if (maximizedPane !== null) {
      return { gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, 1fr)' };
    }
    return {
      gridTemplateColumns: `repeat(${layoutConfig.columns}, minmax(0, 1fr))`,
      gridTemplateRows: `repeat(${layoutConfig.rows}, minmax(0, 1fr))`
    };
  }, [layoutConfig.columns, layoutConfig.rows, maximizedPane]);

  const activeSeriesIndex = paneSeries[activePane];
  const currentSeries = activeSeriesIndex >= 0 ? series[activeSeriesIndex] : undefined;
  const totalSlices = currentSeries?.imageIds.length || 0;
  const activeMeta = paneMeta[activePane];
  const activeModality = (activeMeta?.modality || order.modality || '').toUpperCase();
  const studyStatus = studyStatusLabel(order);
  const presetButtons = useMemo<
    Array<{ label: string; center: number; width: number; relative: boolean; factor?: number }>
  >(() => {
    if (activeModality === 'CT') {
      return [
        { label: 'Soft tissue', center: 40, width: 400, relative: false },
        { label: 'Lung', center: -600, width: 1500, relative: false },
        { label: 'Bone', center: 300, width: 1500, relative: false },
        { label: 'Brain', center: 40, width: 80, relative: false },
        { label: 'Angio', center: 300, width: 600, relative: false }
      ];
    }
    if (activeModality === 'MR') {
      return [
        { label: 'Default', center: 0, width: 0, relative: true },
        { label: 'High contrast', center: 0, width: 0, relative: true, factor: 0.7 },
        { label: 'Low contrast', center: 0, width: 0, relative: true, factor: 1.45 },
        { label: 'Bright', center: 60, width: 0, relative: true },
        { label: 'Dark', center: -60, width: 0, relative: true }
      ];
    }
    if (activeModality === 'US') {
      return [
        { label: 'Default', center: 0, width: 0, relative: true },
        { label: 'Gain +', center: 0, width: 0, relative: true, factor: 0.8 },
        { label: 'Gain −', center: 0, width: 0, relative: true, factor: 1.25 },
        { label: 'High contrast', center: 0, width: 0, relative: true, factor: 0.65 }
      ];
    }
    if (activeModality === 'MG') {
      return [
        { label: 'Default', center: 0, width: 0, relative: true },
        { label: 'High contrast', center: 0, width: 0, relative: true, factor: 0.7 },
        { label: 'Soft tissue', center: 0, width: 0, relative: true, factor: 1.3 }
      ];
    }
    if (activeModality === 'DXA') {
      return [
        { label: 'Default', center: 0, width: 0, relative: true },
        { label: 'Bone', center: 0, width: 0, relative: true, factor: 0.8 },
        { label: 'Soft tissue', center: 0, width: 0, relative: true, factor: 1.3 }
      ];
    }
    return [
      { label: 'Default', center: 0, width: 0, relative: true },
      { label: 'High contrast', center: 0, width: 0, relative: true, factor: 0.75 },
      { label: 'Soft tissue', center: 0, width: 0, relative: true, factor: 1.3 }
    ];
  }, [activeModality]);
  const seriesGroups = useMemo(() => {
    const groups = new Map<string, SeriesInfo[]>();
    for (const item of series) {
      const key = item.studyInstanceUid || order.studyInstanceUid || 'current-study';
      const list = groups.get(key) || [];
      list.push(item);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [series, order.studyInstanceUid]);

  const loadMetadata = useCallback(async (imageId: string, pane: number) => {
    const web = webMetadata.get(imageId);
    const plane =
      (cornerstone.metaData.get('imagePlaneModule', imageId) as
        | {
            pixelSpacing?: number[];
            sliceThickness?: number;
            imagePositionPatient?: number[];
            imageOrientationPatient?: number[];
          }
        | undefined) ||
      (web
        ? {
            pixelSpacing: web.pixelSpacing,
            sliceThickness: web.sliceThickness,
            imagePositionPatient: web.imagePositionPatient,
            imageOrientationPatient: web.imageOrientationPatient
          }
        : undefined);
    const imagePixel = cornerstone.metaData.get('imagePixelModule', imageId) as
      | { rows?: number; columns?: number; bitsAllocated?: number; photometricInterpretation?: string }
      | undefined;
    const generalSeries = cornerstone.metaData.get('generalSeriesModule', imageId) as
      | {
          modality?: string;
          seriesDescription?: string;
          bodyPartExamined?: string;
          seriesInstanceUID?: string;
        }
      | undefined;
    const generalStudy = cornerstone.metaData.get('generalStudyModule', imageId) as
      | { studyDate?: string; studyTime?: string; patientName?: string; patientId?: string }
      | undefined;
    const voi = cornerstone.metaData.get('voiLutModule', imageId) as
      | { windowCenter?: number[]; windowWidth?: number[] }
      | undefined;
    const modalityLut = cornerstone.metaData.get('modalityLutModule', imageId) as
      | { rescaleSlope?: number; rescaleIntercept?: number }
      | undefined;
    const instance = cornerstone.metaData.get('instanceNumber', imageId) as number | undefined;
    const transferSyntaxRaw = cornerstone.metaData.get('transferSyntax', imageId) as
      | string
      | { transferSyntaxUID?: string; transferSyntax?: string }
      | undefined;
    const transferSyntax =
      typeof transferSyntaxRaw === 'string'
        ? transferSyntaxRaw
        : transferSyntaxRaw?.transferSyntaxUID || transferSyntaxRaw?.transferSyntax;

    const summary: MetadataSummary = {
      patientName: generalStudy?.patientName,
      patientId: generalStudy?.patientId,
      studyDate: generalStudy?.studyDate,
      studyTime: generalStudy?.studyTime,
      modality: generalSeries?.modality,
      seriesDescription: generalSeries?.seriesDescription,
      bodyPart: generalSeries?.bodyPartExamined,
      rows: imagePixel?.rows,
      columns: imagePixel?.columns,
      bitsAllocated: imagePixel?.bitsAllocated,
      photometricInterpretation: imagePixel?.photometricInterpretation,
      transferSyntaxUid: transferSyntax,
      pixelSpacing: plane?.pixelSpacing,
      sliceThickness: plane?.sliceThickness,
      windowCenter: voi?.windowCenter?.[0],
      windowWidth: voi?.windowWidth?.[0],
      rescaleSlope: modalityLut?.rescaleSlope,
      rescaleIntercept: modalityLut?.rescaleIntercept,
      imagePositionPatient: plane?.imagePositionPatient,
      imageOrientationPatient: plane?.imageOrientationPatient,
      instanceNumber: instance,
      frameCount: 1
    };
    setPaneMeta((prev) => {
      const next = [...prev];
      const current = prev[pane];
      next[pane] = {
        ...summary,
        windowCenter: current?.windowCenter ?? summary.windowCenter,
        windowWidth: current?.windowWidth ?? summary.windowWidth
      };
      return next;
    });
  }, []);

  const activeToolName = useMemo(() => {
    switch (activeTool) {
      case 'Distance':
      case 'Length':
      case 'Caliper':
        return cornerstoneTools.LengthTool.toolName;
      case 'Angle':
        return cornerstoneTools.AngleTool.toolName;
      case 'Cobb Angle':
        return cornerstoneTools.CobbAngleTool.toolName;
      case 'Ellipse ROI':
        return cornerstoneTools.EllipticalROITool.toolName;
      case 'Rectangle ROI':
        return cornerstoneTools.RectangleROITool.toolName;
      case 'Probe':
        return cornerstoneTools.ProbeTool.toolName;
      case 'Arrow':
        return cornerstoneTools.ArrowAnnotateTool.toolName;
      case 'Text':
        return cornerstoneTools.LabelTool.toolName;
      case 'Zoom':
        return cornerstoneTools.ZoomTool.toolName;
      case 'Pan':
        return cornerstoneTools.PanTool.toolName;
      default:
        return cornerstoneTools.WindowLevelTool.toolName;
    }
  }, [activeTool]);
  const activeToolNameRef = useRef(cornerstoneTools.WindowLevelTool.toolName);
  useEffect(() => {
    activeToolNameRef.current = activeToolName;
  }, [activeToolName]);

  const attachStackToPane = useCallback(
    async (pane: number, imageIds: string[], index = 0) => {
      const element = elementsRef.current[pane];
      if (!element || imageIds.length === 0) return;
      setPaneStatus((prev) => {
        const next = [...prev];
        next[pane] = 'loading';
        return next;
      });
      setStatus('loading');
      setError('');
      await initializeCornerstone();

      let engine = engineRef.current;
      if (!engine) {
        engine = new cornerstone.RenderingEngine(`teapcare-engine-${order.id}`);
        engineRef.current = engine;
      }
      const viewportId = viewportIds[pane];
      let viewport: cornerstone.Types.IStackViewport;
      try {
        engine.enableElement({
          viewportId,
          type: cornerstone.Enums.ViewportType.STACK,
          element,
          defaultOptions: { background: [0, 0, 0] }
        });
        viewport = engine.getViewport(viewportId) as cornerstone.Types.IStackViewport;
      } catch {
        try {
          engine.disableElement(viewportId);
        } catch {
          // ignore
        }
        engine.enableElement({
          viewportId,
          type: cornerstone.Enums.ViewportType.STACK,
          element,
          defaultOptions: { background: [0, 0, 0] }
        });
        viewport = engine.getViewport(viewportId) as cornerstone.Types.IStackViewport;
      }

      await viewport.setStack(imageIds, Math.max(0, Math.min(index, imageIds.length - 1)));
      viewport.render();

      const toolGroup =
        cornerstoneTools.ToolGroupManager.getToolGroup(toolGroupId) ||
        cornerstoneTools.ToolGroupManager.createToolGroup(toolGroupId);
      if (toolGroup) {
        try {
          toolGroup.removeViewports(engine.id, viewportId);
        } catch {
          // Viewport was not registered with this group yet.
        }
        toolGroup.addViewport(viewportId, engine.id);
        const toolNames = [
          cornerstoneTools.WindowLevelTool.toolName,
          cornerstoneTools.PanTool.toolName,
          cornerstoneTools.ZoomTool.toolName,
          cornerstoneTools.StackScrollTool.toolName,
          cornerstoneTools.LengthTool.toolName,
          cornerstoneTools.AngleTool.toolName,
          cornerstoneTools.CobbAngleTool.toolName,
          cornerstoneTools.EllipticalROITool.toolName,
          cornerstoneTools.RectangleROITool.toolName,
          cornerstoneTools.ProbeTool.toolName,
          cornerstoneTools.ArrowAnnotateTool.toolName,
          cornerstoneTools.LabelTool.toolName
        ];
        for (const name of toolNames) {
          try {
            toolGroup.addTool(name);
          } catch {
            // already added
          }
        }
        for (const name of toolNames) {
          toolGroup.setToolPassive(name);
        }
        const requestedTool = activeToolNameRef.current;
        toolGroup.setToolActive(requestedTool, {
          bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Primary }]
        });
        toolGroup.setToolActive(cornerstoneTools.PanTool.toolName, {
          bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Auxiliary }]
        });
        toolGroup.setToolActive(cornerstoneTools.ZoomTool.toolName, {
          bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Secondary }]
        });
        toolGroup.setToolActive(cornerstoneTools.StackScrollTool.toolName, {
          bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Wheel }]
        });
      }

      setPaneSlices((prev) => {
        const next = [...prev];
        next[pane] = viewport.getCurrentImageIdIndex();
        return next;
      });
      const zoom = (viewport as unknown as { getZoom?: () => number }).getZoom?.();
      if (typeof zoom === 'number' && Number.isFinite(zoom)) {
        setPaneZoom((prev) => {
          const next = [...prev];
          next[pane] = Math.round(zoom * 100);
          return next;
        });
      }
      setPaneStatus((prev) => {
        const next = [...prev];
        next[pane] = 'ready';
        return next;
      });
      setStatus('ready');
      await loadMetadata(
        imageIds[viewport.getCurrentImageIdIndex()] || imageIds[0],
        pane
      );
    },
    [loadMetadata, order.id, toolGroupId, viewportIds]
  );

  const assignAndAttach = useCallback(
    (pane: number, seriesIndex: number) => {
      const target = series[seriesIndex];
      if (!target) return;
      setPaneSeries((prev) => {
        const next = [...prev];
        next[pane] = seriesIndex;
        return next;
      });
      setActivePane(pane);
      void attachStackToPane(pane, target.imageIds, 0).catch((err) => {
        setStatus('error');
        setError(dicomLoadErrorMessage(err, 'Unable to render this series.'));
        setPaneStatus((prev) => {
          const next = [...prev];
          next[pane] = 'error';
          return next;
        });
      });
    },
    [attachStackToPane, series]
  );

  const applyLoadedSeries = useCallback(
    (loaded: SeriesInfo[], modality: string) => {
      for (const element of elementsRef.current) {
        if (!element) continue;
        try {
          cornerstoneTools.utilities.cine.stopClip(element);
        } catch {
          // Element may not have an active clip.
        }
      }
      setPlaying(false);
      setSeries(loaded);
      const nextLayout = layoutTouchedRef.current
        ? layout
        : suggestedLayout(loaded.length, modality);
      if (!layoutTouchedRef.current) setLayout(nextLayout);
      const count = LAYOUT_GRID[nextLayout].count;
      setPaneSeries(
        Array.from({ length: PANE_COUNT }, (_, index) =>
          index < count && loaded.length > 0 ? Math.min(index, loaded.length - 1) : -1
        )
      );
      setPaneSlices(Array(PANE_COUNT).fill(0));
      setPaneMeta(Array(PANE_COUNT).fill(null));
      setPaneStatus(Array(PANE_COUNT).fill('idle'));
      setPaneZoom(Array(PANE_COUNT).fill(100));
      setActivePane(0);
      setMaximizedPane(null);
    },
    [layout]
  );

  const changeLayout = useCallback(
    (next: ViewerLayout) => {
      layoutTouchedRef.current = true;
      setLayout(next);
      setMaximizedPane(null);
      const count = LAYOUT_GRID[next].count;
      setActivePane((current) => Math.min(current, count - 1));
      setPaneSeries((prev) => {
        const copy = [...prev];
        for (let index = 0; index < count; index += 1) {
          if (copy[index] < 0 && series[index]) copy[index] = index;
        }
        return copy;
      });
    },
    [series]
  );

  const resetLayout = useCallback(() => {
    setMaximizedPane(null);
    const suggested = suggestedLayout(series.length || 1, activeMeta?.modality || order.modality);
    layoutTouchedRef.current = false;
    setLayout(suggested);
    const count = LAYOUT_GRID[suggested].count;
    setPaneSeries(
      Array.from({ length: PANE_COUNT }, (_, index) =>
        index < count && series.length > 0 ? Math.min(index, series.length - 1) : -1
      )
    );
    setActivePane(0);
  }, [activeMeta?.modality, order.modality, series]);

  const toggleMaximize = useCallback((pane: number) => {
    setMaximizedPane((current) => (current === pane ? null : pane));
    setActivePane(pane);
  }, []);

  const openSeriesInActive = useCallback(
    (seriesIndex: number) => {
      setPaneSeries(
        Array.from({ length: PANE_COUNT }, (_, pane) => (pane === activePane ? seriesIndex : -1))
      );
      setPaneStatus((prev) => prev.map((status, pane) => (pane === activePane ? status : 'idle')));
      setPaneMeta((prev) => prev.map((meta, pane) => (pane === activePane ? meta : null)));
      setPaneSlices((prev) => prev.map((slice, pane) => (pane === activePane ? slice : 0)));
      for (let pane = 0; pane < PANE_COUNT; pane += 1) {
        if (pane === activePane) continue;
        try {
          engineRef.current?.disableElement(viewportIds[pane]);
        } catch {
          // Viewport already idle.
        }
      }
      assignAndAttach(activePane, seriesIndex);
    },
    [activePane, assignAndAttach, viewportIds]
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        engineRef.current?.resize(true, true);
      } catch {
        // Engine may be between studies.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [layout, maximizedPane]);
  useEffect(() => {
    if (series.length === 0) return;
    for (let index = 0; index < visiblePaneCount; index += 1) {
      const seriesIndex = paneSeries[index];
      const target = seriesIndex >= 0 ? series[seriesIndex] : undefined;
      if (target) {
        void attachStackToPane(index, target.imageIds, paneSlicesRef.current[index] ?? 0).catch((err) => {
          setStatus('error');
          setError(dicomLoadErrorMessage(err, 'Unable to render this series.'));
          setPaneStatus((prev) => {
            const next = [...prev];
            next[index] = 'error';
            return next;
          });
        });
      }
    }
    for (let index = visiblePaneCount; index < PANE_COUNT; index += 1) {
      try {
        engineRef.current?.disableElement(viewportIds[index]);
      } catch {
        // Element may not be enabled.
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // paneSeries is intentionally not a dependency: individual assignments
    // attach directly so other viewports keep their current slice.
  }, [series, layout, visiblePaneCount, viewportIds, attachStackToPane]);

  const loadStudyFromPacs = useCallback(
    async (targetStudyUid: string, sourceName = 'Orthanc PACS') => {
      setStatus('loading');
      setError('');
      setLocalNotice('');
      setSourceLabel(`Loading from ${sourceName}…`);
      try {
        if (!targetStudyUid) {
          throw new Error('No StudyInstanceUID is available. Acquire or ingest a DICOM study first.');
        }
        const origin = window.location.origin;
        const seriesRes = await fetch(
          `/api/pacs/dicom-web/studies/${encodeURIComponent(targetStudyUid)}/series`,
          {
            credentials: 'include',
            headers: { 'X-Requested-With': 'TeapCare-SPA', Accept: 'application/dicom+json' }
          }
        );
        const seriesJson = await seriesRes.json().catch(() => []);
        if (!seriesRes.ok) {
          throw new Error(
            (seriesJson as { error?: string })?.error || 'PACS did not return series information.'
          );
        }
        const seriesList = Array.isArray(seriesJson) ? seriesJson : [];
        const loaded: SeriesInfo[] = [];
        for (const seriesItem of seriesList) {
          const sid = dicomJsonValue(seriesItem, '0020000E');
          if (!sid) continue;
          const instancesRes = await fetch(
            `/api/pacs/dicom-web/studies/${encodeURIComponent(
              targetStudyUid
            )}/series/${encodeURIComponent(sid)}/instances`,
            {
              credentials: 'include',
              headers: { 'X-Requested-With': 'TeapCare-SPA', Accept: 'application/dicom+json' }
            }
          );
          if (!instancesRes.ok) continue;
          const instances = (await instancesRes.json()) as Array<Record<string, unknown>>;
          let metadataByInstance = new Map<string, Record<string, unknown>>();
          try {
            const metadataRes = await fetch(
              `/api/pacs/dicom-web/studies/${encodeURIComponent(
                targetStudyUid
              )}/series/${encodeURIComponent(sid)}/metadata`,
              {
                credentials: 'include',
                headers: { 'X-Requested-With': 'TeapCare-SPA', Accept: 'application/dicom+json' }
              }
            );
            if (metadataRes.ok) {
              const metadataList = (await metadataRes.json()) as Array<Record<string, unknown>>;
              metadataByInstance = new Map(
                metadataList
                  .map((meta) => {
                    const iid = dicomJsonValue(meta, '00080018');
                    return iid ? ([iid, meta] as const) : null;
                  })
                  .filter((entry): entry is readonly [string, Record<string, unknown>] => Boolean(entry))
              );
            }
          } catch {
            // Sparse QIDO data still renders; physical measurement stays disabled.
          }

          let firstOrientation: number[] | undefined;
          let firstSliceThickness: number | undefined;
          let seriesNumber: number | undefined;
          const imageIds = instances
            .flatMap((instance) => {
              const iid = dicomJsonValue(instance, '00080018');
              if (!iid) return [];
              const meta = metadataByInstance.get(iid) || instance;
              if (!firstOrientation) firstOrientation = dicomJsonNumbers(meta, '00200037');
              if (firstSliceThickness === undefined) {
                firstSliceThickness = dicomJsonNumbers(meta, '00180050')?.[0];
              }
              if (seriesNumber === undefined) {
                seriesNumber = dicomJsonNumbers(meta, '00200011')?.[0];
              }
              const baseImageId = `wadouri:${origin}/api/pacs/wado?requestType=WADO&studyUID=${encodeURIComponent(
                targetStudyUid
              )}&seriesUID=${encodeURIComponent(sid)}&objectUID=${encodeURIComponent(
                iid
              )}&contentType=application%2Fdicom`;
              const frameCount = Math.max(1, dicomJsonNumbers(meta, '00280008')?.[0] ?? 1);
              const imageIdsForInstance =
                frameCount > 1
                  ? Array.from(
                      { length: frameCount },
                      (_, frameIndex) => `${baseImageId}&frame=${frameIndex + 1}`
                    )
                  : [baseImageId];
              const spacing = dicomJsonNumbers(meta, '00280030');
              for (const imageId of imageIdsForInstance) {
                webMetadata.set(imageId, {
                  pixelSpacing: spacing,
                  imagePositionPatient: dicomJsonNumbers(meta, '00200032'),
                  imageOrientationPatient: dicomJsonNumbers(meta, '00200037'),
                  rows: dicomJsonNumbers(meta, '00280010')?.[0],
                  columns: dicomJsonNumbers(meta, '00280011')?.[0],
                  bitsAllocated: dicomJsonNumbers(meta, '00280100')?.[0],
                  photometricInterpretation: dicomJsonValue(meta, '00280004'),
                  sliceThickness: dicomJsonNumbers(meta, '00180050')?.[0]
                });
                if (spacing && spacing.length >= 2 && spacing[0] > 0 && spacing[1] > 0) {
                  try {
                    cornerstone.utilities.calibratedPixelSpacingMetadataProvider.add(imageId, {
                      rowPixelSpacing: spacing[0],
                      columnPixelSpacing: spacing[1],
                      type: cornerstone.Enums.CalibrationTypes.NOT_APPLICABLE
                    });
                  } catch {
                    // Provider may already hold a value.
                  }
                }
              }
              return imageIdsForInstance;
            })
            .filter((id): id is string => Boolean(id));

          if (imageIds.length > 0) {
            loaded.push({
              seriesInstanceUid: sid,
              studyInstanceUid: targetStudyUid,
              description: dicomJsonValue(seriesItem, '0008103E') || 'Series',
              modality: dicomJsonValue(seriesItem, '00080060') || order.modality,
              instanceCount: imageIds.length,
              imageIds,
              seriesNumber: seriesNumber ?? loaded.length + 1,
              sliceThickness: firstSliceThickness,
              orientation: orientationLabel(firstOrientation),
              status: 'available'
            });
          }
        }
        if (loaded.length === 0) throw new Error('PACS returned no renderable instances for this study.');
        applyLoadedSeries(loaded, order.modality);
        setSourceLabel(
          `${sourceName} · ${loaded.length} series · ${loaded.reduce(
            (count, item) => count + item.imageIds.length,
            0
          )} instances`
        );
      } catch (err) {
        setStatus('error');
        setError(err instanceof Error ? err.message : 'Unable to load DICOM from PACS.');
        setSourceLabel('PACS load failed');
      }
    },
    [applyLoadedSeries, order.modality]
  );

  const loadFromPacs = useCallback(async () => {
    if (!order.studyInstanceUid) {
      setStatus('error');
      setError('This order has no StudyInstanceUID. Acquire or ingest a DICOM study first.');
      return;
    }
    await loadStudyFromPacs(order.studyInstanceUid, 'Orthanc PACS');
  }, [loadStudyFromPacs, order.studyInstanceUid]);

  const loadLocalFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      setStatus('loading');
      setError('');
      setLocalNotice('');
      await initializeCornerstone();
      const entries = Array.from(files);
      setLocalProgress({
        active: true,
        total: entries.length,
        processed: 0,
        rejected: 0,
        message: 'Reading local DICOM files…'
      });
      const groups = new Map<
        string,
        {
          studyUid: string;
          description: string;
          modality: string;
          imageIds: string[];
          seriesNumber?: number;
          sliceThickness?: number;
          orientation?: string;
        }
      >();
      let rejected = 0;
      let processed = 0;

      const ingest = async (file: File, displayName: string) => {
        try {
          const buffer = await file.arrayBuffer();
          const dataSet = dicomParser.parseDicom(new Uint8Array(buffer));
          const studyUid = dataSet.string('x0020000d') || order.studyInstanceUid || 'local-study';
          const seriesUid = dataSet.string('x0020000e') || `unknown-series-${displayName}`;
          const description = dataSet.string('x0008103e') || displayName;
          const modality = dataSet.string('x00080060') || order.modality;
          const orientationRaw = dataSet.string('x00200037');
          const orientation = orientationRaw
            ? orientationLabel(orientationRaw.split('\\').map(Number))
            : undefined;
          const sliceThickness = Number(dataSet.floatString('x00180050') || 0) || undefined;
          const seriesNumber = Number(dataSet.intString('x00200011') || 0) || undefined;
          const key = `${studyUid}::${seriesUid}`;
          // fileManager.add() already returns a `dicomfile:` image ID. Prefixing
          // it again produced `wadouri:dicomfile:0`, which the loader tried to
          // fetch over HTTP and rejected as an unrenderable series.
          const baseImageId = dicomImageLoader.wadouri.fileManager.add(file);
          const frameCount = Math.max(1, Number(dataSet.intString('x00280008') || 1));
          const localImageIds =
            frameCount > 1
              ? Array.from({ length: frameCount }, (_, frameIndex) => `${baseImageId}&frame=${frameIndex + 1}`)
              : [baseImageId];
          const pixelSpacing = (dataSet.string('x00280030') || '')
            .split('\\')
            .map(Number);
          const imagePositionPatient = (dataSet.string('x00200032') || '')
            .split('\\')
            .map(Number);
          const imageOrientationPatient = (dataSet.string('x00200037') || '')
            .split('\\')
            .map(Number);
          for (const imageId of localImageIds) {
            webMetadata.set(imageId, {
              pixelSpacing:
                pixelSpacing.length >= 2 && pixelSpacing.every(Number.isFinite)
                  ? pixelSpacing
                  : undefined,
              imagePositionPatient:
                imagePositionPatient.length === 3 && imagePositionPatient.every(Number.isFinite)
                  ? imagePositionPatient
                  : undefined,
              imageOrientationPatient:
                imageOrientationPatient.length === 6 && imageOrientationPatient.every(Number.isFinite)
                  ? imageOrientationPatient
                  : undefined,
              rows: dataSet.uint16('x00280010'),
              columns: dataSet.uint16('x00280011'),
              bitsAllocated: dataSet.uint16('x00280100'),
              photometricInterpretation: dataSet.string('x00280004'),
              sliceThickness
            });
            if (
              pixelSpacing.length >= 2 &&
              pixelSpacing.every(Number.isFinite) &&
              pixelSpacing[0] > 0 &&
              pixelSpacing[1] > 0
            ) {
              try {
                cornerstone.utilities.calibratedPixelSpacingMetadataProvider.add(imageId, {
                  rowPixelSpacing: pixelSpacing[0],
                  columnPixelSpacing: pixelSpacing[1],
                  type: cornerstone.Enums.CalibrationTypes.NOT_APPLICABLE
                });
              } catch {
                // Provider may already hold a value.
              }
            }
          }
          const existing =
            groups.get(key) ||
            ({
              studyUid,
              description,
              modality,
              imageIds: [],
              seriesNumber,
              sliceThickness,
              orientation
            } as const);
          const mutable = groups.get(key) || { ...existing, imageIds: [...existing.imageIds] };
          mutable.imageIds.push(...localImageIds);
          groups.set(key, mutable);
        } catch {
          rejected += 1;
        } finally {
          processed += 1;
          setLocalProgress({
            active: true,
            total: entries.length,
            processed,
            rejected,
            message: `Processed ${processed} of ${entries.length} selected item(s)…`
          });
        }
      };

      for (const file of entries) {
        if (file.size > 512 * 1024 * 1024) {
          rejected += 1;
          processed += 1;
          setLocalProgress({
            active: true,
            total: entries.length,
            processed,
            rejected,
            message: `${file.name} exceeds the 512 MB local import limit and was skipped.`
          });
          continue;
        }
        if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
          try {
            if (file.size > 250 * 1024 * 1024) {
              throw new Error('Archive exceeds the 250 MB local import limit.');
            }
            const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
            const members = Object.entries(archive).filter(([name]) => !name.endsWith('/'));
            if (members.length > 5000) {
              throw new Error('Archive contains too many files.');
            }
            const totalBytes = members.reduce((sum, [, bytes]) => sum + bytes.byteLength, 0);
            if (totalBytes > 1024 * 1024 * 1024) {
              throw new Error('Archive expands beyond the 1 GB safety limit.');
            }
            for (const [name, bytes] of members) {
              if (bytes.byteLength > 512 * 1024 * 1024) {
                rejected += 1;
                continue;
              }
              const memberFile = new File([bytes as BlobPart], name.split('/').pop() || name, {
                type: 'application/dicom'
              });
              await ingest(memberFile, name);
            }
          } catch {
            rejected += 1;
            processed += 1;
            setLocalProgress({
              active: true,
              total: entries.length,
              processed,
              rejected,
              message: `Could not read ${file.name}. It may be corrupt or not a ZIP archive.`
            });
          }
        } else {
          await ingest(file, file.name);
        }
      }

      const loaded: SeriesInfo[] = Array.from(groups.entries()).map(([key, group]) => ({
        seriesInstanceUid: key.split('::')[1] || key,
        studyInstanceUid: group.studyUid,
        description: group.description,
        modality: group.modality,
        instanceCount: group.imageIds.length,
        imageIds: group.imageIds,
        seriesNumber: group.seriesNumber,
        sliceThickness: group.sliceThickness,
        orientation: group.orientation,
        status: 'available'
      }));
      setLocalProgress({
        active: false,
        total: entries.length,
        processed,
        rejected,
        message: ''
      });
      if (loaded.length === 0) {
        setStatus('error');
        setError(
          `No valid DICOM Part 10 files were found${rejected ? ` (${rejected} rejected)` : ''}. Check that the selected files are DICOM images, folders or a ZIP archive of DICOM files.`
        );
        return;
      }
      applyLoadedSeries(loaded, order.modality);
      setSourceLabel(
        `Local files · ${loaded.length} series · ${loaded.reduce(
          (count, item) => count + item.imageIds.length,
          0
        )} instances${rejected ? ` · ${rejected} rejected` : ''}`
      );
      setLocalNotice(
        `Loaded ${loaded.length} series from local media.${rejected ? ` ${rejected} item(s) were not valid DICOM and were skipped.` : ''}`
      );
    },
    [applyLoadedSeries, order.modality, order.studyInstanceUid]
  );

  useEffect(() => {
    setSeries([]);
    setPaneSeries(Array(PANE_COUNT).fill(-1));
    setPaneSlices(Array(PANE_COUNT).fill(0));
    setPaneMeta(Array(PANE_COUNT).fill(null));
    setPaneStatus(Array(PANE_COUNT).fill('idle'));
    setPaneZoom(Array(PANE_COUNT).fill(100));
    setActivePane(0);
    setMaximizedPane(null);
    setStatus('idle');
    setError('');
    setPlaying(false);
    const narrative = splitLegacyCombinedFindings(
      order.findings,
      order.clinicalHistory,
      order.technique
    );
    setDraftFindings(narrative.findings);
    setDraftImpression(order.impression || '');
    setDraftRecommendations(order.recommendations || '');
    setDraftIndication(narrative.clinicalHistory);
    setDraftTechnique(narrative.technique);
    setDraftNotice('');
    setSourceLabel('No source loaded');
    setMeasurementItems(
      (order.measurements || []).map((measurement) => ({
        id: measurement.id,
        persistedId: measurement.id,
        tool: measurement.toolType,
        label: measurement.label,
        value: measurement.valueText,
        unit: measurement.unit
          .replace('mm2', 'mm²')
          .replace('cm2', 'cm²'),
        secondary: measurement.stats
          ? [
              measurement.stats.meanHu !== undefined
                ? `mean ${measurement.stats.meanHu.toFixed(1)} HU`
                : '',
              measurement.stats.sdHu !== undefined
                ? `SD ${measurement.stats.sdHu.toFixed(1)}`
                : ''
            ]
              .filter(Boolean)
              .join(' · ')
          : '',
        seriesDescription: measurement.seriesUid,
        viewport: 'Saved',
        sliceIndex: measurement.sliceIndex,
        calibrated: measurement.unit !== 'ratio',
        points: measurement.points,
        record: measurement
      }))
    );
    setLocalNotice('');
    setLocalProgress(null);
    setPriorMenuOpen(false);
    viewHistoryRef.current = [];
    viewFutureRef.current = [];
  }, [order.id]);

  useEffect(() => {
    if (order.pacsArchived && order.studyInstanceUid) {
      void loadFromPacs();
    }
    return () => {
      for (const element of elementsRef.current) {
        if (!element) continue;
        try {
          cornerstoneTools.utilities.cine.stopClip(element);
        } catch {
          // ignore
        }
      }
      try {
        cornerstoneTools.ToolGroupManager.destroyToolGroup(toolGroupId);
      } catch {
        // ignore
      }
      try {
        engineRef.current?.destroy();
      } catch {
        // ignore
      }
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.id]);

  useEffect(() => {
    const eventTarget = cornerstone.eventTarget;
    const imageIds = series.flatMap((item) => item.imageIds);
    if (imageIds.length === 0) return;

    const findSeriesForAnnotation = (annotation: CornerstoneAnnotationLike) => {
      const referenced =
        annotation.metadata?.referencedImageId || annotation.data?.referencedImageId;
      if (!referenced) return { seriesItem: currentSeries, sliceIndex: paneSlices[activePane] ?? 0 };
      const baseReferenced = referenced.split('&frame=')[0].split('?frame=')[0];
      const exactSeries = series.find((item) => item.imageIds.includes(referenced));
      const seriesItem =
        exactSeries ||
        series.find((item) =>
          item.imageIds.some(
            (id) => id.split('&frame=')[0].split('?frame=')[0] === baseReferenced
          )
        ) ||
        currentSeries;
      const exactIndex = seriesItem?.imageIds.indexOf(referenced) ?? -1;
      const baseIndex =
        exactIndex >= 0
          ? exactIndex
          : seriesItem?.imageIds.findIndex(
              (id) => id.split('&frame=')[0].split('?frame=')[0] === baseReferenced
            ) ?? -1;
      return {
        seriesItem,
        sliceIndex: baseIndex >= 0 ? baseIndex : paneSlices[activePane] ?? 0
      };
    };

    const buildDisplayItem = (annotation: CornerstoneAnnotationLike) => {
      const referenced =
        annotation.metadata?.referencedImageId || annotation.data?.referencedImageId;
      const spacing =
        (referenced ? webMetadata.get(referenced)?.pixelSpacing : undefined) ||
        activeMeta?.pixelSpacing;
      const spacingValid =
        Array.isArray(spacing) && Number(spacing[0]) > 0 && Number(spacing[1]) > 0;
      const extracted = extractAnnotationMeasurement(annotation, spacingValid);
      const { seriesItem, sliceIndex } = findSeriesForAnnotation(annotation);
      const seriesIndex = seriesItem
        ? series.findIndex(
            (item) =>
              item.seriesInstanceUid === seriesItem.seriesInstanceUid &&
              item.studyInstanceUid === seriesItem.studyInstanceUid
          )
        : -1;
      const paneIndex = paneSeries.findIndex((value) => value === seriesIndex);
      return { extracted, seriesItem, seriesIndex, sliceIndex, paneIndex };
    };

    const queuePersist = (annotationUID: string, record: DicomMeasurementRecord) => {
      if (!onUpdateMeasurement) return;
      const existing = persistTimersRef.current.get(annotationUID);
      if (existing) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        persistTimersRef.current.delete(annotationUID);
        onUpdateMeasurement(record);
      }, 350);
      persistTimersRef.current.set(annotationUID, timer);
    };

    const processAnnotation = (
      annotation: CornerstoneAnnotationLike | undefined,
      mode: 'completed' | 'modified'
    ) => {
      if (!annotation || !annotationBelongsToImageIds(annotation, imageIds)) return;
      const annotationUID = annotation.annotationUID;
      if (!annotationUID) return;
      const { extracted, seriesItem, sliceIndex, paneIndex } = buildDisplayItem(annotation);
      const points = annotationPoints(annotation);
      const existing = measurementItemsRef.current.find(
        (entry) => entry.annotationUID === annotationUID
      );

      if (mode === 'modified') {
        if (!existing) return;
        const nextRecord =
          existing.record && existing.persistedId
            ? {
                ...existing.record,
                studyInstanceUid: order.studyInstanceUid,
                seriesUid: seriesItem?.seriesInstanceUid || existing.record.seriesUid,
                sliceIndex,
                toolType: TOOL_TYPE_MAP[extracted.toolName] || existing.record.toolType,
                label: extracted.label,
                valueText: extracted.value,
                unit: saveUnitFromDisplay(extracted.unit),
                points,
                stats: extracted.statsSummary || existing.record.stats
              }
            : existing.record;
        const updated: MeasurementItem = {
          ...existing,
          tool: extracted.toolLabel,
          label: extracted.label,
          value: extracted.value,
          unit: extracted.unit,
          secondary: extracted.secondary,
          seriesDescription: seriesItem?.description || existing.seriesDescription,
          viewport: paneIndex >= 0 ? `VP ${paneIndex + 1}` : existing.viewport,
          sliceIndex,
          calibrated: extracted.calibrated,
          points,
          record: nextRecord
        };
        setMeasurementItems((prev) =>
          prev.map((entry) => (entry.annotationUID === annotationUID ? updated : entry))
        );
        if (nextRecord && existing.persistedId) {
          queuePersist(annotationUID, nextRecord);
        }
        return;
      }

      if (extracted.isTextAnnotation) {
        const item: MeasurementItem = {
          id: annotationUID,
          annotationUID,
          tool: extracted.toolLabel,
          label: extracted.label,
          value: extracted.value,
          unit: '',
          secondary: extracted.secondary,
          seriesDescription: seriesItem?.description || 'Unassigned series',
          viewport: `VP ${(paneIndex >= 0 ? paneIndex : activePane) + 1}`,
          sliceIndex,
          calibrated: true,
          points
        };
        setMeasurementItems((prev) => [
          ...prev.filter((entry) => entry.annotationUID !== annotationUID),
          item
        ]);
        return;
      }

      const baseRecord: Omit<DicomMeasurementRecord, 'id' | 'createdAt'> = {
        studyInstanceUid: order.studyInstanceUid,
        seriesUid: seriesItem?.seriesInstanceUid || '',
        sliceIndex,
        toolType: TOOL_TYPE_MAP[extracted.toolName] || 'length',
        label: extracted.label,
        valueText: extracted.value,
        unit: saveUnitFromDisplay(extracted.unit),
        points,
        stats: extracted.statsSummary,
        author: order.assignedRadiologist || 'Viewer user'
      };
      const saved = onSaveMeasurement ? onSaveMeasurement(baseRecord) : undefined;
      const savedId = typeof saved === 'string' ? saved : undefined;
      const record: DicomMeasurementRecord | undefined =
        onSaveMeasurement || savedId
          ? {
              ...baseRecord,
              id: savedId || annotationUID,
              createdAt: new Date().toISOString()
            }
          : undefined;
      const item: MeasurementItem = {
        id: savedId || annotationUID,
        persistedId: savedId,
        annotationUID,
        tool: extracted.toolLabel,
        label: extracted.label,
        value: extracted.value,
        unit: extracted.unit,
        secondary: extracted.secondary,
        seriesDescription: seriesItem?.description || 'Unassigned series',
        viewport: `VP ${(paneIndex >= 0 ? paneIndex : activePane) + 1}`,
        sliceIndex,
        calibrated: extracted.calibrated,
        points,
        record
      };
      setMeasurementItems((prev) => [
        ...prev.filter((entry) => entry.annotationUID !== annotationUID),
        item
      ]);
    };

    const onCompleted = (event: Event) => {
      const detail = (event as CustomEvent).detail as { annotation?: CornerstoneAnnotationLike };
      processAnnotation(detail?.annotation, 'completed');
    };
    const onModified = (event: Event) => {
      const detail = (event as CustomEvent).detail as { annotation?: CornerstoneAnnotationLike };
      processAnnotation(detail?.annotation, 'modified');
    };
    const onRemoved = (event: Event) => {
      const detail = (event as CustomEvent).detail as { annotation?: CornerstoneAnnotationLike };
      const annotation = detail?.annotation;
      if (!annotation || !annotationBelongsToImageIds(annotation, imageIds)) return;
      const annotationUID = annotation.annotationUID;
      if (!annotationUID) return;
      const existing = measurementItemsRef.current.find(
        (entry) => entry.annotationUID === annotationUID
      );
      const timer = persistTimersRef.current.get(annotationUID);
      if (timer) {
        window.clearTimeout(timer);
        persistTimersRef.current.delete(annotationUID);
      }
      if (existing?.persistedId && onDeleteMeasurement) {
        onDeleteMeasurement(existing.persistedId);
      }
      setMeasurementItems((prev) => prev.filter((entry) => entry.annotationUID !== annotationUID));
    };

    eventTarget.addEventListener(cornerstoneTools.Enums.Events.ANNOTATION_COMPLETED, onCompleted);
    eventTarget.addEventListener(cornerstoneTools.Enums.Events.ANNOTATION_MODIFIED, onModified);
    eventTarget.addEventListener(cornerstoneTools.Enums.Events.ANNOTATION_REMOVED, onRemoved);
    return () => {
      eventTarget.removeEventListener(cornerstoneTools.Enums.Events.ANNOTATION_COMPLETED, onCompleted);
      eventTarget.removeEventListener(cornerstoneTools.Enums.Events.ANNOTATION_MODIFIED, onModified);
      eventTarget.removeEventListener(cornerstoneTools.Enums.Events.ANNOTATION_REMOVED, onRemoved);
    };
  }, [
    activeMeta?.pixelSpacing,
    activePane,
    currentSeries,
    onDeleteMeasurement,
    onSaveMeasurement,
    onUpdateMeasurement,
    order.assignedRadiologist,
    order.studyInstanceUid,
    paneSeries,
    paneSlices,
    series
  ]);

  useEffect(
    () => () => {
      for (const timer of persistTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      persistTimersRef.current.clear();
    },
    []
  );
  // Keep the pane overlays in sync with wheel scrolling and camera changes.
  useEffect(() => {
    const cleanups: Array<() => void> = [];
    for (let pane = 0; pane < visiblePaneCount; pane += 1) {
      const element = elementsRef.current[pane];
      if (!element) continue;
      const onStack = () => {
        try {
          const vp = engineRef.current?.getViewport(viewportIds[pane]) as
            | cornerstone.Types.IStackViewport
            | undefined;
          if (!vp) return;
          const index = vp.getCurrentImageIdIndex();
          setPaneSlices((prev) => {
            const next = [...prev];
            next[pane] = index;
            return next;
          });
          if (syncScrollRef.current && !syncInProgressRef.current) {
            syncInProgressRef.current = true;
            for (let otherPane = 0; otherPane < visiblePaneCount; otherPane += 1) {
              if (otherPane === pane) continue;
              const otherSeriesIndex = paneSeries[otherPane];
              const otherSeries = otherSeriesIndex >= 0 ? series[otherSeriesIndex] : undefined;
              if (!otherSeries) continue;
              try {
                const otherViewport = engineRef.current?.getViewport(viewportIds[otherPane]) as
                  | cornerstone.Types.IStackViewport
                  | undefined;
                const target = Math.max(0, Math.min(otherSeries.imageIds.length - 1, index));
                if (otherViewport && otherViewport.getCurrentImageIdIndex() !== target) {
                  void otherViewport.setImageIdIndex(target);
                }
              } catch {
                // Ignore panes that are not ready.
              }
            }
            window.setTimeout(() => {
              syncInProgressRef.current = false;
            }, 80);
          }
          const zoom = (vp as unknown as { getZoom?: () => number }).getZoom?.();
          if (typeof zoom === 'number' && Number.isFinite(zoom)) {
            setPaneZoom((prev) => {
              const next = [...prev];
              next[pane] = Math.round(zoom * 100);
              return next;
            });
          }
          const imageId = vp.getCurrentImageId();
          if (imageId) void loadMetadata(imageId, pane);
        } catch {
          // Viewport may be mid-teardown.
        }
      };
      const onCamera = () => {
        try {
          const vp = engineRef.current?.getViewport(viewportIds[pane]) as
            | cornerstone.Types.IStackViewport
            | undefined;
          const zoom = (vp as unknown as { getZoom?: () => number } | undefined)?.getZoom?.();
          if (typeof zoom === 'number' && Number.isFinite(zoom)) {
            setPaneZoom((prev) => {
              const next = [...prev];
              next[pane] = Math.round(zoom * 100);
              return next;
            });
          }
        } catch {
          // ignore
        }
      };
      const onVoi = (event: Event) => {
        const detail = (event as CustomEvent).detail as {
          range?: { lower?: number; upper?: number };
        };
        const lower = detail?.range?.lower;
        const upper = detail?.range?.upper;
        if (typeof lower !== 'number' || typeof upper !== 'number') return;
        const center = (lower + upper) / 2;
        const width = Math.max(1, upper - lower);
        setPaneMeta((prev) => {
          const next = [...prev];
          const current = next[pane];
          next[pane] = {
            ...(current || {}),
            windowCenter: center,
            windowWidth: width
          };
          return next;
        });
      };
      const onClipStopped = () => setPlaying(false);
      element.addEventListener(cornerstone.Enums.Events.STACK_NEW_IMAGE, onStack as EventListener);
      element.addEventListener(cornerstone.Enums.Events.CAMERA_MODIFIED, onCamera as EventListener);
      element.addEventListener(cornerstone.Enums.Events.VOI_MODIFIED, onVoi as EventListener);
      element.addEventListener(
        cornerstoneTools.utilities.cine.Events.CLIP_STOPPED,
        onClipStopped as EventListener
      );
      cleanups.push(() => {
        element.removeEventListener(cornerstone.Enums.Events.STACK_NEW_IMAGE, onStack as EventListener);
        element.removeEventListener(cornerstone.Enums.Events.CAMERA_MODIFIED, onCamera as EventListener);
        element.removeEventListener(cornerstone.Enums.Events.VOI_MODIFIED, onVoi as EventListener);
        element.removeEventListener(
          cornerstoneTools.utilities.cine.Events.CLIP_STOPPED,
          onClipStopped as EventListener
        );
      });
    }
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [visiblePaneCount, viewportIds, loadMetadata, series, paneSeries]);

  const activeViewport = () => {
    try {
      return engineRef.current?.getViewport(viewportIds[activePane]) as
        | cornerstone.Types.IStackViewport
        | undefined;
    } catch {
      return undefined;
    }
  };

  const setTool = (toolName: string, _requiresCalibration = false, label = '') => {
    // Tools remain usable when pixel spacing is absent; Cornerstone reports
    // those measurements in pixels and the viewer labels them as uncalibrated.
    setError('');
    setActiveTool(label || annotationToolLabel(toolName));
    const toolGroup = cornerstoneTools.ToolGroupManager.getToolGroup(toolGroupId);
    if (!toolGroup) return;
    const toolNames = [
      cornerstoneTools.WindowLevelTool.toolName,
      cornerstoneTools.PanTool.toolName,
      cornerstoneTools.ZoomTool.toolName,
      cornerstoneTools.StackScrollTool.toolName,
      cornerstoneTools.LengthTool.toolName,
      cornerstoneTools.AngleTool.toolName,
      cornerstoneTools.CobbAngleTool.toolName,
      cornerstoneTools.EllipticalROITool.toolName,
      cornerstoneTools.RectangleROITool.toolName,
      cornerstoneTools.ProbeTool.toolName,
      cornerstoneTools.ArrowAnnotateTool.toolName,
      cornerstoneTools.LabelTool.toolName
    ];
    for (const name of toolNames) {
      try {
        toolGroup.setToolPassive(name);
      } catch {
        // Tool may not be registered on this viewport.
      }
    }
    const primary = [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Primary }];
    const wheel = [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Wheel }];
    if (toolName === cornerstoneTools.PanTool.toolName) {
      toolGroup.setToolActive(toolName, {
        bindings: [
          ...primary,
          { mouseButton: cornerstoneTools.Enums.MouseBindings.Auxiliary }
        ]
      });
    } else if (toolName === cornerstoneTools.ZoomTool.toolName) {
      toolGroup.setToolActive(toolName, {
        bindings: [
          ...primary,
          { mouseButton: cornerstoneTools.Enums.MouseBindings.Secondary }
        ]
      });
    } else if (toolName !== cornerstoneTools.StackScrollTool.toolName) {
      toolGroup.setToolActive(toolName, { bindings: primary });
    }
    if (
      toolName !== cornerstoneTools.PanTool.toolName &&
      toolName !== cornerstoneTools.StackScrollTool.toolName
    ) {
      toolGroup.setToolActive(cornerstoneTools.PanTool.toolName, {
        bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Auxiliary }]
      });
    }
    if (
      toolName !== cornerstoneTools.ZoomTool.toolName &&
      toolName !== cornerstoneTools.StackScrollTool.toolName
    ) {
      toolGroup.setToolActive(cornerstoneTools.ZoomTool.toolName, {
        bindings: [{ mouseButton: cornerstoneTools.Enums.MouseBindings.Secondary }]
      });
    }
    toolGroup.setToolActive(cornerstoneTools.StackScrollTool.toolName, {
      bindings: wheel
    });
  };

  const changeSlice = async (next: number) => {
    const vp = activeViewport();
    const seriesForPane = paneSeries[activePane] >= 0 ? series[paneSeries[activePane]] : undefined;
    if (!vp || !seriesForPane) return;
    const target = Math.max(0, Math.min(seriesForPane.imageIds.length - 1, next));
    await vp.setImageIdIndex(target);
    setPaneSlices((prev) => {
      const copy = [...prev];
      copy[activePane] = target;
      return copy;
    });
    const imageId = seriesForPane.imageIds[target];
    if (imageId) {
      await loadMetadata(imageId, activePane);
    }
    vp.render();
  };

  const setPreset = (center: number, width: number) => {
    const vp = activeViewport();
    if (!vp) return;
    pushViewHistory();
    const lower = center - width / 2;
    const upper = center + width / 2;
    try {
      vp.setProperties({ voiRange: { lower, upper } });
      vp.render();
      setPaneMeta((prev) => {
        const next = [...prev];
        next[activePane] = {
          ...(next[activePane] || {}),
          windowCenter: center,
          windowWidth: width
        };
        return next;
      });
    } catch {
      // Viewport may not be enabled yet.
    }
  };

  const applyPresetButton = (preset: {
    label: string;
    center: number;
    width: number;
    relative: boolean;
    factor?: number;
  }) => {
    const baseCenter = activeMeta?.windowCenter ?? 0;
    const baseWidth =
      activeMeta?.windowWidth ??
      Math.max(1, Math.abs(activeMeta?.windowCenter ?? 1) * 2 || 400);
    if (preset.relative) {
      const nextWidth = Math.max(1, (preset.width || baseWidth) * (preset.factor || 1));
      setPreset(baseCenter + preset.center, nextWidth);
    } else {
      setPreset(preset.center, preset.width);
    }
  };

  const setZoomPercent = (percent: number) => {
    const vp = activeViewport();
    if (!vp) return;
    pushViewHistory();
    const internal = vp as unknown as { setZoom?: (zoom: number) => void };
    if (typeof internal.setZoom === 'function') {
      internal.setZoom(percent / 100);
      vp.render();
    } else {
      vp.resetCamera();
      vp.render();
    }
  };

  const captureViewState = (paneOverride?: number) => {
    const pane = paneOverride ?? activePane;
    let vp: cornerstone.Types.IStackViewport | undefined;
    try {
      vp = engineRef.current?.getViewport(viewportIds[pane]) as
        | cornerstone.Types.IStackViewport
        | undefined;
    } catch {
      vp = undefined;
    }
    if (!vp) return null;
    const internal = vp as unknown as {
      getRotation?: () => number;
      getZoom?: () => number;
      getCamera?: () => {
        flipHorizontal?: boolean;
        flipVertical?: boolean;
        [key: string]: unknown;
      };
    };
    const camera = internal.getCamera?.();
    return {
      pane,
      rotation: internal.getRotation?.() || 0,
      flip: {
        flipHorizontal: Boolean(camera?.flipHorizontal),
        flipVertical: Boolean(camera?.flipVertical)
      },
      zoom: internal.getZoom?.() || 1,
      camera
    };
  };

  const restoreViewState = (snapshot: Record<string, unknown>) => {
    const vp = engineRef.current?.getViewport(viewportIds[Number(snapshot.pane) || 0]) as
      | cornerstone.Types.IStackViewport
      | undefined;
    if (!vp) return;
    const internal = vp as unknown as {
      setRotation?: (value: number) => void;
      setZoom?: (value: number) => void;
      setCamera?: (camera: Record<string, unknown>) => void;
    };
    internal.setRotation?.(Number(snapshot.rotation) || 0);
    const flipState = (snapshot.flip || {}) as {
      flipHorizontal?: boolean;
      flipVertical?: boolean;
    };
    internal.setCamera?.({
      flipHorizontal: Boolean(flipState.flipHorizontal),
      flipVertical: Boolean(flipState.flipVertical)
    });
    if (snapshot.camera && typeof snapshot.camera === 'object') {
      internal.setCamera?.(snapshot.camera as Record<string, unknown>);
    } else {
      internal.setZoom?.(Number(snapshot.zoom) || 1);
    }
    vp.render();
    setActivePane(Number(snapshot.pane) || 0);
  };

  const pushViewHistory = (paneOverride?: number) => {
    const snapshot = captureViewState(paneOverride);
    if (!snapshot) return;
    viewHistoryRef.current.push(snapshot as Record<string, unknown>);
    if (viewHistoryRef.current.length > 30) viewHistoryRef.current.shift();
    viewFutureRef.current = [];
  };

  const undoView = () => {
    const previous = viewHistoryRef.current.pop();
    if (!previous) return;
    const current = captureViewState();
    if (current) viewFutureRef.current.push(current as Record<string, unknown>);
    restoreViewState(previous);
  };

  const redoView = () => {
    const next = viewFutureRef.current.pop();
    if (!next) return;
    const current = captureViewState();
    if (current) viewHistoryRef.current.push(current as Record<string, unknown>);
    restoreViewState(next);
  };

  const resetCamera = () => {
    pushViewHistory();
    const vp = activeViewport();
    if (!vp) return;
    const internal = vp as unknown as {
      setRotation?: (value: number) => void;
      setCamera?: (camera: { flipHorizontal: boolean; flipVertical: boolean }) => void;
    };
    try {
      internal.setRotation?.(0);
      internal.setCamera?.({ flipHorizontal: false, flipVertical: false });
      vp.resetCamera({ resetPan: true, resetZoom: true, resetAspectRatio: true });
      vp.render();
    } catch {
      // Viewport may not be ready.
    }
  };

  const exportViewportScreenshot = () => {
    const element = elementsRef.current[activePane];
    if (!element) return;
    const canvases = Array.from(element.querySelectorAll('canvas'));
    const canvas = canvases.find((item) => item.width > 0 && item.height > 0);
    if (!canvas) {
      setError('No rendered image is available to export yet.');
      return;
    }
    try {
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${order.accessionNumber || 'dicom'}-vp${activePane + 1}.png`;
      link.click();
    } catch {
      setError('The browser blocked the screenshot export.');
    }
  };

  const deleteMeasurementItem = (item: MeasurementItem) => {
    if (item.annotationUID) {
      const annotationUID = item.annotationUID;
      try {
        cornerstoneTools.annotation.state.removeAnnotation(annotationUID);
      } catch {
        // The annotation may already have been removed.
      }
      const stillExists = Boolean(
        cornerstoneTools.annotation.state.getAnnotation?.(annotationUID)
      );
      if (!stillExists) {
        setMeasurementItems((prev) =>
          prev.filter((entry) => entry.annotationUID !== annotationUID)
        );
      }
      return;
    }
    setMeasurementItems((prev) => prev.filter((entry) => entry.id !== item.id));
    if (item.persistedId || item.id) {
      onDeleteMeasurement?.(item.persistedId || item.id);
    }
  };

  const updateMeasurementLabel = (item: MeasurementItem, label: string) => {
    setMeasurementItems((prev) =>
      prev.map((entry) => {
        if (entry.id !== item.id) return entry;
        const nextRecord =
          entry.record && entry.persistedId
            ? { ...entry.record, label }
            : entry.record;
        return {
          ...entry,
          label,
          ...(entry.annotationUID && /Arrow|Label|Text/i.test(entry.tool)
            ? { value: label }
            : {}),
          record: nextRecord
        };
      })
    );
    if (item.annotationUID) {
      const annotation = cornerstoneTools.annotation.state.getAnnotation?.(
        item.annotationUID
      ) as { data?: { label?: string } } | undefined;
      if (annotation?.data) {
        annotation.data.label = label;
        try {
          cornerstoneTools.utilities.triggerAnnotationRenderForViewportIds(
            viewportIds.slice(0, visiblePaneCount)
          );
        } catch {
          // Annotation render will refresh on the next interaction.
        }
      }
    }
    if (item.record && item.persistedId && onUpdateMeasurement) {
      const nextRecord = { ...item.record, label };
      const timerKey = item.annotationUID || item.persistedId;
      const existingTimer = persistTimersRef.current.get(timerKey);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timer = window.setTimeout(() => {
        persistTimersRef.current.delete(timerKey);
        onUpdateMeasurement(nextRecord);
      }, 350);
      persistTimersRef.current.set(timerKey, timer);
    }
  };

  const toggleCine = () => {
    const element = elementsRef.current[activePane];
    if (!element) return;
    try {
      if (playing) {
        cornerstoneTools.utilities.cine.stopClip(element);
        setPlaying(false);
      } else {
        if (!currentSeries || currentSeries.imageIds.length < 2) {
          setError('Cine playback requires a series with at least two images.');
          return;
        }
        setError('');
        cornerstoneTools.utilities.cine.playClip(element, {
          framesPerSecond: 10,
          loop: true,
          dynamicCineEnabled: false
        });
        setPlaying(true);
      }
    } catch (err) {
      setPlaying(false);
      setError(err instanceof Error ? err.message : 'Cine playback could not be started.');
    }
  };

  const rotate = (degrees: number) => {
    const vp = activeViewport();
    if (!vp) return;
    pushViewHistory();
    const internal = vp as unknown as {
      setRotation?: (r: number) => void;
      getRotation?: () => number;
    };
    if (typeof internal.setRotation === 'function') {
      internal.setRotation(((internal.getRotation?.() || 0) + degrees) % 360);
      vp.render();
    }
  };

  const flip = (horizontal: boolean) => {
    const vp = activeViewport();
    if (!vp) return;
    pushViewHistory();
    const internal = vp as unknown as {
      getCamera?: () => {
        flipHorizontal?: boolean;
        flipVertical?: boolean;
        [key: string]: unknown;
      };
      setCamera?: (camera: Record<string, unknown>) => void;
    };
    const camera = internal.getCamera?.() || {};
    const nextHorizontal = horizontal
      ? !Boolean(camera.flipHorizontal)
      : Boolean(camera.flipHorizontal);
    const nextVertical = horizontal
      ? Boolean(camera.flipVertical)
      : !Boolean(camera.flipVertical);
    try {
      if (typeof internal.setCamera === 'function') {
        internal.setCamera({ flipHorizontal: nextHorizontal, flipVertical: nextVertical });
      } else if (typeof (vp as unknown as { flip?: (opts: Record<string, boolean>) => void }).flip === 'function') {
        (vp as unknown as { flip: (opts: Record<string, boolean>) => void }).flip(
          horizontal ? { flipHorizontal: true } : { flipVertical: true }
        );
      }
      vp.render();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to flip the viewport.');
    }
  };

  const measurementsText = () => {
    if (measurementItems.length > 0) {
      return measurementItems.map(
        (item) =>
          `${item.tool}${item.label && item.label !== item.tool ? ` (${item.label})` : ''}: ${
            item.value
          }${item.unit ? ` ${item.unit}` : ''}${item.secondary ? ` (${item.secondary})` : ''} - ${
            item.seriesDescription
          } - ${item.viewport} - slice ${item.sliceIndex + 1}${
            item.calibrated ? '' : ' - uncalibrated'
          }`
      );
    }
    try {
      const imageIds = series.flatMap((item) => item.imageIds);
      const annotations = cornerstoneTools.annotation.state.getAllAnnotations() as unknown as CornerstoneAnnotationLike[];
      return annotations
        .filter((annotation) => annotationBelongsToImageIds(annotation, imageIds))
        .map((annotation) => {
          const extracted = extractAnnotationMeasurement(
            annotation,
            Boolean(
              activeMeta?.pixelSpacing &&
                activeMeta.pixelSpacing[0] > 0 &&
                activeMeta.pixelSpacing[1] > 0
            )
          );
          return `${extracted.toolLabel}${
            extracted.label && extracted.label !== extracted.toolLabel
              ? ` (${extracted.label})`
              : ''
          }: ${extracted.value}${extracted.unit ? ` ${extracted.unit}` : ''}`;
        });
    } catch {
      return [];
    }
  };

  const attachMeasurements = () => {
    if (order.status === 'verified') {
      setError('This report is signed and locked. Use the structured report amendment workflow to add content.');
      return;
    }
    const lines = measurementsText();
    if (lines.length === 0) {
      setError('No measurements have been created yet.');
      return;
    }
    const block = `MEASUREMENTS\n${lines.join('\n')}`;
    setDraftFindings((prev) => appendTextToRichText(prev, block));
    onSendToReport?.(block);
    setReportTab('report');
    setShowReportPanel(true);
    setDraftNotice('Measurements appended to the draft findings.');
  };

  const saveDraft = () => {
    if (order.status === 'verified') {
      setDraftNotice(
        'This report is signed and locked. Use the structured report amendment workflow to change it.'
      );
      return;
    }
    // Each narrative section is stored in its own field. Never merge the
    // indication or technique into findings: that was the cause of clinical
    // indication text appearing under "Findings" on printed reports.
    onSaveDraftReport?.(draftFindings, draftImpression, draftRecommendations, {
      clinicalIndication: draftIndication,
      technique: draftTechnique
    });
    setDraftNotice('Draft saved to this study. Continue reviewing — nothing has been signed.');
  };

  const runPacsSearch = async () => {
    setPacsSearchBusy(true);
    setPacsSearchError('');
    setPacsSelectedStudy(null);
    setPacsSeriesPreview([]);
    try {
      const params = new URLSearchParams();
      if (pacsPatientQuery.trim()) params.set('PatientName', pacsPatientQuery.trim());
      if (pacsPatientIdQuery.trim()) params.set('PatientID', pacsPatientIdQuery.trim());
      if (pacsAccessionQuery.trim()) params.set('AccessionNumber', pacsAccessionQuery.trim());
      if (pacsModalityQuery.trim()) {
        params.set('Modality', pacsModalityQuery.trim());
        params.set('ModalitiesInStudy', pacsModalityQuery.trim());
      }
      if (pacsDescriptionQuery.trim()) params.set('StudyDescription', pacsDescriptionQuery.trim());
      if (pacsDateFrom || pacsDateTo) {
        params.set('StudyDate', `${pacsDateFrom.replace(/-/g, '') || ''}-${pacsDateTo.replace(/-/g, '') || ''}`);
      }
      params.set('limit', '100');
      params.set(
        'includefield',
        '00080020,00080030,00080050,00080060,00080061,00081030,00100010,00100020,0020000D'
      );
      const res = await fetch(`/api/pacs/dicom-web/studies?${params.toString()}`, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'TeapCare-SPA', Accept: 'application/dicom+json' }
      });
      const payload = await res.json().catch(() => []);
      if (!res.ok) {
        throw new Error(
          (payload as { error?: string })?.error ||
            'PACS study search failed. Check the PACS connection and permissions.'
        );
      }
      const rows = Array.isArray(payload) ? payload : [];
      const parsed: PacsStudyResult[] = rows
        .map((row: Record<string, unknown>) => ({
          studyUid: dicomJsonValue(row, '0020000D') || '',
          patientName: studyMetadataValue(dicomJsonValue(row, '00100010')),
          patientId: studyMetadataValue(dicomJsonValue(row, '00100020')),
          studyDate: studyDateLabel(dicomJsonValue(row, '00080020')),
          studyTime: dicomJsonValue(row, '00080030'),
          modality: dicomJsonValue(row, '00080061') || dicomJsonValue(row, '00080060') || '',
          accessionNumber: dicomJsonValue(row, '00080050') || '—',
          description: dicomJsonValue(row, '00081030') || 'Imaging study'
        }))
        .filter((study: PacsStudyResult) => Boolean(study.studyUid));
      setPacsResults(parsed);
      if (parsed.length === 0) {
        setPacsSearchError('No studies matched the search criteria.');
      }
    } catch (err) {
      setPacsSearchError(
        err instanceof Error ? err.message : 'Unable to search the PACS study archive.'
      );
    } finally {
      setPacsSearchBusy(false);
    }
  };

  const selectPacsStudy = async (study: PacsStudyResult) => {
    setPacsSelectedStudy(study);
    setPacsSeriesPreview([]);
    try {
      const res = await fetch(
        `/api/pacs/dicom-web/studies/${encodeURIComponent(study.studyUid)}/series`,
        {
          credentials: 'include',
          headers: { 'X-Requested-With': 'TeapCare-SPA', Accept: 'application/dicom+json' }
        }
      );
      if (!res.ok) return;
      const rows = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
      setPacsSeriesPreview(
        rows.map((row, index) => ({
          seriesInstanceUid: dicomJsonValue(row, '0020000E') || `series-${index}`,
          studyInstanceUid: study.studyUid,
          description: dicomJsonValue(row, '0008103E') || `Series ${index + 1}`,
          modality: dicomJsonValue(row, '00080060') || study.modality,
          instanceCount: dicomJsonNumbers(row, '00201209')?.[0] || 0,
          imageIds: [],
          seriesNumber: dicomJsonNumbers(row, '00200011')?.[0] || index + 1,
          status: 'available'
        }))
      );
    } catch {
      // Preview is optional; loading the study still uses the series endpoint.
    }
  };

  const loadSelectedPacsStudy = async () => {
    if (!pacsSelectedStudy) return;
    setPacsModalOpen(false);
    await loadStudyFromPacs(
      pacsSelectedStudy.studyUid,
      `PACS ${pacsSelectedStudy.accessionNumber}`
    );
  };

  const loadPriorStudy = async (prior: PriorStudySummary) => {
    setPriorMenuOpen(false);
    if (!prior.studyInstanceUid) {
      setError('This prior study has no StudyInstanceUID and cannot be retrieved from PACS.');
      return;
    }
    await loadStudyFromPacs(
      prior.studyInstanceUid,
      `Prior ${prior.accessionNumber}`
    );
  };

  const paneSeriesLabel = (index: number) => {
    const seriesIndex = paneSeries[index];
    if (seriesIndex < 0 || !series[seriesIndex]) return 'Assign a series';
    return series[seriesIndex].description;
  };

  const dateLabel = studyDateLabel(activeMeta?.studyDate || order.scheduledDate);
  const patientLabel = (activeMeta?.patientName || patientName || 'Patient')
    .replace(/\^/g, ' ')
    .trim();
  const patientIdLabel = activeMeta?.patientId || patientMrn || order.patientId || '—';

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const modifier = event.ctrlKey || event.metaKey;
      if (modifier && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoView();
        else undoView();
        return;
      }
      if (modifier && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redoView();
        return;
      }
      switch (event.key) {
        case '1':
          changeLayout('1x1');
          break;
        case '2':
          changeLayout('1x2');
          break;
        case '4':
          changeLayout('2x2');
          break;
        case '6':
          changeLayout('2x3');
          break;
        case '9':
          changeLayout('3x3');
          break;
        case 'ArrowLeft':
          event.preventDefault();
          void changeSlice(paneSlices[activePane] - 1);
          break;
        case 'ArrowRight':
          event.preventDefault();
          void changeSlice(paneSlices[activePane] + 1);
          break;
        case ' ':
          event.preventDefault();
          toggleCine();
          break;
        case 'Escape':
          if (pacsModalOpen) setPacsModalOpen(false);
          else if (maximizedPane !== null) setMaximizedPane(null);
          else if (priorMenuOpen) setPriorMenuOpen(false);
          break;
        case 'm':
        case 'M':
          toggleMaximize(activePane);
          break;
        case 'r':
        case 'R':
          resetCamera();
          break;
        case 'f':
        case 'F':
          resetCamera();
          break;
        case 'w':
        case 'W':
          setTool(
            cornerstoneTools.WindowLevelTool.toolName,
            false,
            'Window/Level'
          );
          break;
        case 'p':
        case 'P':
          setTool(cornerstoneTools.PanTool.toolName, false, 'Pan');
          break;
        case 'z':
        case 'Z':
          setTool(cornerstoneTools.ZoomTool.toolName, false, 'Zoom');
          break;
        case 'l':
        case 'L':
          setTool(cornerstoneTools.LengthTool.toolName, true, 'Distance');
          break;
        case 'a':
        case 'A':
          setTool(cornerstoneTools.AngleTool.toolName, false, 'Angle');
          break;
        default:
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activePane,
    changeLayout,
    maximizedPane,
    pacsModalOpen,
    paneSlices,
    priorMenuOpen,
    redoView,
    resetCamera,
    setTool,
    toggleCine,
    toggleMaximize,
    undoView
  ]);

  return (
    <div className="dicom-workstation overflow-hidden rounded-2xl border border-slate-800 bg-black text-slate-100 shadow-2xl">
      {/* Workstation top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-black px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300 ring-1 ring-teal-400/40">
            <ScanLine className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-extrabold tracking-tight">Focus Medical Diagnostics Radiology</div>
            <div className="truncate text-[10px] uppercase tracking-[0.18em] text-slate-500">
              Diagnostic Workstation
            </div>
          </div>
        </div>

        <div className="order-3 flex w-full flex-wrap items-center justify-center gap-1.5 sm:order-none sm:w-auto">
          <button
            type="button"
            disabled={priorStudies.length === 0}
            onClick={() => {
              setShowLeftPanel(true);
              setPriorMenuOpen((value) => !value);
            }}
            title={
              priorStudies.length > 0
                ? `${priorStudies.length} prior study shortcut(s) available`
                : 'No prior study is linked to this order yet.'
            }
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
              priorStudies.length > 0
                ? 'border-slate-700 text-slate-300 hover:border-teal-500 hover:text-white'
                : 'border-slate-800 text-slate-500'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> Prior Comparison
            {priorStudies.length > 0 && (
              <span className="rounded-full bg-teal-500/20 px-1 text-[9px] text-teal-200">
                {priorStudies.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowReportPanel(true);
              setReportTab('report');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
              showReportPanel && reportTab === 'report'
                ? 'border-teal-500/50 bg-teal-500/15 text-teal-200'
                : 'border-slate-800 text-slate-300 hover:bg-white/5'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> Review Report
          </button>
          <button
            type="button"
            onClick={() => {
              setShowReportPanel(true);
              setReportTab('info');
            }}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold ${
              showReportPanel && reportTab === 'info'
                ? 'border-teal-500/50 bg-teal-500/15 text-teal-200'
                : 'border-slate-800 text-slate-300 hover:bg-white/5'
            }`}
          >
            <Settings className="h-3.5 w-3.5" /> Viewer Settings
          </button>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowViewerAlerts((visible) => !visible)}
              className={`relative rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-white ${
                showViewerAlerts ? 'bg-white/10 text-white' : ''
              }`}
              title="Study notifications"
              aria-label="Study notifications"
              aria-expanded={showViewerAlerts}
              aria-controls="viewer-study-alerts"
            >
              <Bell className="h-4 w-4" />
              {(order.isCriticalFinding || order.status !== 'verified') && (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400 ring-2 ring-slate-950" />
              )}
            </button>
            {showViewerAlerts && (
              <div
                id="viewer-study-alerts"
                role="status"
                className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-slate-700 bg-slate-900 p-3 text-left shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
                    Study notifications
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowViewerAlerts(false)}
                    className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
                    aria-label="Close study notifications"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <div className="mt-2 space-y-2 text-[11px]">
                  {order.isCriticalFinding && (
                    <div className="flex items-start gap-2 text-rose-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>Critical finding flagged. Ensure the referring clinician has been notified.</span>
                    </div>
                  )}
                  {order.status !== 'verified' && (
                    <div className="flex items-start gap-2 text-amber-200">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        Report is {order.status.replace('_', ' ')}. Verification is still required before release.
                      </span>
                    </div>
                  )}
                  {priorStudies.length > 0 && (
                    <div className="flex items-start gap-2 text-slate-300">
                      <History className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {priorStudies.length} prior stud{priorStudies.length === 1 ? 'y' : 'ies'} available for
                        comparison.
                      </span>
                    </div>
                  )}
                  {!order.isCriticalFinding && order.status === 'verified' && priorStudies.length === 0 && (
                    <div className="flex items-start gap-2 text-emerald-200">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>No outstanding study notifications.</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-700 text-[11px] font-bold text-slate-100">
              {initials(order.assignedRadiologist)}
            </div>
            <div className="leading-tight">
              <div className="max-w-[150px] truncate text-[11px] font-bold text-slate-200">
                {order.assignedRadiologist || 'Reading Radiologist'}
              </div>
              <div className="text-[10px] text-slate-500">Radiologist</div>
            </div>
          </div>
        </div>
      </div>

      {/* Clinical validation strip */}
      <div className="flex items-start gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-[10px] leading-relaxed text-amber-100">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Facility acceptance testing is still required before this workstation is used as the
          primary diagnostic display. Measurements are in millimetres only when DICOM pixel spacing
          is valid.
        </span>
      </div>

      <div
        className={`grid min-h-[680px] grid-cols-1 bg-black ${
          showReportPanel
            ? showLeftPanel
              ? 'xl:grid-cols-[280px_minmax(0,1fr)_380px]'
              : 'xl:grid-cols-[44px_minmax(0,1fr)_380px]'
            : showLeftPanel
            ? 'xl:grid-cols-[280px_minmax(0,1fr)]'
            : 'xl:grid-cols-[44px_minmax(0,1fr)]'
        }`}
      >
        {/* Study info + series navigator rail */}
        <aside className="border-b border-slate-800 bg-black xl:border-b-0 xl:border-r">
          {!showLeftPanel ? (
            <div className="flex h-full min-h-[64px] flex-col items-center gap-2 px-1.5 py-2">
              <button
                type="button"
                onClick={() => setShowLeftPanel(true)}
                title="Expand study and series panel"
                className="rounded-md border border-slate-800 p-1.5 text-slate-300 hover:border-teal-500 hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
              <span className="text-[8px] font-bold uppercase tracking-[0.18em] text-slate-600 [writing-mode:vertical-rl]">
                Study
              </span>
              <span className="text-[8px] font-bold uppercase tracking-[0.18em] text-slate-600 [writing-mode:vertical-rl]">
                Series
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
                <div>
                  <h2 className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-300">
                    Study Info
                  </h2>
                  <p className="text-[9px] text-slate-600">Quick patient and study identification</p>
                </div>
                <div className="flex items-center gap-1">
                  {priorStudies.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPriorMenuOpen((value) => !value)}
                      title="Open a prior study shortcut"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-1.5 py-1 text-[9px] font-bold text-teal-200 hover:border-teal-500"
                    >
                      <History className="h-3 w-3" /> Prior
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowLeftPanel(false)}
                    className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
                    title="Collapse study panel"
                  >
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {priorMenuOpen && (
                <div className="border-b border-slate-800 bg-[#05080C] px-2 py-2">
                  <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Available prior studies
                  </div>
                  <div className="space-y-1">
                    {priorStudies.slice(0, 6).map((prior) => (
                      <button
                        key={prior.id}
                        type="button"
                        onClick={() => void loadPriorStudy(prior)}
                        className="flex w-full items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1 text-left text-[11px] text-slate-300 hover:border-teal-600"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">
                            {prior.description || prior.accessionNumber}
                          </span>
                          <span className="block font-mono text-[11px] text-slate-500">
                            {prior.studyDate || '—'} · {prior.modality || '—'} · {prior.accessionNumber}
                          </span>
                        </span>
                        <ArrowUpRight className="h-3 w-3 shrink-0 text-teal-300" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1 px-3 py-2 text-[11px]">
                {[
                  ['Patient', patientLabel],
                  ['DOB / Sex', [patientDob || '-', patientSex || '-'].join(' / ')],
                  ['Study date', dateLabel],
                  ['Modality', activeMeta?.modality || order.modality],
                  ['Priority', order.priority.toUpperCase()]
                ].map(([label, value]) => (
                  <div key={String(label)} className="flex items-center justify-between gap-2 py-[1px]">
                    <span className="shrink-0 text-slate-500">{label}</span>
                    <span className="max-w-[158px] truncate text-right font-semibold text-slate-200" title={String(value)}>
                      {value}
                    </span>
                  </div>
                ))}

                <div className="flex items-center justify-between gap-2 py-[1px]">
                  <span className="shrink-0 text-slate-500">Status</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                      studyStatus.tone === 'emerald'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : studyStatus.tone === 'amber'
                        ? 'bg-amber-500/15 text-amber-200'
                        : studyStatus.tone === 'rose'
                        ? 'bg-rose-500/15 text-rose-200'
                        : studyStatus.tone === 'sky'
                        ? 'bg-sky-500/15 text-sky-200'
                        : 'bg-slate-700/40 text-slate-300'
                    }`}
                  >
                    {studyStatus.label}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-[1px]">
                  <span className="shrink-0 text-slate-500">Accession</span>
                  <span className="flex items-center gap-1">
                    <span className="font-mono font-semibold text-slate-200">{order.accessionNumber}</span>
                    <button
                      type="button"
                      title="Copy accession number"
                      onClick={() => {
                        void navigator.clipboard?.writeText(order.accessionNumber);
                        setCopiedAccession(true);
                        window.setTimeout(() => setCopiedAccession(false), 1800);
                      }}
                      className="rounded p-0.5 text-slate-500 hover:bg-white/5 hover:text-teal-300"
                    >
                      {copiedAccession ? <CheckCircle2 className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 py-[1px]">
                  <span className="shrink-0 text-slate-500">Study UID</span>
                  <button
                    type="button"
                    onClick={() => setShowStudyDetails((value) => !value)}
                    className="inline-flex items-center gap-1 rounded border border-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-400 hover:border-teal-600 hover:text-teal-200"
                  >
                    <Info className="h-3 w-3" /> {shortUid(order.studyInstanceUid)}
                  </button>
                </div>

                <div className="line-clamp-2 border-t border-slate-800/80 pt-1.5 text-[11px] leading-relaxed text-slate-500">
                  <span className="font-semibold text-slate-400">{order.examName}</span>
                  <br />
                  {order.referringDoctor || 'No referring clinician'}
                </div>

                {showStudyDetails && (
                  <div className="mt-1 space-y-1 rounded-lg border border-slate-700 bg-[#05080C] p-2 text-[11px] shadow-xl">
                    <div className="flex items-center justify-between">
                      <span className="font-bold uppercase tracking-wide text-slate-400">Technical details</span>
                      <button
                        type="button"
                        onClick={() => setShowStudyDetails(false)}
                        className="rounded p-0.5 text-slate-500 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <div className="break-all font-mono text-slate-300">{order.studyInstanceUid || '—'}</div>
                    <div className="flex justify-between"><span className="text-slate-500">Series</span><span className="text-slate-300">{series.length}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Images</span><span className="text-slate-300">{series.reduce((sum, item) => sum + item.imageIds.length, 0)}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Source</span><span className="truncate pl-2 text-right text-slate-300">{sourceLabel}</span></div>
                    <div className="flex justify-between"><span className="text-slate-500">Transfer</span><span className="text-slate-300">{status === 'ready' ? 'Pixel data loaded' : status}</span></div>
                    {activeMeta?.transferSyntaxUid && (
                      <div className="flex justify-between gap-2"><span className="text-slate-500">Syntax</span><span className="break-all text-right font-mono text-slate-300">{activeMeta.transferSyntaxUid}</span></div>
                    )}
                    {priorStudies.length > 0 && (
                      <div className="border-t border-slate-800 pt-1">
                        <div className="mb-1 text-slate-500">Available prior studies</div>
                        {priorStudies.slice(0, 4).map((prior) => (
                          <button
                            key={prior.id}
                            type="button"
                            onClick={() => void loadPriorStudy(prior)}
                            className="block w-full truncate rounded px-1 py-0.5 text-left text-teal-200 hover:bg-white/5"
                          >
                            {prior.studyDate || '—'} · {prior.modality || '—'} · {prior.accessionNumber}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-800 px-3 py-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-300">
                    Series Navigator
                  </h3>
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[11px] text-slate-500">{series.length}</span>
                    <button
                      type="button"
                      onClick={() => setShowSeriesPanel((value) => !value)}
                      className="rounded p-0.5 text-slate-500 hover:text-white"
                      title={showSeriesPanel ? 'Collapse series navigator' : 'Expand series navigator'}
                    >
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showSeriesPanel ? '' : '-rotate-90'}`} />
                    </button>
                  </div>
                </div>

                {showSeriesPanel && (
                  <>
                    {series.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-[11px] text-slate-500">
                        No series loaded. Retrieve the study from PACS or open local DICOM files.
                      </div>
                    ) : (
                      <div className="max-h-[390px] space-y-2 overflow-y-auto pr-0.5">
                        {seriesGroups.map(([studyUid, groupSeries]) => (
                          <div key={studyUid} className="space-y-1.5">
                            <div className="sticky top-0 z-10 rounded bg-black/90 px-1 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600">
                              Study · {shortUid(studyUid)}
                            </div>
                            {groupSeries.map((item) => {
                              const index = series.findIndex(
                                (entry) =>
                                  entry.seriesInstanceUid === item.seriesInstanceUid &&
                                  (entry.studyInstanceUid || '') === (item.studyInstanceUid || '')
                              );
                              const assignedPanes = paneSeries
                                .map((value, pane) => (value === index ? pane + 1 : null))
                                .filter(Boolean);
                              return (
                                <div
                                  key={`${item.studyInstanceUid || ''}-${item.seriesInstanceUid}`}
                                  draggable
                                  onDragStart={(event) => {
                                    event.dataTransfer.setData('application/x-teapcare-series', String(index));
                                    event.dataTransfer.effectAllowed = 'copy';
                                  }}
                                  className={`cursor-grab rounded-lg border p-1.5 transition-colors active:cursor-grabbing ${
                                    paneSeries[activePane] === index
                                      ? 'border-teal-500/60 bg-teal-500/10'
                                      : 'border-slate-800 bg-[#05080C] hover:border-slate-600'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => openSeriesInActive(index)}
                                    className="block w-full text-left"
                                    title="Click to open this series in the active viewport and clear the others"
                                  >
                                    <SeriesThumbnail imageId={item.imageIds[0]} label={item.description} />
                                    <div className="mt-1 flex items-start justify-between gap-1">
                                      <div className="min-w-0">
                                        <div className="truncate text-[11px] font-semibold text-slate-100">
                                          {item.description}
                                        </div>
                                        <div className="text-[11px] text-slate-500">
                                          {item.modality} · {item.instanceCount} images
                                          {item.sliceThickness ? ` · ${item.sliceThickness.toFixed(1)} mm` : ''}
                                        </div>
                                        <div className="text-[11px] text-slate-600">
                                          S{item.seriesNumber ?? '—'} · {item.orientation || 'Orientation unavailable'}
                                        </div>
                                      </div>
                                      <span
                                        className={`mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                                          item.status === 'loading' ? 'animate-pulse bg-amber-400' : 'bg-emerald-400'
                                        }`}
                                        title={item.status === 'loading' ? 'Loading' : 'Available'}
                                      />
                                    </div>
                                  </button>
                                  <div className="mt-1 flex items-center justify-between">
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {assignedPanes.length > 0 ? `VP ${assignedPanes.join(', ')}` : 'Drag to a viewport'}
                                    </span>
                                    <div className="flex gap-0.5">
                                      {Array.from({ length: visiblePaneCount }, (_, pane) => (
                                        <button
                                          key={pane}
                                          type="button"
                                          title={`Assign to viewport ${pane + 1}`}
                                          onClick={() => assignAndAttach(pane, index)}
                                          className={`h-4 w-4 rounded text-[11px] font-bold ${
                                            paneSeries[pane] === index
                                              ? 'bg-teal-500/30 text-teal-100'
                                              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
                                          }`}
                                        >
                                          {pane + 1}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-2 space-y-1.5 border-t border-slate-800 pt-2">
                      <button
                        type="button"
                        onClick={() => setPacsModalOpen(true)}
                        disabled={!order.studyInstanceUid}
                        className="w-full rounded-md bg-teal-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-teal-500 disabled:opacity-40"
                      >
                        Retrieve from PACS
                      </button>
                      <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-teal-500">
                        <Upload className="h-3.5 w-3.5" /> Open DICOM files / ZIP
                        <input
                          type="file"
                          multiple
                          accept=".dcm,.zip,application/dicom,application/zip"
                          className="hidden"
                          onChange={(event) => {
                            const files = event.target.files
                              ? Array.from(event.target.files)
                              : null;
                            event.target.value = '';
                            void loadLocalFiles(files);
                          }}
                        />
                      </label>
                      <label className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-teal-500">
                        <Layers className="h-3.5 w-3.5" /> Open DICOM folder
                        <input
                          type="file"
                          multiple
                          className="hidden"
                          {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                          onChange={(event) => {
                            const files = event.target.files
                              ? Array.from(event.target.files)
                              : null;
                            event.target.value = '';
                            void loadLocalFiles(files);
                          }}
                        />
                      </label>
                      <p className="break-words text-[11px] leading-relaxed text-slate-500">{sourceLabel}</p>
                      {localNotice && (
                        <p className="rounded border border-emerald-800/60 bg-emerald-950/20 px-1.5 py-1 text-[11px] text-emerald-200">
                          {localNotice}
                        </p>
                      )}
                      {localProgress?.active && (
                        <div className="rounded border border-slate-800 px-1.5 py-1">
                          <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                            <span>Loading local DICOM</span>
                            <span>
                              {localProgress.processed}/{localProgress.total}
                            </span>
                          </div>
                          <div className="h-1 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full bg-teal-500"
                              style={{
                                width: `${
                                  localProgress.total > 0
                                    ? Math.min(100, (localProgress.processed / localProgress.total) * 100)
                                    : 0
                                }%`
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </aside>

        {/* Image viewport grid */}
        <section className="flex min-w-0 flex-col bg-black">
          <div className="flex flex-wrap items-stretch gap-1 border-b border-slate-800 bg-[#05080C] px-1.5 py-1.5">
            <ToolGroup label="Viewport">
              {LAYOUT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  title={option.label}
                  onClick={() => changeLayout(option.id)}
                  className={`h-7 min-w-7 rounded px-1 text-[10px] font-bold ${
                    layout === option.id && maximizedPane === null
                      ? 'bg-teal-500/25 text-teal-200 ring-1 ring-teal-400/50'
                      : 'text-slate-400 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {option.short}
                </button>
              ))}
              <ToolButton
                title={maximizedPane === null ? 'Maximize active viewport' : 'Restore viewport layout'}
                active={maximizedPane !== null}
                onClick={() => toggleMaximize(activePane)}
              >
                {maximizedPane === null ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
              </ToolButton>
              <ToolButton title="Reset layout to the suggested grid" onClick={resetLayout}>
                <RotateCcw className="h-3.5 w-3.5" />
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Navigation">
              <ToolButton title="Previous image / slice" onClick={() => void changeSlice(paneSlices[activePane] - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </ToolButton>
              <span className="min-w-12 text-center font-mono text-[10px] text-slate-300">
                {totalSlices ? `${paneSlices[activePane] + 1}/${totalSlices}` : '0/0'}
              </span>
              <ToolButton title="Next image / slice" onClick={() => void changeSlice(paneSlices[activePane] + 1)}>
                <ChevronRight className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Cine playback (Space)"
                active={playing}
                onClick={toggleCine}
                disabled={!currentSeries || currentSeries.imageIds.length < 2}
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Image">
              <ToolButton
                title="Window / level (W)"
                active={activeTool === 'Window/Level'}
                onClick={() => setTool(cornerstoneTools.WindowLevelTool.toolName, false, 'Window/Level')}
              >
                <Contrast className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Pan (P)"
                active={activeTool === 'Pan'}
                onClick={() => setTool(cornerstoneTools.PanTool.toolName, false, 'Pan')}
              >
                <Move className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Zoom (Z)"
                active={activeTool === 'Zoom'}
                onClick={() => setTool(cornerstoneTools.ZoomTool.toolName, false, 'Zoom')}
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Fit image to viewport (F)" onClick={resetCamera}>
                <ScanLine className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Actual size (1 image pixel = 1 screen pixel)" onClick={() => setZoomPercent(100)} label="1:1" />
              <ToolButton title="Rotate 90°" onClick={() => rotate(90)}>
                <RotateCw className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Flip horizontal" onClick={() => flip(true)}>
                <FlipHorizontal className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Flip vertical" onClick={() => flip(false)}>
                <FlipVertical className="h-3.5 w-3.5" />
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Display">
              {presetButtons.map((preset) => (
                <ToolButton
                  key={preset.label}
                  title={`${preset.label} display preset`}
                  onClick={() => applyPresetButton(preset)}
                  label={preset.label}
                />
              ))}
            </ToolGroup>

            <ToolGroup label="Measure">
              <ToolButton
                title="Distance (L) — calibrated physical measurement"
                active={activeTool === 'Distance'}
                onClick={() => setTool(cornerstoneTools.LengthTool.toolName, true, 'Distance')}
              >
                <Ruler className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Angle (A)"
                active={activeTool === 'Angle'}
                onClick={() => setTool(cornerstoneTools.AngleTool.toolName, false, 'Angle')}
              >
                <span className="text-[10px] font-bold">∠</span>
              </ToolButton>
              <ToolButton
                title="Cobb angle — spine measurement"
                active={activeTool === 'Cobb Angle'}
                onClick={() => setTool(cornerstoneTools.CobbAngleTool.toolName, false, 'Cobb Angle')}
              >
                <span className="text-[10px] font-bold">Cobb</span>
              </ToolButton>
              <ToolButton
                title="Ellipse ROI — area and intensity statistics"
                active={activeTool === 'Ellipse ROI'}
                onClick={() => setTool(cornerstoneTools.EllipticalROITool.toolName, true, 'Ellipse ROI')}
              >
                <Circle className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Rectangle ROI — region-based analysis"
                active={activeTool === 'Rectangle ROI'}
                onClick={() => setTool(cornerstoneTools.RectangleROITool.toolName, true, 'Rectangle ROI')}
              >
                <Square className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Caliper / linear measurement"
                active={activeTool === 'Caliper'}
                onClick={() => setTool(cornerstoneTools.LengthTool.toolName, true, 'Caliper')}
                label="Caliper"
              />
              <ToolButton
                title="Pixel probe"
                active={activeTool === 'Probe'}
                onClick={() => setTool(cornerstoneTools.ProbeTool.toolName, false, 'Probe')}
              >
                <span className="text-[10px] font-bold">⊙</span>
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Annotate">
              <ToolButton
                title="Text annotation"
                active={activeTool === 'Text'}
                onClick={() => setTool(cornerstoneTools.LabelTool.toolName, false, 'Text')}
              >
                <Type className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Arrow annotation"
                active={activeTool === 'Arrow'}
                onClick={() => setTool(cornerstoneTools.ArrowAnnotateTool.toolName, false, 'Arrow')}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Compare">
              <ToolButton
                title={priorStudies.length ? 'Open a prior study shortcut' : 'No prior study is available'}
                disabled={priorStudies.length === 0}
                active={priorMenuOpen}
                onClick={() => {
                  setShowLeftPanel(true);
                  setPriorMenuOpen((value) => !value);
                }}
              >
                <History className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton
                title="Synchronise slice navigation across viewports"
                active={syncScroll}
                onClick={() => setSyncScroll((value) => !value)}
              >
                <Link2 className="h-3.5 w-3.5" />
              </ToolButton>
            </ToolGroup>

            <ToolGroup label="Utilities">
              <ToolButton title="Undo view change (Ctrl/Cmd+Z)" onClick={undoView}>
                <Undo2 className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Redo view change (Ctrl/Cmd+Y)" onClick={redoView}>
                <Redo2 className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Reset current viewport (R)" onClick={resetCamera}>
                <RotateCcw className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton title="Export viewport screenshot" onClick={exportViewportScreenshot}>
                <Camera className="h-3.5 w-3.5" />
              </ToolButton>
            </ToolGroup>

            <div className="ml-auto flex items-center gap-1.5">
              <span className="hidden font-mono text-[9px] text-slate-500 xl:inline">
                {activeTool} · VP {activePane + 1}
              </span>
              <button
                type="button"
                onClick={() => setShowReportPanel((value) => !value)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold ${
                  showReportPanel
                    ? 'border-teal-500/50 bg-teal-500/15 text-teal-200'
                    : 'border-slate-700 text-slate-300'
                }`}
              >
                <FileText className="h-3 w-3" /> Reporting
              </button>
            </div>
          </div>

          <div
            className="relative grid min-h-[520px] flex-1 gap-px bg-black"
            style={layoutStyle}
          >
            {Array.from({ length: visiblePaneCount }, (_, pane) => {
              const paneSeriesItem = paneSeries[pane] >= 0 ? series[paneSeries[pane]] : undefined;
              const paneMetaItem = paneMeta[pane];
              const paneTotal = paneSeriesItem?.imageIds.length || 0;
              const isActive = pane === activePane;
              const isHiddenByMaximize = maximizedPane !== null && maximizedPane !== pane;
              return (
                <div
                  key={pane}
                  onPointerDownCapture={() => {
                    setActivePane(pane);
                    if (['Window/Level', 'Pan', 'Zoom'].includes(activeTool)) {
                      pushViewHistory(pane);
                    }
                  }}
                  onClick={() => setActivePane(pane)}
                  onDoubleClick={() => toggleMaximize(pane)}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'copy';
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const raw = event.dataTransfer.getData('application/x-teapcare-series');
                    const index = Number(raw);
                    if (Number.isFinite(index) && index >= 0) assignAndAttach(pane, index);
                  }}
                  className={`group relative min-h-0 cursor-crosshair overflow-hidden bg-black ${
                    isHiddenByMaximize ? 'hidden' : ''
                  } ${isActive ? 'ring-1 ring-inset ring-teal-400/80' : ''} ${
                    maximizedPane === pane ? 'col-span-full row-span-full' : ''
                  }`}
                >
                  <div
                    ref={paneRefSetters[pane]}
                    className="absolute inset-0"
                    onContextMenu={(event) => event.preventDefault()}
                  />

                  <div className="pointer-events-none absolute left-2 top-1.5 text-[10px] leading-tight text-slate-300">
                    <div className="flex items-center gap-1 font-bold text-white">
                      <span>VP {pane + 1}</span>
                      {paneSeriesItem?.seriesNumber && (
                        <span className="rounded bg-black/60 px-1 text-[8px] text-slate-400">
                          S{paneSeriesItem.seriesNumber}
                        </span>
                      )}
                    </div>
                    <div className="max-w-[190px] truncate">{paneSeriesLabel(pane)}</div>
                    <div className="max-w-[190px] truncate text-[9px] text-slate-400">
                      {paneSeriesItem
                        ? `${paneSeriesItem.modality}${
                            paneMetaItem?.sliceThickness
                              ? ` · ${paneMetaItem.sliceThickness.toFixed(1)} mm`
                              : ''
                          }${
                            paneMetaItem?.windowCenter !== undefined
                              ? ` · W ${Math.round(paneMetaItem.windowWidth || 0)} L ${Math.round(
                                  paneMetaItem.windowCenter
                                )}`
                              : ''
                          }`
                        : 'Drag a series here or click one in the series navigator'}
                    </div>
                  </div>

                  <div className="absolute right-1.5 top-1.5 flex items-start gap-1">
                    <div className="pointer-events-none text-right text-[9px] text-slate-400">
                      <div>Zoom {paneZoom[pane]}%</div>
                      <div>
                        {paneMetaItem?.rows && paneMetaItem?.columns
                          ? `${paneMetaItem.columns}×${paneMetaItem.rows}`
                          : '—'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleMaximize(pane);
                      }}
                      className="rounded border border-slate-700/80 bg-black/50 p-1 text-slate-400 opacity-80 hover:border-teal-500 hover:text-white group-hover:opacity-100"
                      title={maximizedPane === pane ? 'Restore viewport layout' : 'Maximize viewport'}
                    >
                      {maximizedPane === pane ? (
                        <Minimize2 className="h-3 w-3" />
                      ) : (
                        <Maximize2 className="h-3 w-3" />
                      )}
                    </button>
                  </div>

                  {paneSeriesItem && paneTotal > 0 && (
                    <>
                      <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-between px-2 text-[10px] font-bold text-slate-500">
                        <span>R</span>
                        <span>L</span>
                      </div>
                      <div className="pointer-events-none absolute inset-y-0 left-1/2 top-2 flex -translate-x-1/2 flex-col justify-between py-2 text-[10px] font-bold text-slate-500">
                        <span>A</span>
                      </div>
                      <div className="pointer-events-none absolute bottom-7 right-2 text-[10px] font-mono text-slate-300">
                        S: {paneSlices[pane] + 1}/{paneTotal}
                      </div>
                    </>
                  )}

                  {paneStatus[pane] === 'loading' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-[11px] text-slate-200">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading series…
                    </div>
                  )}

                  {!paneSeriesItem && paneStatus[pane] !== 'loading' && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center">
                      <div className="max-w-[210px] text-[11px] text-slate-500">
                        <Layers className="mx-auto mb-2 h-5 w-5 text-slate-600" />
                        <div className="font-semibold text-slate-400">Viewport {pane + 1} is empty</div>
                        <div className="mt-1 text-[10px]">
                          Open a study from PACS or local media, then drag a series here or click it in the series navigator.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 bg-[#05080C] px-2 py-1.5">
            <button
              type="button"
              onClick={() => void changeSlice(paneSlices[activePane] - 1)}
              className="rounded border border-slate-700 p-1.5 text-slate-300 hover:border-teal-500 hover:text-white"
              title="Previous slice"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="w-14 text-center font-mono text-[10px] text-slate-300">
              {totalSlices ? `${paneSlices[activePane] + 1}/${totalSlices}` : '0/0'}
            </span>
            <button
              type="button"
              onClick={() => void changeSlice(paneSlices[activePane] + 1)}
              className="rounded border border-slate-700 p-1.5 text-slate-300 hover:border-teal-500 hover:text-white"
              title="Next slice"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <span className="mx-1 h-5 w-px bg-slate-800" />
            <span className="text-[9px] text-slate-500">
              Wheel scrolls slices · double-click a viewport to maximize · keys 1/2/4/6/9 change layout · Space plays cine
            </span>
            {error && (
              <span className="ml-auto max-w-[420px] truncate rounded border border-rose-700/60 bg-rose-950/40 px-2 py-1 text-[10px] text-rose-200">
                {error}
              </span>
            )}
            {status === 'ready' && !error && (
              <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> Pixel data unmodified
              </span>
            )}
          </div>
        </section>

        {/* Reporting navigator */}
        {showReportPanel && (
          <aside className="flex min-w-0 flex-col border-t border-slate-800 bg-black xl:border-l xl:border-t-0">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
              <div>
                <h2 className="text-[12px] font-bold uppercase tracking-[0.16em] text-slate-300">
                  Reporting Navigator
                </h2>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Report · measurements · technical study record
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReportPanel(false)}
                className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
                aria-label="Close reporting panel"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 border-b border-slate-800 text-[10px] font-bold uppercase tracking-wide">
              {(
                [
                  { id: 'report', label: 'Report' },
                  { id: 'measurements', label: 'Measurements' },
                  { id: 'info', label: 'Study' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportTab(tab.id)}
                  className={`px-2 py-2.5 ${
                    reportTab === tab.id
                      ? 'border-b-2 border-teal-400 bg-white/5 text-teal-200'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              {reportTab === 'report' && (
                <>
                  <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#05080C] px-3 py-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Study status
                    </span>
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      {studyStatus.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Clinical indication
                    </span>
                    <RichTextEditor
                      value={draftIndication}
                      onChange={setDraftIndication}
                      rows={2}
                      theme="dark"
                      ariaLabel="Clinical indication"
                      placeholder="Indication for the examination."
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Technique
                    </span>
                    <RichTextEditor
                      value={draftTechnique}
                      onChange={setDraftTechnique}
                      rows={2}
                      theme="dark"
                      ariaLabel="Technique"
                      placeholder="Sequence, contrast, positioning or acquisition technique."
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Findings
                    </span>
                    <RichTextEditor
                      value={draftFindings}
                      onChange={setDraftFindings}
                      rows={7}
                      theme="dark"
                      ariaLabel="Findings"
                      placeholder="Describe the imaging findings. Measurements attached from the viewer appear here."
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Impression
                    </span>
                    <RichTextEditor
                      value={draftImpression}
                      onChange={setDraftImpression}
                      rows={3}
                      theme="dark"
                      ariaLabel="Impression"
                      placeholder="Clinical impression and conclusion."
                    />
                  </div>

                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                      Recommendation
                    </span>
                    <RichTextEditor
                      value={draftRecommendations}
                      onChange={setDraftRecommendations}
                      rows={2}
                      theme="dark"
                      ariaLabel="Recommendation"
                      placeholder="Further imaging, correlation or follow-up."
                    />
                  </div>

                  {draftNotice && (
                    <div className="flex items-start gap-1.5 rounded-lg border border-emerald-700/50 bg-emerald-950/30 p-2 text-[10px] text-emerald-200">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{draftNotice}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={saveDraft}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-[12px] font-bold text-white hover:bg-teal-500"
                    >
                      <Save className="h-3.5 w-3.5" /> Save draft
                    </button>
                    <button
                      type="button"
                      onClick={onOpenFullReport}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-[12px] font-semibold text-slate-300 hover:border-teal-500 hover:text-white"
                    >
                      <FileText className="h-3.5 w-3.5" /> Open structured report
                    </button>
                  </div>

                  <div className="rounded-lg border border-slate-800 bg-[#05080C] p-2 text-[10px] leading-relaxed text-slate-500">
                    Draft linked to accession <span className="font-mono">{order.accessionNumber}</span>.
                    Nothing is signed until the structured report is verified and signed.
                  </div>
                </>
              )}

              {reportTab === 'measurements' && (
                <>
                  <div className="rounded-lg border border-slate-800 bg-[#05080C] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Measurements &amp; annotations
                      </span>
                      <span className="font-mono text-[12px] text-teal-300">{measurementItems.length}</span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                      Measurements overlay the image and are linked to this study, series and viewport.
                      Physical values require validated DICOM pixel spacing.
                    </p>
                  </div>

                  {!activeMeta?.pixelSpacing && (
                    <div className="rounded-lg border border-amber-700/50 bg-amber-950/30 p-2 text-[10px] leading-relaxed text-amber-200">
                      Pixel spacing is missing or invalid. Physical distance and area measurements are
                      unavailable or unreliable; values fall back to pixels.
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {measurementItems.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-[10px] text-slate-500">
                        No measurements yet. Choose Distance, Angle, Cobb, ROI, Rectangle ROI or Caliper
                        from the measurement toolbar, then draw on the image.
                      </div>
                    ) : (
                      measurementItems.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-lg border border-slate-800 bg-[#05080C] p-2 text-[10px] text-slate-300"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-100">{item.tool}</div>
                              <input
                                value={item.label}
                                onChange={(event) => updateMeasurementLabel(item, event.target.value)}
                                className="mt-0.5 w-full rounded border border-slate-800 bg-black/40 px-1 py-0.5 text-[10px] text-slate-300 focus:border-teal-500 focus:outline-none"
                                aria-label="Measurement label"
                              />
                            </div>
                            <div className="text-right">
                              <div className="font-mono font-bold text-teal-200">
                                {item.value} {item.unit}
                              </div>
                              {item.secondary && (
                                <div className="max-w-[140px] truncate text-[9px] text-slate-400" title={item.secondary}>
                                  {item.secondary}
                                </div>
                              )}
                              <div className="text-[10px] text-slate-500">
                                {item.calibrated ? 'calibrated' : 'uncalibrated'}
                              </div>
                            </div>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                            <span className="truncate">
                              {item.seriesDescription} · {item.viewport} · slice {item.sliceIndex + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => deleteMeasurementItem(item)}
                              className="shrink-0 rounded border border-rose-900/70 px-1 py-0.5 text-rose-300 hover:bg-rose-950/40"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={attachMeasurements}
                    disabled={measurementItems.length === 0}
                    className="w-full rounded-lg bg-teal-600 px-3 py-2 text-[12px] font-bold text-white hover:bg-teal-500 disabled:opacity-40"
                  >
                    Attach measurements to findings
                  </button>
                </>
              )}

              {reportTab === 'info' && (
                <div className="space-y-3 text-[10px]">
                  <div>
                    <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Study
                    </h3>
                    {[
                      ['Study date', dateLabel],
                      ['Study time', studyMetadataValue(activeMeta?.studyTime)],
                      ['Modality', activeMeta?.modality || order.modality],
                      ['Accession', order.accessionNumber],
                      ['Description', order.examName],
                      ['Referring', order.referringDoctor]
                    ]
                      .filter(([, value]) => value !== undefined && value !== null && value !== '')
                      .map(([label, value]) => (
                        <div
                          key={String(label)}
                          className="flex justify-between gap-3 border-b border-slate-800/70 py-1"
                        >
                          <span className="shrink-0 text-slate-500">{label}</span>
                          <span className="break-words text-right text-slate-300">{String(value)}</span>
                        </div>
                      ))}
                    {order.clinicalHistory && (
                      <div className="border-b border-slate-800/70 py-1">
                        <div className="mb-0.5 text-slate-500">Clinical history</div>
                        <RichText
                          value={order.clinicalHistory}
                          className="break-words text-slate-300 [&_b]:font-bold [&_u]:underline [&_i]:italic [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4"
                        />
                      </div>
                    )}
                    <div className="border-b border-slate-800/70 py-1">
                      <div className="mb-0.5 text-slate-500">Study UID</div>
                      <div className="break-all font-mono text-[10px] text-slate-300">
                        {order.studyInstanceUid || '—'}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Series &amp; transfer
                    </h3>
                    {[
                      ['Series count', series.length],
                      ['Image count', series.reduce((sum, item) => sum + item.imageIds.length, 0)],
                      ['Study source', sourceLabel],
                      ['Loading status', status === 'ready' ? 'Loaded' : status],
                      ['Active series', currentSeries?.description || '—'],
                      ['Series number', currentSeries?.seriesNumber],
                      ['Images in active series', totalSlices],
                      ['Orientation', currentSeries?.orientation || orientationLabel(activeMeta?.imageOrientationPatient)],
                      ['Slice thickness', activeMeta?.sliceThickness ? `${activeMeta.sliceThickness} mm` : undefined]
                    ]
                      .filter(([, value]) => value !== undefined && value !== null && value !== '')
                      .map(([label, value]) => (
                        <div
                          key={String(label)}
                          className="flex justify-between gap-3 border-b border-slate-800/70 py-1"
                        >
                          <span className="shrink-0 text-slate-500">{label}</span>
                          <span className="break-words text-right text-slate-300">{String(value)}</span>
                        </div>
                      ))}
                    <div className="flex justify-between gap-3 py-1">
                      <span className="shrink-0 text-slate-500">PACS / transfer</span>
                      <span className={`text-right font-semibold ${status === 'ready' ? 'text-emerald-300' : 'text-amber-300'}`}>
                        {order.pacsArchived ? 'PACS archived' : 'Local / not archived'} · {status === 'ready' ? 'pixel data loaded' : status}
                      </span>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      DICOM metadata
                    </h3>
                    {[
                      ['Matrix', activeMeta?.rows && activeMeta?.columns ? `${activeMeta.columns}×${activeMeta.rows}` : undefined],
                      ['Bits allocated', activeMeta?.bitsAllocated],
                      ['Photometric', activeMeta?.photometricInterpretation],
                      ['Transfer syntax', activeMeta?.transferSyntaxUid],
                      ['Pixel spacing', activeMeta?.pixelSpacing ? `${activeMeta.pixelSpacing.join(' × ')} mm` : 'Not available'],
                      ['Window centre / width', activeMeta?.windowCenter !== undefined && activeMeta?.windowWidth !== undefined ? `${Math.round(activeMeta.windowCenter)} / ${Math.round(activeMeta.windowWidth)}` : undefined],
                      ['Rescale', activeMeta?.rescaleSlope !== undefined ? `${activeMeta.rescaleSlope} × + ${activeMeta.rescaleIntercept ?? 0}` : undefined]
                    ]
                      .filter(([, value]) => value !== undefined && value !== null && value !== '')
                      .map(([label, value]) => (
                        <div
                          key={String(label)}
                          className="flex justify-between gap-3 border-b border-slate-800/70 py-1"
                        >
                          <span className="shrink-0 text-slate-500">{label}</span>
                          <span className="break-all text-right font-mono text-[10px] text-slate-300">{String(value)}</span>
                        </div>
                      ))}
                  </div>

                  <div>
                    <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                      Available prior studies
                    </h3>
                    {priorStudies.length === 0 ? (
                      <p className="rounded border border-slate-800 p-2 text-[10px] text-slate-500">
                        No prior imaging study is linked to this patient yet.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {priorStudies.map((prior) => (
                          <button
                            key={prior.id}
                            type="button"
                            onClick={() => void loadPriorStudy(prior)}
                            className="flex w-full items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1 text-left text-[10px] text-slate-300 hover:border-teal-600"
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-semibold">{prior.description || prior.accessionNumber}</span>
                              <span className="block font-mono text-[10px] text-slate-500">
                                {prior.studyDate || '—'} · {prior.modality || '—'} · {prior.accessionNumber}
                              </span>
                            </span>
                            <ArrowUpRight className="h-3 w-3 shrink-0 text-teal-300" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {pacsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6">
          <div className="w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-700 bg-[#05080C] text-slate-100 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold">PACS Study Retrieval</h3>
                <p className="text-[10px] text-slate-500">
                  Search by patient, MRN, accession number, date range, modality or description.
                  Only studies owned by this facility are returned.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPacsModalOpen(false)}
                className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 border-b border-slate-800 p-4 md:grid-cols-3 xl:grid-cols-6">
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">Patient name</span>
                <input
                  value={pacsPatientQuery}
                  onChange={(event) => setPacsPatientQuery(event.target.value)}
                  placeholder="Surname or full name"
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">MRN</span>
                <input
                  value={pacsPatientIdQuery}
                  onChange={(event) => setPacsPatientIdQuery(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 font-mono text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">Accession number</span>
                <input
                  value={pacsAccessionQuery}
                  onChange={(event) => setPacsAccessionQuery(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 font-mono text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">Modality</span>
                <select
                  value={pacsModalityQuery}
                  onChange={(event) => setPacsModalityQuery(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 text-slate-100 focus:border-teal-500 focus:outline-none"
                >
                  <option value="">All modalities</option>
                  {['DX', 'CR', 'DR', 'CT', 'MR', 'US', 'MG', 'RF', 'DXA'].map((modality) => (
                    <option key={modality} value={modality}>
                      {modality}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-[10px] md:col-span-2 xl:col-span-1">
                <span className="mb-1 block font-semibold text-slate-400">Study description</span>
                <input
                  value={pacsDescriptionQuery}
                  onChange={(event) => setPacsDescriptionQuery(event.target.value)}
                  placeholder="Chest CT"
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">From date</span>
                <input
                  type="date"
                  value={pacsDateFrom}
                  onChange={(event) => setPacsDateFrom(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 font-mono text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <label className="block text-[10px]">
                <span className="mb-1 block font-semibold text-slate-400">To date</span>
                <input
                  type="date"
                  value={pacsDateTo}
                  onChange={(event) => setPacsDateTo(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-black px-2 py-1.5 font-mono text-slate-100 focus:border-teal-500 focus:outline-none"
                />
              </label>
              <div className="flex items-end gap-2 md:col-span-3 xl:col-span-4">
                <button
                  type="button"
                  disabled={pacsSearchBusy}
                  onClick={() => void runPacsSearch()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-500 disabled:opacity-50"
                >
                  {pacsSearchBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                  {pacsSearchBusy ? 'Searching PACS…' : 'Search studies'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPacsResults([]);
                    setPacsSelectedStudy(null);
                    setPacsSeriesPreview([]);
                    setPacsSearchError('');
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] font-semibold text-slate-300 hover:border-teal-500"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPacsModalOpen(false);
                    void loadFromPacs();
                  }}
                  disabled={!order.studyInstanceUid}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] font-semibold text-slate-300 hover:border-teal-500 disabled:opacity-40"
                >
                  Load current order study
                </button>
              </div>
            </div>

            {pacsSearchError && (
              <div className="border-b border-rose-900/50 bg-rose-950/30 px-4 py-2 text-[10px] text-rose-200">
                {pacsSearchError}
              </div>
            )}

            <div className="grid max-h-[60vh] grid-cols-1 gap-3 overflow-y-auto p-4 lg:grid-cols-[1.25fr_0.75fr]">
              <div className="min-w-0">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Study results
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{pacsResults.length}</span>
                </div>
                {pacsResults.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-700 p-8 text-center text-[10px] text-slate-500">
                    Run a PACS search to see matching studies.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {pacsResults.map((study) => (
                      <button
                        key={study.studyUid}
                        type="button"
                        onClick={() => void selectPacsStudy(study)}
                        className={`w-full rounded-lg border p-2 text-left text-[10px] transition-colors ${
                          pacsSelectedStudy?.studyUid === study.studyUid
                            ? 'border-teal-500/60 bg-teal-500/10'
                            : 'border-slate-800 bg-black/40 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-100">{study.patientName}</div>
                            <div className="font-mono text-[9px] text-slate-500">
                              {study.patientId} · {study.accessionNumber}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="font-mono text-[9px] text-teal-300">{study.modality || '—'}</div>
                            <div className="text-[9px] text-slate-500">{study.studyDate}</div>
                          </div>
                        </div>
                        <div className="mt-1 truncate text-slate-300">{study.description}</div>
                        <div className="truncate font-mono text-[8px] text-slate-600">{study.studyUid}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="min-w-0 rounded-lg border border-slate-800 bg-black/40 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                  Series preview
                </div>
                {!pacsSelectedStudy ? (
                  <div className="p-6 text-center text-[10px] text-slate-500">
                    Select a study to preview its series.
                  </div>
                ) : (
                  <>
                    <div className="mb-2 rounded border border-slate-800 p-2 text-[9px] text-slate-300">
                      <div className="font-bold">{pacsSelectedStudy.description}</div>
                      <div className="font-mono text-[8px] text-slate-500">
                        {pacsSelectedStudy.accessionNumber} · {pacsSelectedStudy.studyDate}
                      </div>
                    </div>
                    <div className="space-y-1">
                      {pacsSeriesPreview.length === 0 ? (
                        <div className="text-[9px] text-slate-500">No series metadata returned.</div>
                      ) : (
                        pacsSeriesPreview.map((item) => (
                          <div
                            key={item.seriesInstanceUid}
                            className="flex items-center justify-between gap-2 rounded border border-slate-800 px-2 py-1 text-[9px]"
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-slate-300">{item.description}</span>
                              <span className="font-mono text-[8px] text-slate-500">
                                {item.modality} · S{item.seriesNumber} · {item.instanceCount || '—'} images
                              </span>
                            </span>
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-800 px-4 py-3">
              <span className="text-[9px] text-slate-500">
                {pacsSelectedStudy
                  ? `Selected accession ${pacsSelectedStudy.accessionNumber}`
                  : 'No study selected'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPacsModalOpen(false)}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-[11px] font-semibold text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!pacsSelectedStudy || status === 'loading'}
                  onClick={() => void loadSelectedPacsStudy()}
                  className="rounded-lg bg-teal-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-500 disabled:opacity-40"
                >
                  {status === 'loading' ? 'Loading study…' : 'Load selected study'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const DiagnosticDicomViewer: React.FC<DiagnosticDicomViewerProps> =
  DiagnosticDicomViewerLegacy;
