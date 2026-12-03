import React, { useMemo, useState } from 'react';
import { ExternalLink, ImagePlus, Loader2, Save, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getAuthToken } from '../../utils/authTokenStore';
import { fetchWithStepUp } from '../../utils/stepUpBridge';
import { DEFAULT_WEBSITE_CONTENT, type WebsiteContent } from '../../config/websiteContent';

const mergeContent = (stored?: Record<string, unknown>): WebsiteContent => {
  const source = (stored || {}) as Partial<WebsiteContent>;
  return {
    hero: { ...DEFAULT_WEBSITE_CONTENT.hero, ...(source.hero || {}) },
    about: { ...DEFAULT_WEBSITE_CONTENT.about, ...(source.about || {}) },
    services: { ...DEFAULT_WEBSITE_CONTENT.services, ...(source.services || {}) },
    why: { ...DEFAULT_WEBSITE_CONTENT.why, ...(source.why || {}) },
    programmes: { ...DEFAULT_WEBSITE_CONTENT.programmes, ...(source.programmes || {}) },
    contact: { ...DEFAULT_WEBSITE_CONTENT.contact, ...(source.contact || {}) }
  };
};

async function optimiseImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Image could not be read.'));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error('Image could not be loaded.'));
    element.src = dataUrl;
  });
  const maxWidth = 1600;
  const scale = Math.min(1, maxWidth / Math.max(1, image.width));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return dataUrl;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

const ImageField: React.FC<{
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, hint, value, onChange }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async (file?: File | null) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
      setError('Use a PNG, JPEG or WebP image.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      onChange(await optimiseImage(file));
    } catch {
      setError('Image could not be processed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-extrabold text-slate-800">{label}</div>
          {hint && <div className="mt-0.5 text-[10px] text-slate-500">{hint}</div>}
        </div>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold text-rose-700 hover:bg-rose-50"
          >
            <Trash2 className="h-3 w-3" /> Reset
          </button>
        )}
      </div>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="h-24 w-36 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          {value ? (
            <img src={value} alt={label} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-300">
              <ImagePlus className="h-6 w-6" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-bold text-slate-700 hover:border-teal-500 hover:text-teal-700">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {busy ? 'Optimising…' : 'Upload image'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void choose(event.target.files?.[0])}
            />
          </label>
          <input
            value={value.startsWith('data:') ? '' : value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="or paste an image URL"
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-medium text-slate-700"
          />
          {error && <div className="text-[10px] font-semibold text-rose-700">{error}</div>}
        </div>
      </div>
    </div>
  );
};

export const WebsiteContentAdminView: React.FC = () => {
  const { systemBranding, refreshBootstrap } = useApp();
  const [content, setContent] = useState<WebsiteContent>(() =>
    mergeContent(systemBranding.websiteContent)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const update = (patch: Partial<WebsiteContent>) => {
    setContent((prev) => ({ ...prev, ...patch }));
    setSuccess('');
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const token = getAuthToken();
      const response = await fetchWithStepUp('/api/website-content', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ websiteContent: content })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError((data as { error?: string }).error || 'Website content could not be saved.');
        setSaving(false);
        return;
      }
      await refreshBootstrap();
      setSuccess('Website content saved. Open the public site to review it.');
    } catch {
      setError('Unable to reach the platform service.');
    }
    setSaving(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900">
            <ImagePlus className="h-5 w-5 text-[#2589FF]" /> Website Content
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-800">
              Super Admin only
            </span>
          </h2>
          <p className="max-w-2xl text-xs text-slate-500">
            Control the public website hero, images, about section, services, patient promise, health programmes and
            contact details. Saved changes publish to the live website immediately.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:border-[#2589FF]"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Preview website
          </a>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2589FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save website'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
          {success}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
        <h3 className="text-sm font-extrabold text-slate-900">Homepage hero</h3>
        <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ImageField
            label="Homepage background image"
            hint="Displayed behind the main homepage heading."
            value={content.hero.image}
            onChange={(image) => update({ hero: { ...content.hero, image } })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Small label" value={content.hero.eyebrow} onChange={(eyebrow) => update({ hero: { ...content.hero, eyebrow } })} />
            <Field label="Primary button" value={content.hero.primaryCta} onChange={(primaryCta) => update({ hero: { ...content.hero, primaryCta } })} />
            <Field label="Heading line 1" value={content.hero.title} onChange={(title) => update({ hero: { ...content.hero, title } })} />
            <Field label="Heading line 2 (highlight)" value={content.hero.highlight} onChange={(highlight) => update({ hero: { ...content.hero, highlight } })} />
            <TextField
              label="Intro paragraph"
              className="sm:col-span-2"
              value={content.hero.subtitle}
              onChange={(subtitle) => update({ hero: { ...content.hero, subtitle } })}
            />
            <Field label="Secondary button" value={content.hero.secondaryCta} onChange={(secondaryCta) => update({ hero: { ...content.hero, secondaryCta } })} />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-extrabold text-slate-900">About Focus Medical Diagnostics</h3>
        <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ImageField
            label="About image"
            value={content.about.image}
            onChange={(image) => update({ about: { ...content.about, image } })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Section label" value={content.about.label} onChange={(label) => update({ about: { ...content.about, label } })} />
            <Field label="Heading" value={content.about.title} onChange={(title) => update({ about: { ...content.about, title } })} />
            <TextField label="Main text" className="sm:col-span-2" value={content.about.body} onChange={(body) => update({ about: { ...content.about, body } })} />
            <TextField label="Second text" className="sm:col-span-2" value={content.about.secondaryBody} onChange={(secondaryBody) => update({ about: { ...content.about, secondaryBody } })} />
            {content.about.values.map((value, index) => (
              <div key={index} className="rounded-xl border border-slate-200 p-3 sm:col-span-2">
                <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Value {index + 1}</div>
                <div className="mt-2 grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)]">
                  <Field
                    label="Title"
                    value={value.title}
                    onChange={(title) =>
                      update({
                        about: {
                          ...content.about,
                          values: content.about.values.map((item, i) => (i === index ? { ...item, title } : item))
                        }
                      })
                    }
                  />
                  <Field
                    label="Text"
                    value={value.text}
                    onChange={(text) =>
                      update({
                        about: {
                          ...content.about,
                          values: content.about.values.map((item, i) => (i === index ? { ...item, text } : item))
                        }
                      })
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
        <h3 className="text-sm font-extrabold text-slate-900">Our services</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Section label" value={content.services.label} onChange={(label) => update({ services: { ...content.services, label } })} />
          <Field label="Heading" value={content.services.title} onChange={(title) => update({ services: { ...content.services, title } })} />
          <TextField label="Intro text" className="sm:col-span-2" value={content.services.subtitle} onChange={(subtitle) => update({ services: { ...content.services, subtitle } })} />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {content.services.items.map((item, index) => (
            <div key={index} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Service {index + 1}</div>
              <div className="mt-3">
                <ImageField
                  label="Service image"
                  value={item.image}
                  onChange={(image) =>
                    update({
                      services: {
                        ...content.services,
                        items: content.services.items.map((service, i) => (i === index ? { ...service, image } : service))
                      }
                    })
                  }
                />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Field
                  label="Category"
                  value={item.category}
                  onChange={(category) =>
                    update({
                      services: {
                        ...content.services,
                        items: content.services.items.map((service, i) => (i === index ? { ...service, category } : service))
                      }
                    })
                  }
                />
                <Field
                  label="Title"
                  value={item.title}
                  onChange={(title) =>
                    update({
                      services: {
                        ...content.services,
                        items: content.services.items.map((service, i) => (i === index ? { ...service, title } : service))
                      }
                    })
                  }
                />
                <TextField
                  label="Description"
                  className="sm:col-span-2"
                  value={item.description}
                  onChange={(description) =>
                    update({
                      services: {
                        ...content.services,
                        items: content.services.items.map((service, i) => (i === index ? { ...service, description } : service))
                      }
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-extrabold text-slate-900">Why patients choose us</h3>
        <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ImageField
            label="Why choose us image"
            value={content.why.image}
            onChange={(image) => update({ why: { ...content.why, image } })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Section label" value={content.why.label} onChange={(label) => update({ why: { ...content.why, label } })} />
            <Field label="Heading" value={content.why.title} onChange={(title) => update({ why: { ...content.why, title } })} />
            <TextField label="Intro text" className="sm:col-span-2" value={content.why.body} onChange={(body) => update({ why: { ...content.why, body } })} />
            {content.why.points.map((point, index) => (
              <div key={index} className="sm:col-span-2">
                <Field
                  label={`Patient promise ${index + 1}`}
                  value={point}
                  onChange={(value) =>
                    update({
                      why: {
                        ...content.why,
                        points: content.why.points.map((item, i) => (i === index ? value : item))
                      }
                    })
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
        <h3 className="text-sm font-extrabold text-slate-900">Health programmes</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Section label" value={content.programmes.label} onChange={(label) => update({ programmes: { ...content.programmes, label } })} />
          <Field label="Heading" value={content.programmes.title} onChange={(title) => update({ programmes: { ...content.programmes, title } })} />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          {content.programmes.items.map((item, index) => (
            <div key={index} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Programme {index + 1}</div>
              <div className="mt-3">
                <ImageField
                  label="Programme image"
                  value={item.image}
                  onChange={(image) =>
                    update({
                      programmes: {
                        ...content.programmes,
                        items: content.programmes.items.map((programme, i) => (i === index ? { ...programme, image } : programme))
                      }
                    })
                  }
                />
              </div>
              <div className="mt-3 grid gap-2">
                <Field
                  label="Tag"
                  value={item.tag}
                  onChange={(tag) =>
                    update({
                      programmes: {
                        ...content.programmes,
                        items: content.programmes.items.map((programme, i) => (i === index ? { ...programme, tag } : programme))
                      }
                    })
                  }
                />
                <Field
                  label="Title"
                  value={item.title}
                  onChange={(title) =>
                    update({
                      programmes: {
                        ...content.programmes,
                        items: content.programmes.items.map((programme, i) => (i === index ? { ...programme, title } : programme))
                      }
                    })
                  }
                />
                <TextField
                  label="Description"
                  value={item.description}
                  onChange={(description) =>
                    update({
                      programmes: {
                        ...content.programmes,
                        items: content.programmes.items.map((programme, i) => (i === index ? { ...programme, description } : programme))
                      }
                    })
                  }
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-extrabold text-slate-900">Contact details</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Heading" value={content.contact.title} onChange={(title) => update({ contact: { ...content.contact, title } })} />
          <Field label="Phone" value={content.contact.phone} onChange={(phone) => update({ contact: { ...content.contact, phone } })} />
          <TextField label="Intro text" className="sm:col-span-2" value={content.contact.subtitle} onChange={(subtitle) => update({ contact: { ...content.contact, subtitle } })} />
          <Field label="Email" value={content.contact.email} onChange={(email) => update({ contact: { ...content.contact, email } })} />
          <Field label="Address" value={content.contact.address} onChange={(address) => update({ contact: { ...content.contact, address } })} />
          <Field label="Opening hours" value={content.contact.hours} onChange={(hours) => update({ contact: { ...content.contact, hours } })} />
        </div>
      </section>
    </div>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}> = ({ label, value, onChange, className = '' }) => (
  <label className={`block text-[10px] font-bold text-slate-600 ${className}`}>
    {label}
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
    />
  </label>
);

const TextField: React.FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}> = ({ label, value, onChange, className = '' }) => (
  <label className={`block text-[10px] font-bold text-slate-600 ${className}`}>
    {label}
    <textarea
      rows={3}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
    />
  </label>
);
