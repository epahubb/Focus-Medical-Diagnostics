import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UploadCloud
} from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { TypographySettingsCard } from '../../common/TypographySettingsCard';
import type { SystemBranding } from '../../../types';

const ALLOWED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon'
];

/** The server rejects branding assets larger than this (base64 characters). */
const MAX_DATA_URL_CHARS = 2_400_000;

interface ImageFieldProps {
  label: string;
  hint: string;
  value: string;
  accept?: string;
  previewClassName?: string;
  onChange: (dataUrl: string) => void;
  onError: (message: string) => void;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The selected file is not a readable image.'));
    image.src = src;
  });
}

async function prepareBrandingImage(
  file: File,
  options: { maxDimension: number; format: 'image/png' | 'image/jpeg'; quality?: number; square?: boolean }
): Promise<string> {
  const type = (file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.includes(type)) {
    throw new Error('Use a PNG, JPEG, WebP, GIF or ICO image. SVG files are intentionally blocked for security.');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('The selected image is larger than 12 MB. Choose a smaller file.');
  }

  const raw = await readFileAsDataUrl(file);
  if (!raw.startsWith('data:image/')) {
    throw new Error('The selected file is not an image.');
  }

  // GIF and ICO are kept byte-for-byte so animation/icon metadata survives.
  if (type === 'image/gif' || type === 'image/x-icon' || type === 'image/vnd.microsoft.icon') {
    if (raw.length > MAX_DATA_URL_CHARS) {
      throw new Error('The selected image is too large. Choose a file under 1.8 MB.');
    }
    return raw;
  }

  const image = await loadImage(raw);
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) {
    throw new Error('The selected image has no readable dimensions.');
  }

  const scale = Math.min(1, options.maxDimension / Math.max(naturalWidth, naturalHeight));
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = options.square ? options.maxDimension : targetWidth;
  canvas.height = options.square ? options.maxDimension : targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot process images.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (options.format === 'image/jpeg' || !options.square) {
    // Opaque background avoids black or transparent halos in JPEG backgrounds.
    ctx.fillStyle = options.format === 'image/jpeg' ? '#0B0F17' : 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const drawWidth = options.square ? targetWidth : canvas.width;
  const drawHeight = options.square ? targetHeight : canvas.height;
  const drawX = options.square ? Math.round((canvas.width - drawWidth) / 2) : 0;
  const drawY = options.square ? Math.round((canvas.height - drawHeight) / 2) : 0;
  ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);

  const dataUrl = canvas.toDataURL(options.format, options.quality);
  if (dataUrl.length > MAX_DATA_URL_CHARS) {
    throw new Error('The processed image is still too large. Choose a smaller or simpler image.');
  }
  return dataUrl;
}

const ImageField: React.FC<ImageFieldProps> = ({
  label,
  hint,
  value,
  accept = 'image/png,image/jpeg,image/webp,image/gif,image/x-icon',
  previewClassName = 'h-16 w-16',
  onChange,
  onError
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const isFavicon = label.toLowerCase().includes('favicon');
      const dataUrl = await prepareBrandingImage(file, {
        maxDimension: isFavicon ? 128 : label.toLowerCase().includes('logo') ? 640 : 2200,
        format: isFavicon || label.toLowerCase().includes('logo') ? 'image/png' : 'image/jpeg',
        quality: 0.86,
        square: isFavicon
      });
      onChange(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'The image could not be processed.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-slate-900">{label}</div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{hint}</p>
        </div>
        <div className={`${previewClassName} shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center`}>
          {value ? (
            <img src={value} alt={`${label} preview`} className="h-full w-full object-contain" />
          ) : (
            <ImageIcon className="h-5 w-5 text-slate-300" />
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-3 py-2 text-[11px] font-bold text-white hover:bg-blue-600 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
          {busy ? 'Processing…' : 'Upload image'}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
        )}
      </div>
    </div>
  );
};

export const BrandingSettingsView: React.FC = () => {
  const { systemBranding, updateSystemBranding, authenticatedUser, currentUser } = useApp();
  const activeUser = authenticatedUser || currentUser;
  const canEdit = ['super_admin', 'org_admin', 'branch_admin'].includes(activeUser.role);
  const canEditFacilityName = activeUser.role === 'super_admin';

  const [draft, setDraft] = useState<SystemBranding>(systemBranding);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraft(systemBranding);
  }, [systemBranding]);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(systemBranding),
    [draft, systemBranding]
  );

  const brandColor = /^#[0-9a-f]{6}$/i.test(draft.brandColor || '') ? draft.brandColor! : '#2589FF';
  const background = draft.loginBgUrl?.trim();
  const opacity = Math.min(100, Math.max(0, draft.loginBgOpacity ?? 55));
  const blur = Math.min(24, Math.max(0, draft.loginBgBlur ?? 0));
  const overlay = Math.min(100, Math.max(0, draft.loginBgOverlayOpacity ?? 60));

  const save = async () => {
    if (!canEdit) return;
    setSaving(true);
    setMessage(null);
    const result = await updateSystemBranding({
      ...draft,
      systemName: draft.systemName.trim(),
      systemTagline: draft.systemTagline.trim(),
      brandColor
    });
    setSaving(false);
    if (result.ok) {
      setMessage({ tone: 'success', text: 'Branding saved. The name, favicon, logo, login background and workspace background are now live.' });
    } else {
      setMessage({ tone: 'error', text: result.error || 'Branding could not be saved.' });
    }
  };

  const resetDraft = () => {
    setDraft(systemBranding);
    setMessage(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Palette className="h-5 w-5 text-[#2589FF]" /> Branding &amp; Appearance
          </h2>
          <p className="text-xs text-slate-500">
            Change the facility name, favicon, logo, sign-in background and workspace background. Images are validated and optimised before storage.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={resetDraft}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Discard
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!canEdit || !dirty || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save branding'}
          </button>
        </div>
      </div>

      {!canEdit && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-800">
          Your role can view branding but cannot change it. Ask a facility or platform administrator for access.
        </div>
      )}

      {message && (
        <div
          className={`flex items-start gap-2 rounded-2xl border p-4 text-xs font-semibold ${
            message.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
          role="status"
        >
          {message.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <TypographySettingsCard />
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">
              <Palette className="h-4 w-4 text-[#2589FF]" /> Identity
            </h3>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="branding-system-name">
                  Facility / system name
                </label>
                <input
                  id="branding-system-name"
                  value={draft.systemName}
                  maxLength={80}
                  disabled={!canEditFacilityName}
                  onChange={(e) => setDraft({ ...draft, systemName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  placeholder="Focus Medical Diagnostics"
                />
                <p className="mt-1 text-[11px] text-slate-400">Appears in the sidebar, browser tab, login page and footer.</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="branding-tagline">
                  Tagline
                </label>
                <input
                  id="branding-tagline"
                  value={draft.systemTagline}
                  maxLength={180}
                  disabled={!canEdit}
                  onChange={(e) => setDraft({ ...draft, systemTagline: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                  placeholder="Integrated Diagnostic Services"
                />
                <p className="mt-1 text-[11px] text-slate-400">Shown under the name on the sign-in screen.</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700" htmlFor="branding-accent">
                  Accent colour
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="branding-accent"
                    type="color"
                    value={brandColor}
                    disabled={!canEdit}
                    onChange={(e) => setDraft({ ...draft, brandColor: e.target.value.toUpperCase() })}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                  />
                  <input
                    value={brandColor}
                    disabled={!canEdit}
                    onChange={(e) => {
                      const next = e.target.value.trim().toUpperCase();
                      if (/^#[0-9A-F]{0,6}$/.test(next)) setDraft({ ...draft, brandColor: next });
                    }}
                    className="w-28 rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs font-semibold text-slate-900 focus:border-[#2589FF] focus:outline-none"
                    aria-label="Accent colour hex value"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">Used for buttons and highlights. Contrast is calculated automatically.</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ImageField
              label="Logo"
              hint="Square or wide PNG/JPEG/WebP. Shown in the sidebar, sign-in card, splash screen and public website."
              value={draft.logoUrl || ''}
              onChange={(logoUrl) => setDraft({ ...draft, logoUrl })}
              onError={(text) => setMessage({ tone: 'error', text })}
            />
            <ImageField
              label="Favicon"
              hint="Square PNG/ICO/GIF. Resized to 128 px and used as the browser tab icon."
              value={draft.faviconUrl || ''}
              accept="image/png,image/jpeg,image/x-icon,image/vnd.microsoft.icon,image/gif"
              onChange={(faviconUrl) => setDraft({ ...draft, faviconUrl })}
              onError={(text) => setMessage({ tone: 'error', text })}
            />
          </div>

          <ImageField
            label="Login background image"
            hint="A wide photograph or clinical image. It is resized to at most 2200 px and stored as an optimised JPEG."
            value={draft.loginBgUrl || ''}
            previewClassName="h-24 w-36"
            onChange={(loginBgUrl) => setDraft({ ...draft, loginBgUrl })}
            onError={(text) => setMessage({ tone: 'error', text })}
          />

          <ImageField
            label="Facility workspace background"
            hint="Shown behind the laboratory and radiology workspace. Use a light, low-contrast image for readability."
            value={draft.facilityPortalBgUrl || ''}
            previewClassName="h-24 w-36"
            onChange={(facilityPortalBgUrl) => setDraft({ ...draft, facilityPortalBgUrl })}
            onError={(text) => setMessage({ tone: 'error', text })}
          />

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="border-b border-slate-100 pb-3 text-sm font-bold text-slate-900">Background display</h3>
            <label className="block text-xs font-semibold text-slate-700">
              Image strength <span className="ml-1 font-mono text-slate-500">{opacity}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={opacity}
                disabled={!canEdit || !background}
                onChange={(e) => setDraft({ ...draft, loginBgOpacity: Number(e.target.value) })}
                className="mt-2 w-full accent-[#2589FF]"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Blur <span className="ml-1 font-mono text-slate-500">{blur} px</span>
              <input
                type="range"
                min={0}
                max={24}
                value={blur}
                disabled={!canEdit || !background}
                onChange={(e) => setDraft({ ...draft, loginBgBlur: Number(e.target.value) })}
                className="mt-2 w-full accent-[#2589FF]"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Readability overlay <span className="ml-1 font-mono text-slate-500">{overlay}%</span>
              <input
                type="range"
                min={0}
                max={100}
                value={overlay}
                disabled={!canEdit}
                onChange={(e) => setDraft({ ...draft, loginBgOverlayOpacity: Number(e.target.value) })}
                className="mt-2 w-full accent-[#2589FF]"
              />
            </label>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-900">Live preview</h3>
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-[#0B0F17] p-5 min-h-[260px] flex items-center justify-center">
              <div
                className="absolute inset-0 bg-cover bg-center"
                style={
                  background
                    ? {
                        backgroundImage: `url("${background}")`,
                        opacity: opacity / 100,
                        filter: `blur(${blur}px)`
                      }
                    : {
                        backgroundImage: 'linear-gradient(135deg, #0B0F17 0%, #123047 55%, #0F766E 100%)'
                      }
                }
              />
              <div
                className="absolute inset-0 bg-slate-950"
                style={{ opacity: overlay / 100 }}
              />
              <div className="relative w-full rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-center backdrop-blur-sm">
                {draft.logoUrl ? (
                  <img
                    src={draft.logoUrl}
                    alt={`${draft.systemName || 'Facility'} logo`}
                    className="mx-auto mb-3 h-14 w-14 rounded-xl bg-white/95 p-1.5 object-contain"
                  />
                ) : (
                  <div
                    className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: brandColor }}
                  >
                    <ShieldCheck className="h-6 w-6" />
                  </div>
                )}
                <div className="truncate text-base font-extrabold tracking-tight text-white">
                  {draft.systemName || 'Your facility name'}
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                  {draft.systemTagline || 'Integrated Diagnostic Services'}
                </div>
                <div
                  className="mx-auto mt-4 w-full rounded-xl px-3 py-2 text-center text-[11px] font-bold"
                  style={{ backgroundColor: brandColor, color: '#FFFFFF' }}
                >
                  Sign in to the workspace
                </div>
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              This preview approximates the sign-in screen. The saved values are applied everywhere the brand appears.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[11px] leading-relaxed text-emerald-900">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
              <ShieldCheck className="h-4 w-4" /> Secure image handling
            </div>
            SVG and executable content are blocked. Images are checked against their declared format and size on the server.
            Only administrators with step-up verification can change branding.
          </div>
        </div>
      </div>
    </div>
  );
};
