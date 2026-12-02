import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { DEFAULT_WEBSITE_CONTENT, type WebsiteContent } from '../../config/websiteContent';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  FlaskConical,
  HeartPulse,
  Mail,
  MapPin,
  Menu,
  Microscope,
  Phone,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  TestTubes,
  X
} from 'lucide-react';
import specialistImg from '../../assets/images/specialist_efua_boakye_1794928450732.jpg';

interface MarketingSiteProps {
  onStaffLogin: () => void;
}

const NAV_LINKS = [
  { href: '#home', label: 'Home' },
  { href: '#about', label: 'About' },
  { href: '#services', label: 'Services' },
  { href: '#process', label: 'How it works' },
  { href: '#programmes', label: 'Health programmes' },
  { href: '#insights', label: 'Insights' },
  { href: '#contact', label: 'Contact' }
];

const PROCESS = [
  {
    number: '01',
    title: 'Request your test',
    description:
      'Book online, call the facility, or arrive with a referral from your clinician. We confirm the right test and preparation.'
  },
  {
    number: '02',
    title: 'Visit the facility',
    description:
      'Our reception and clinical team guide you through registration, sample collection or imaging with minimal waiting.'
  },
  {
    number: '03',
    title: 'Receive clear results',
    description:
      'Verified reports are released securely, with follow-up support and clinician access where authorised.'
  }
];

const INSIGHTS = [
  {
    category: 'Laboratory',
    title: 'Understanding your full blood count',
    excerpt: 'What the main blood count markers mean, and why your clinician looks at the pattern, not one number.',
    read: '5 min read'
  },
  {
    category: 'Imaging',
    title: 'Preparing for an ultrasound scan',
    excerpt: 'When to fast, when to drink water, and what to bring to your appointment.',
    read: '4 min read'
  },
  {
    category: 'Wellness',
    title: 'Why fasting matters before a blood test',
    excerpt: 'A simple guide to preparing for glucose, lipid and other fasting blood investigations.',
    read: '3 min read'
  }
];

export const MarketingSite: React.FC<MarketingSiteProps> = ({ onStaffLogin }) => {
  const { systemBranding } = useApp();
  const storedContent = systemBranding.websiteContent as Partial<WebsiteContent> | undefined;
  const content: WebsiteContent = {
    hero: { ...DEFAULT_WEBSITE_CONTENT.hero, ...(storedContent?.hero || {}) },
    about: { ...DEFAULT_WEBSITE_CONTENT.about, ...(storedContent?.about || {}) },
    services: { ...DEFAULT_WEBSITE_CONTENT.services, ...(storedContent?.services || {}) },
    why: { ...DEFAULT_WEBSITE_CONTENT.why, ...(storedContent?.why || {}) },
    programmes: { ...DEFAULT_WEBSITE_CONTENT.programmes, ...(storedContent?.programmes || {}) },
    contact: { ...DEFAULT_WEBSITE_CONTENT.contact, ...(storedContent?.contact || {}) }
  };
  const hero = content.hero;
  const about = content.about;
  const services = content.services.items;
  const why = content.why;
  const programmes = content.programmes.items;
  const contact = content.contact;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [siteStatus, setSiteStatus] = useState<'checking' | 'open' | 'maintenance'>('checking');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const year = new Date().getFullYear();

  useEffect(() => {
    let active = true;
    fetch('/api/system/operating-mode', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'TeapCare-SPA' }
    })
      .then((response) => response.json())
      .then((data: { operatingMode?: { mode?: string; message?: string } }) => {
        if (!active) return;
        if (data?.operatingMode?.mode === 'maintenance') {
          setMaintenanceMessage(
            data.operatingMode.message ||
              'The website is temporarily under maintenance. Please try again shortly.'
          );
          setSiteStatus('maintenance');
          return;
        }
        setSiteStatus('open');
      })
      .catch(() => {
        if (active) setSiteStatus('open');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (siteStatus !== 'open') return;
    const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    const target =
      path === '/about'
        ? '#about'
        : path === '/contact'
        ? '#contact'
        : path === '/features'
        ? '#services'
        : '';
    if (target) {
      window.setTimeout(() => {
        document.querySelector(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [siteStatus]);

  const goToContact = () => {
    setMobileOpen(false);
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submitEnquiry = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await fetch('/api/public/callback-request', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'TeapCare-SPA'
        },
        body: JSON.stringify({
          name: String(formData.get('name') || ''),
          phone: String(formData.get('phone') || ''),
          email: String(formData.get('email') || ''),
          service: String(formData.get('service') || ''),
          message: String(formData.get('message') || '')
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setSubmitError(
          (data as { error?: string }).error || 'Your enquiry could not be sent. Please call the facility.'
        );
        setSubmitting(false);
        return;
      }
      setSubmitted(true);
      setSubmitting(false);
      form.reset();
    } catch {
      setSubmitError('Unable to reach the facility. Please call us directly.');
      setSubmitting(false);
    }
  };

  if (siteStatus === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06203f] px-4 text-white">
        <div className="text-center">
          <ScanLine className="mx-auto h-8 w-8 animate-pulse text-teal-300" />
          <div className="mt-4 text-sm font-bold">Preparing Focus Medical Diagnostics…</div>
        </div>
      </div>
    );
  }

  if (siteStatus === 'maintenance') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#06203f] px-4 text-white">
        <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white/[0.06] p-8 text-center shadow-2xl">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <div className="mt-5 text-[10px] font-extrabold uppercase tracking-[0.24em] text-teal-300">
            System under maintenance
          </div>
          <h1 className="mt-3 text-2xl font-extrabold">We’ll be back shortly.</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">{maintenanceMessage}</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <a
              href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-bold text-white"
            >
              <Phone className="h-4 w-4" /> {contact.phone}
            </a>
            <button
              type="button"
              onClick={onStaffLogin}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-xs font-bold text-white"
            >
              Staff Portal <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-5 text-[10px] text-slate-400">
            The website is unavailable while maintenance mode is active. Existing facility operations resume when the
            super administrator restores service.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen scroll-smooth bg-[#f7faf8] font-sans text-slate-800">
      {/* Utility bar */}
      <div className="bg-[#06203f] text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2 text-[11px] font-medium sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3 w-3 text-teal-300" /> {contact.phone}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3 w-3 text-teal-300" /> {contact.email}
            </span>
            <span className="hidden items-center gap-1.5 sm:inline-flex">
              <MapPin className="h-3 w-3 text-teal-300" /> {contact.address}
            </span>
          </div>
          <button
            type="button"
            onClick={onStaffLogin}
            className="inline-flex items-center gap-1.5 self-start font-bold text-teal-200 transition hover:text-white sm:self-auto"
          >
            Staff Portal <ArrowUpRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <a href="#home" className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0f766e] text-white shadow-md shadow-teal-900/20">
              <ScanLine className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-extrabold leading-tight tracking-tight text-[#0b2545]">
                Focus Medical Diagnostics
              </span>
              <span className="block text-[9px] font-bold uppercase tracking-[0.2em] text-teal-700">
                Laboratory · Imaging · Care
              </span>
            </span>
          </a>

          <nav className="hidden items-center gap-5 xl:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-[12px] font-bold text-slate-600 transition hover:text-teal-700"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goToContact}
              className="hidden items-center gap-1.5 rounded-xl bg-[#0f766e] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-800 sm:inline-flex"
            >
              <CalendarDays className="h-3.5 w-3.5" /> Book a test
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 xl:hidden"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-100 bg-white px-4 py-4 xl:hidden">
            <nav className="grid gap-1">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-bold text-slate-700 hover:bg-teal-50 hover:text-teal-800"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <button
              type="button"
              onClick={goToContact}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0f766e] px-4 py-2.5 text-xs font-bold text-white"
            >
              <CalendarDays className="h-3.5 w-3.5" /> Book a test
            </button>
            <button
              type="button"
              onClick={onStaffLogin}
              className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700"
            >
              Staff Portal <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section id="home" className="relative isolate overflow-hidden bg-[#06203f]">
          <img
            src={hero.image}
            alt="Focus Medical Diagnostics clinical facility"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#06203f] via-[#06203f]/90 to-[#06203f]/30" />
          <div className="absolute -right-20 top-20 h-72 w-72 rounded-full border border-teal-400/20" />
          <div className="absolute -right-8 top-36 h-40 w-40 rounded-full border border-lime-300/20" />

          <div className="relative mx-auto grid max-w-7xl items-end gap-10 px-4 pb-16 pt-20 sm:px-6 sm:pb-20 sm:pt-28 lg:grid-cols-[1.2fr_0.8fr] lg:px-8 lg:pb-24 lg:pt-32">
            <div className="max-w-3xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-300/30 bg-teal-400/10 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-teal-200">
                <Sparkles className="h-3.5 w-3.5" /> {hero.eyebrow}
              </div>
              <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
                {hero.title}
                <span className="block text-teal-300">{hero.highlight}</span>
              </h1>
              <p className="mt-5 max-w-2xl text-sm leading-relaxed text-slate-200 sm:text-base">
                {hero.subtitle}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={goToContact}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-teal-950/30 transition hover:bg-teal-400"
                >
                  {hero.primaryCta} <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#services"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-5 py-3 text-sm font-bold text-white transition hover:border-teal-300 hover:text-teal-200"
                >
                  {hero.secondaryCta} <ChevronDownIcon />
                </a>
              </div>
              <div className="mt-9 flex flex-wrap gap-x-7 gap-y-3 text-[11px] font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-300" /> Traceable diagnostic records
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-teal-300" /> Clear turnaround updates
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Stethoscope className="h-3.5 w-3.5 text-teal-300" /> Clinician-supported care
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur sm:p-6">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-lime-200">Need a test?</div>
              <div className="mt-2 text-xl font-extrabold text-white">Start with a conversation.</div>
              <p className="mt-2 text-xs leading-relaxed text-slate-200">
                Tell us what you need. Our team will confirm the right test, preparation and appointment time.
              </p>
              <div className="mt-5 space-y-3">
                <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/20 text-teal-200">
                    <Phone className="h-4 w-4" />
                  </span>
                  {contact.phone}
                </a>
                <a href={`mailto:${contact.email}`} className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/20 text-teal-200">
                    <Mail className="h-4 w-4" />
                  </span>
                  {contact.email}
                </a>
                <div className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-white">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/20 text-teal-200">
                    <Clock className="h-4 w-4" />
                  </span>
                  {contact.hours}
                </div>
              </div>
            </div>
          </div>

          <div className="relative border-t border-white/10 bg-[#051a33]/90">
            <div className="mx-auto grid max-w-7xl grid-cols-2 gap-4 px-4 py-5 sm:grid-cols-4 sm:px-6 lg:px-8">
              {[
                { icon: Microscope, value: 'Laboratory', label: 'Haematology, chemistry and more' },
                { icon: ScanLine, value: 'Imaging', label: 'X-ray, ultrasound and specialist scans' },
                { icon: ShieldCheck, value: 'Traceable', label: 'Every result linked to its record' },
                { icon: HeartPulse, value: 'Patient-first', label: 'Clear guidance at every step' }
              ].map((item) => (
                <div key={item.value} className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
                    <item.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-white">{item.value}</div>
                    <div className="text-[10px] leading-snug text-slate-300">{item.label}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* About */}
        <section id="about" className="relative overflow-hidden bg-white py-20 sm:py-24">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
            <div className="relative">
              <div className="absolute -left-4 -top-4 h-24 w-24 rounded-2xl border border-teal-200" />
              <img
                src={about.image}
                alt="Focus Medical Diagnostics care team"
                className="relative z-10 aspect-[4/3] w-full rounded-2xl object-cover shadow-2xl shadow-slate-900/15"
              />
              <div className="absolute -bottom-6 right-4 z-20 rounded-2xl bg-[#0f766e] px-5 py-4 text-white shadow-xl">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-teal-100">Our promise</div>
                <div className="mt-1 text-sm font-extrabold">Care behind every result.</div>
              </div>
            </div>

            <div>
              <SectionLabel>{about.label}</SectionLabel>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#0b2545] sm:text-4xl">
                {about.title}
              </h2>
              <p className="mt-5 text-sm leading-relaxed text-slate-600">{about.body}</p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{about.secondaryBody}</p>

              <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {about.values.map((item) => (
                  <div key={item.title} className="rounded-xl border border-slate-200 bg-[#f8fbfa] p-4">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#0b2545]">
                      <BadgeCheck className="h-4 w-4 text-teal-700" /> {item.title}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">{item.text}</p>
                  </div>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap gap-3">
                <a
                  href="#services"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0f766e] px-5 py-3 text-xs font-bold text-white transition hover:bg-teal-800"
                >
                  More about our services <ArrowRight className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={goToContact}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-5 py-3 text-xs font-bold text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                >
                  Talk to our team
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" className="bg-[#f7faf8] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <SectionLabel>{content.services.label}</SectionLabel>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#0b2545] sm:text-4xl">
                {content.services.title}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">{content.services.subtitle}</p>
            </div>

            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((service, index) => {
                const ServiceIcon = [TestTubes, ScanLine, HeartPulse, Microscope, FlaskConical, Activity][
                  index % 6
                ];
                return (
                  <article
                    key={service.title}
                    className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-teal-200 hover:shadow-xl"
                  >
                    <div className="relative h-44 overflow-hidden">
                      <img
                        src={service.image}
                        alt={service.title}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.16em] text-teal-800 backdrop-blur">
                        {service.category}
                      </span>
                      <span className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f766e] text-white shadow-lg">
                        <ServiceIcon className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="p-5">
                      <h3 className="text-base font-extrabold text-[#0b2545]">{service.title}</h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">{service.description}</p>
                      <button
                        type="button"
                        onClick={goToContact}
                        className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-extrabold text-teal-700 transition group-hover:gap-2.5"
                      >
                        Ask about this service <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Process */}
        <section id="process" className="relative overflow-hidden bg-[#0b2545] py-20 text-white sm:py-24">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full border border-teal-300/15" />
          <div className="absolute -bottom-32 -left-20 h-80 w-80 rounded-full border border-lime-300/10" />
          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="grid items-end gap-8 lg:grid-cols-[0.9fr_1.1fr]">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.24em] text-teal-300">How it works</div>
                <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                  Simple, guided, and built around your time.
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-slate-300">
                Whether you are visiting for a routine blood test, a scan, or a corporate screening programme, our
                team keeps the process clear from booking to report.
              </p>
            </div>

            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {PROCESS.map((step) => (
                <div
                  key={step.number}
                  className="relative rounded-2xl border border-white/10 bg-white/[0.06] p-6 backdrop-blur-sm"
                >
                  <div className="text-4xl font-extrabold text-teal-300/40">{step.number}</div>
                  <h3 className="mt-3 text-lg font-extrabold">{step.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300">{step.description}</p>
                  <div className="mt-5 h-px w-full bg-gradient-to-r from-teal-400/40 to-transparent" />
                  <div className="mt-3 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-lime-200">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Patient-first
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Specialties / trust */}
        <section className="bg-white py-20 sm:py-24">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <SectionLabel>{why.label}</SectionLabel>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#0b2545] sm:text-4xl">
                {why.title}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600">{why.body}</p>
              <div className="mt-6 space-y-3">
                {why.points.map((point) => (
                  <div key={point} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#f8fbfa] p-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                    <span className="text-xs font-semibold text-slate-700">{point}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={goToContact}
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#0f766e] px-5 py-3 text-xs font-bold text-white transition hover:bg-teal-800"
              >
                Request a quote <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="relative">
              <img
                src={why.image}
                alt="Diagnostic workstation"
                className="aspect-[5/4] w-full rounded-2xl object-cover shadow-2xl shadow-slate-900/15"
              />
              <div className="absolute -left-4 bottom-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:-left-6">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="text-xs font-extrabold text-[#0b2545]">Verified reports</div>
                    <div className="text-[10px] text-slate-500">Secure and traceable</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Programmes */}
        <section id="programmes" className="bg-[#f7faf8] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <SectionLabel>{content.programmes.label}</SectionLabel>
                <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#0b2545] sm:text-4xl">
                  {content.programmes.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={goToContact}
                className="inline-flex w-fit items-center gap-2 text-xs font-extrabold text-teal-700 hover:text-teal-900"
              >
                Discuss a programme <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {programmes.map((programme) => (
                <article
                  key={programme.title}
                  className="group relative overflow-hidden rounded-2xl bg-[#0b2545] shadow-lg"
                >
                  <img
                    src={programme.image}
                    alt={programme.title}
                    className="h-72 w-full object-cover opacity-70 transition duration-500 group-hover:scale-105 group-hover:opacity-60"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#061a34] via-[#061a34]/60 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5">
                    <span className="rounded-full bg-teal-400/20 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.16em] text-teal-100">
                      {programme.tag}
                    </span>
                    <h3 className="mt-3 text-lg font-extrabold text-white">{programme.title}</h3>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-200">{programme.description}</p>
                    <button
                      type="button"
                      onClick={goToContact}
                      className="mt-4 inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.16em] text-lime-200"
                    >
                      Learn more <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonial */}
        <section className="bg-white py-20 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
            <SectionLabel center>Patient feedback</SectionLabel>
            <div className="mt-5 text-5xl font-serif text-teal-500/30">“</div>
            <blockquote className="-mt-4 text-xl font-bold leading-relaxed tracking-tight text-[#0b2545] sm:text-2xl">
              The team explained every step, from the preparation to the final report. I left understanding my results
              and what I needed to do next.
            </blockquote>
            <div className="mt-6 flex items-center justify-center gap-3">
              <img
                src={specialistImg}
                alt="Patient representative"
                className="h-10 w-10 rounded-full object-cover ring-2 ring-teal-100"
              />
              <div className="text-left">
                <div className="text-xs font-extrabold text-[#0b2545]">A Focus patient</div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Diagnostic visit
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Insights */}
        <section id="insights" className="bg-[#f7faf8] py-20 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <SectionLabel>Health insights</SectionLabel>
                <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight text-[#0b2545] sm:text-4xl">
                  Practical guidance before your visit.
                </h2>
              </div>
              <a href="#contact" className="inline-flex w-fit items-center gap-2 text-xs font-extrabold text-teal-700 hover:text-teal-900">
                Ask a question <ArrowUpRight className="h-4 w-4" />
              </a>
            </div>

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {INSIGHTS.map((article) => (
                <article key={article.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.16em] text-teal-700">
                      {article.category}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                      <Clock className="h-3 w-3" /> {article.read}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-extrabold leading-snug text-[#0b2545]">{article.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{article.excerpt}</p>
                  <button
                    type="button"
                    onClick={goToContact}
                    className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-extrabold text-teal-700"
                  >
                    Ask about this <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section id="contact" className="relative overflow-hidden bg-[#06203f] py-20 text-white sm:py-24">
          <div className="absolute inset-y-0 right-0 hidden w-1/2 lg:block">
            <img src={hero.image} alt="" className="h-full w-full object-cover opacity-20" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#06203f] via-[#06203f]/80 to-transparent" />
          </div>
          <div className="relative mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.24em] text-teal-300">Contact us</div>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {contact.title}
              </h2>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300">{contact.subtitle}</p>

              <div className="mt-8 space-y-3">
                <ContactLine
                  icon={Phone}
                  label="Call us"
                  value={contact.phone}
                  href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
                />
                <ContactLine icon={Mail} label="Email" value={contact.email} href={`mailto:${contact.email}`} />
                <ContactLine icon={MapPin} label="Location" value={contact.address} />
                <ContactLine icon={Clock} label="Opening hours" value={contact.hours} />
              </div>

              <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-xs leading-relaxed text-slate-300">
                <div className="font-extrabold text-white">Already a patient?</div>
                <p className="mt-1">
                  Results are released securely after verification. Contact the facility if you need help accessing a
                  report.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white p-5 text-slate-900 shadow-2xl sm:p-7">
              <h3 className="text-lg font-extrabold text-[#0b2545]">Request a call back</h3>
              <p className="mt-1 text-[11px] text-slate-500">
                Complete the form and our team will contact you.
              </p>
              {submitted && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  Thank you. Your callback request has been received by the facility team.
                </div>
              )}
              {submitError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                  {submitError}
                </div>
              )}
              <form onSubmit={submitEnquiry} className="mt-5 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[11px] font-bold text-slate-600">
                    Full name
                    <input
                      required
                      name="name"
                      placeholder="Your name"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </label>
                  <label className="text-[11px] font-bold text-slate-600">
                    Phone number
                    <input
                      required
                      name="phone"
                      placeholder="+233..."
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-mono text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </label>
                </div>
                <label className="block text-[11px] font-bold text-slate-600">
                  Service of interest
                  <select
                    name="service"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    <option>General enquiry</option>
                    <option>Laboratory testing</option>
                    <option>Diagnostic imaging</option>
                    <option>Ultrasound</option>
                    <option>Corporate wellness</option>
                  </select>
                </label>
                <label className="block text-[11px] font-bold text-slate-600">
                  Message
                  <textarea
                    rows={3}
                    name="message"
                    placeholder="Tell us what you need help with…"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f766e] px-4 py-3 text-xs font-extrabold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Sending…' : 'Send request'} <ArrowRight className="h-4 w-4" />
                </button>
                <p className="text-center text-[9px] leading-relaxed text-slate-400">
                  Do not include urgent medical information in this form. For urgent concerns, call the facility.
                </p>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#04172d] text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.3fr_0.7fr_0.7fr_1fr] lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                <ScanLine className="h-5 w-5" />
              </span>
              <div>
                <div className="text-sm font-extrabold text-white">Focus Medical Diagnostics</div>
                <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-teal-300">
                  Laboratory · Imaging · Care
                </div>
              </div>
            </div>
            <p className="mt-4 max-w-sm text-xs leading-relaxed text-slate-400">
              Patient-centred diagnostic services for individuals, families, clinicians and organisations in Ghana.
            </p>
            <button
              type="button"
              onClick={onStaffLogin}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-[10px] font-bold text-white transition hover:border-teal-400 hover:text-teal-200"
            >
              Staff Portal <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <FooterColumn
            title="Quick links"
            links={[
              { label: 'About us', href: '#about' },
              { label: 'Our services', href: '#services' },
              { label: 'How it works', href: '#process' },
              { label: 'Contact', href: '#contact' }
            ]}
          />
          <FooterColumn
            title="Services"
            links={[
              { label: 'Laboratory testing', href: '#services' },
              { label: 'Diagnostic imaging', href: '#services' },
              { label: 'Ultrasound', href: '#services' },
              { label: 'Corporate wellness', href: '#services' }
            ]}
          />

          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white">Contact</div>
            <div className="mt-4 space-y-3 text-[11px] text-slate-400">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" /> {contact.address}
              </div>
              <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="flex items-start gap-2 hover:text-white">
                <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" /> {contact.phone}
              </a>
              <a href={`mailto:${contact.email}`} className="flex items-start gap-2 hover:text-white">
                <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" /> {contact.email}
              </a>
              <div className="flex items-start gap-2">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" /> {contact.hours}
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-[10px] text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <span>© {year} Focus Medical Diagnostics. All rights reserved.</span>
            <span>Developed by Epahubb Consult · epahubb.com · +233570364383</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

const SectionLabel: React.FC<{ children: React.ReactNode; center?: boolean }> = ({
  children,
  center
}) => (
  <div
    className={`inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.24em] text-teal-700 ${
      center ? 'justify-center' : ''
    }`}
  >
    <span className="h-px w-7 bg-teal-500" /> {children}
  </div>
);

const ContactLine: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  href?: string;
}> = ({ icon: Icon, label, value, href }) => {
  const content = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-400/10 text-teal-200">
        <Icon className="h-4 w-4" />
      </span>
      <span>
        <span className="block text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{label}</span>
        <span className="block text-xs font-semibold text-white">{value}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 transition hover:bg-white/[0.08]">
      {content}
    </a>
  ) : (
    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2.5">{content}</div>
  );
};

const FooterColumn: React.FC<{ title: string; links: Array<{ label: string; href: string }> }> = ({
  title,
  links
}) => (
  <div>
    <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white">{title}</div>
    <div className="mt-4 space-y-2.5">
      {links.map((link) => (
        <a
          key={link.label}
          href={link.href}
          className="block text-[11px] text-slate-400 transition hover:text-teal-200"
        >
          {link.label}
        </a>
      ))}
    </div>
  </div>
);

const ChevronDownIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
    <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
