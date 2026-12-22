export const IMAGE_UPLOAD_BLOCKED_MESSAGE =
  'Low storage capacity. Please contact administrator';
export const DICOM_VIEWER_BLOCKED_MESSAGE =
  'Low storage capacity. Contact administrator';

declare global {
  interface Window {
    __fmdImageUploadGuardInstalled?: boolean;
  }
}

function getAcceptTokens(input: HTMLInputElement): string[] {
  return (input.accept || '')
    .toLowerCase()
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function tokenTargetsImageOrDicom(token: string): boolean {
  return (
    token.startsWith('image/') ||
    token === '.dcm' ||
    token === '.dicom' ||
    token === 'application/dicom' ||
    token === '.zip' ||
    token === 'application/zip'
  );
}

function tokenTargetsPdf(token: string): boolean {
  return token === 'application/pdf' || token === '.pdf';
}

function inputOnlyAllowsRestrictedFiles(input: HTMLInputElement): boolean {
  if ((input as HTMLInputElement & { webkitdirectory?: boolean }).webkitdirectory) return true;
  const tokens = getAcceptTokens(input);
  if (tokens.length === 0) return false;
  const hasRestricted = tokens.some(tokenTargetsImageOrDicom);
  const hasPdf = tokens.some(tokenTargetsPdf);
  return hasRestricted && !hasPdf;
}

function fileIsRestricted(file: File, input?: HTMLInputElement | null): boolean {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();

  // PDF documents remain uploadable.
  if (type === 'application/pdf' || name.endsWith('.pdf')) return false;

  // Images are blocked.
  if (
    type.startsWith('image/') ||
    /\.(png|jpe?g|gif|webp|bmp|tiff?|svg|heic|heif|avif)$/i.test(name)
  ) {
    return true;
  }

  // DICOM files are blocked.
  if (type.includes('dicom') || /\.(dcm|dicom)$/i.test(name)) return true;

  // ZIP batches accepted by the DICOM uploader are blocked as DICOM archives.
  const tokens = input ? getAcceptTokens(input) : [];
  const acceptsDicomZip = tokens.some(
    (token) => token === '.zip' || token === 'application/zip'
  );
  if (
    acceptsDicomZip &&
    (type === 'application/zip' ||
      type === 'application/x-zip-compressed' ||
      name.endsWith('.zip'))
  ) {
    return true;
  }

  return false;
}

/**
 * System-wide guard while storage capacity is low: block image and DICOM file
 * uploads with a warning but continue to allow PDF document uploads.
 */
export function installImageUploadGuard(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => undefined;
  }
  if (window.__fmdImageUploadGuardInstalled) return () => undefined;
  window.__fmdImageUploadGuardInstalled = true;

  const warn = () => {
    window.alert(IMAGE_UPLOAD_BLOCKED_MESSAGE);
  };

  const findFileInput = (target: EventTarget | null): HTMLInputElement | null => {
    if (!(target instanceof Element)) return null;
    if (target instanceof HTMLInputElement && target.type === 'file') return target;
    const input = target.closest('input[type="file"]');
    if (input instanceof HTMLInputElement) return input;
    const label = target.closest('label');
    if (label instanceof HTMLLabelElement && label.control instanceof HTMLInputElement) {
      if (label.control.type === 'file') return label.control;
    }
    return null;
  };

  const blockClick = (event: MouseEvent) => {
    const input = findFileInput(event.target);
    if (!input || !inputOnlyAllowsRestrictedFiles(input)) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    warn();
  };

  const blockChange = (event: Event) => {
    const input =
      event.target instanceof HTMLInputElement && event.target.type === 'file'
        ? event.target
        : null;
    if (!input) return;
    const files = Array.from(input.files || []);
    if (!files.some((file) => fileIsRestricted(file, input))) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    input.value = '';
    warn();
  };

  const blockDrop = (event: DragEvent) => {
    const files = Array.from(event.dataTransfer?.files || []);
    const hasFilePayload = Array.from(event.dataTransfer?.types || []).includes('Files');
    if (!hasFilePayload || files.length === 0) return;
    if (!files.some((file) => fileIsRestricted(file))) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    warn();
  };

  const blockDragOver = (event: DragEvent) => {
    if (Array.from(event.dataTransfer?.types || []).includes('Files')) {
      event.preventDefault();
    }
  };

  document.addEventListener('click', blockClick, true);
  document.addEventListener('change', blockChange, true);
  document.addEventListener('drop', blockDrop, true);
  document.addEventListener('dragover', blockDragOver, true);

  return () => {
    document.removeEventListener('click', blockClick, true);
    document.removeEventListener('change', blockChange, true);
    document.removeEventListener('drop', blockDrop, true);
    document.removeEventListener('dragover', blockDragOver, true);
    window.__fmdImageUploadGuardInstalled = false;
  };
}
