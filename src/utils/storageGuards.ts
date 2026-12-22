export const IMAGE_UPLOAD_BLOCKED_MESSAGE =
  'Low storage capacity. Please contact administrator';
export const DICOM_VIEWER_BLOCKED_MESSAGE =
  'Low storage capacity. Contact administrator';

declare global {
  interface Window {
    __fmdImageUploadGuardInstalled?: boolean;
  }
}

/**
 * System-wide guard while storage capacity is low: stop every file/image
 * upload attempt before the browser file picker opens and show a warning.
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
    if (!findFileInput(event.target)) return;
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
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    input.value = '';
    warn();
  };

  const blockDrop = (event: DragEvent) => {
    const hasFiles = Array.from(event.dataTransfer?.types || []).includes('Files');
    if (!hasFiles) return;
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
