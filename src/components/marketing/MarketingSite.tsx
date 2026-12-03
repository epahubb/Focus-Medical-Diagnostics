import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { DEFAULT_WEBSITE_CONTENT, type WebsiteContent } from '../../config/websiteContent';
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Facebook,
  FlaskConical,
  HeartPulse,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  Microscope,
  Phone,
  ScanLine,
  ShieldCheck,
  Star,
  TestTubes,
  Twitter,
  X
} from 'lucide-react';
import specialistImg from '../../assets/images/specialist_efua_boakye_1794928450732.jpg';
import doctorAmaImg from '../../assets/images/doctor_ama_osei_1794692047962.jpg';
import doctorDavidImg from '../../assets/images/doctor_david_appiah_1794692049679.jpg';
import './marketing.css';

interface MarketingSiteProps {
  onStaffLogin: () => void;
}

const NAV_LINKS = [
  { id: 'home', label: 'Home' },
  { id: 'about', label: 'About us' },
  { id: 'services', label: 'Our services' },
  { id: 'process', label: 'How it works' },
  { id: 'case-studies', label: 'Case studies' },
  { id: 'insights', label: 'Insights' },
  { id: 'contact', label: 'Contact' }
];

const QUICK_LINKS = [
  { id: 'about', label: 'About Focus Medical' },
  { id: 'services', label: 'Our Services' },
  { id: 'case-studies', label: 'Latest Case Studies' }
];

const PROCESS = [
  {
    number: '01',
    title: 'Request your test',
    description:
      'Book online, call the facility, or arrive with a referral from your clinician. We confirm the right test, the preparation and a convenient appointment time.'
  },
  {
    number: '02',
    title: 'Visit the facility',
    description:
      'Reception and our clinical team guide you through registration, sample collection or imaging with minimal waiting and clear communication at every step.'
  },
  {
    number: '03',
    title: 'Receive clear results',
    description:
      'Verified reports are released securely to you and, where authorised, to your clinician — with follow-up support if you need help understanding them.'
  }
];

const TESTIMONIALS = [
  {
    name: 'Ama Owusu',
    role: 'Annual health screening patient',
    avatar: doctorAmaImg,
    quote:
      'The team explained the preparation, the tests and the results in language I understood. I left knowing exactly what to do next, not carrying a folder of numbers I could not read.'
  },
  {
    name: 'Kwame Mensah',
    role: 'Corporate wellness client',
    avatar: doctorDavidImg,
    quote:
      'We screened our entire team in one morning. The coordination was calm, the reports arrived on time, and the follow-up advice helped our staff take real action.'
  },
  {
    name: 'Efua Boakye',
    role: 'Referring clinician',
    avatar: specialistImg,
    quote:
      'Reports are clear, traceable and released without unnecessary delay. That reliability is what I need when I am making decisions for my patients.'
  }
];

const LOGOS = [
  'FOCUS LAB',
  'ACCRA IMAGING',
  'HEALTHPLUS',
  'MEDTRUST',
  'CITYCARE',
  'DIAGNOLAB',
  'WELLNESS GH',
  'CLINILAB'
];

const ARTICLES = [
  {
    category: 'Laboratory',
    title: 'Understanding your full blood count',
    date: 'August 8, 2025',
    meta: '5 min read'
  },
  {
    category: 'Imaging',
    title: 'Preparing for an ultrasound scan',
    date: 'February 18, 2025',
    meta: '4 min read'
  },
  {
    category: 'Wellness',
    title: 'Why fasting matters before a blood test',
    date: 'January 21, 2025',
    meta: '3 min read'
  }
];

const SERVICE_ICONS: Array<React.ComponentType<{ className?: string }>> = [
  Microscope,
  ScanLine,
  HeartPulse,
  FlaskConical,
  TestTubes,
  Activity
];

export const MarketingSite: React.FC<MarketingSiteProps> = ({ onStaffLogin }) => {
  const { systemBranding } = useApp();
  const storedContent = systemBranding.websiteContent as Partial<WebsiteContent> | undefined;
  const content: WebsiteContent = {
    hero: { ...DEFAULT_WEBSITE_CONTENT.hero, ...(storedContent?.hero || {}) },
    about: { ...DEFAULT_WEBSITE_CONTENT.about, ...(storedContent?.about || {}) },
    services: {
      ...DEFAULT_WEBSITE_CONTENT.services,
      ...(storedContent?.services || {}),
      items:
        storedContent?.services?.items && storedContent.services.items.length > 0
          ? storedContent.services.items
          : DEFAULT_WEBSITE_CONTENT.services.items
    },
    why: { ...DEFAULT_WEBSITE_CONTENT.why, ...(storedContent?.why || {}) },
    programmes: {
      ...DEFAULT_WEBSITE_CONTENT.programmes,
      ...(storedContent?.programmes || {}),
      items:
        storedContent?.programmes?.items && storedContent.programmes.items.length > 0
          ? storedContent.programmes.items
          : DEFAULT_WEBSITE_CONTENT.programmes.items
    },
    contact: { ...DEFAULT_WEBSITE_CONTENT.contact, ...(storedContent?.contact || {}) }
  };

  const hero = content.hero;
  const about = content.about;
  const services = content.services.items;
  const why = content.why;
  const programmes = content.programmes.items;
  const contact = content.contact;
  const brandName = systemBranding.systemName?.trim() || 'Focus Medical Diagnostics';
  const brandTagline = systemBranding.systemTagline?.trim() || 'Diagnostics';
  const brandLogoUrl = systemBranding.logoUrl?.trim() || '';

  const [mobileOpen, setMobileOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [siteStatus, setSiteStatus] = useState<'checking' | 'open' | 'maintenance'>('checking');
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [slide, setSlide] = useState(0);
  const [activeValue, setActiveValue] = useState(0);
  const [testimonial, setTestimonial] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const lastScrollRef = useRef(0);
  const [progress, setProgress] = useState(0);
  const [newsletterDone, setNewsletterDone] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const year = new Date().getFullYear();

  const slides = [hero.image, services[1]?.image || hero.image, why.image].filter(Boolean);
  const caseStudies = [
    ...programmes.map((item) => ({ tag: item.tag, title: item.title, image: item.image })),
    ...services.slice(0, 5).map((item) => ({ tag: item.category, title: item.title, image: item.image }))
  ].slice(0, 8);

  /* Operating mode -------------------------------------------------- */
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

  /* Deep links ------------------------------------------------------ */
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
      }, 120);
    }
  }, [siteStatus]);

  /* Scroll reveal --------------------------------------------------- */
  useEffect(() => {
    if (siteStatus !== 'open') return;
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('.marketing-site .ms-reveal:not(.is-in)')
    );
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-in'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [siteStatus]);

  /* Header + back to top ------------------------------------------- */
  useEffect(() => {
    const onScroll = () => {
      const current = window.scrollY;
      const previous = lastScrollRef.current;
      setScrolled(current > 70);
      setShowTop(current > 620);
      if (Math.abs(current - previous) > 6) {
        setHeaderHidden(current > 220 && current > previous);
        lastScrollRef.current = current;
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* Lock body while menu is open ----------------------------------- */
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  /* Hero slideshow -------------------------------------------------- */
  useEffect(() => {
    if (siteStatus !== 'open' || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setSlide((current) => (current + 1) % slides.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [siteStatus, slides.length]);

  /* Testimonial rotation ------------------------------------------- */
  useEffect(() => {
    const timer = window.setInterval(() => {
      setTestimonial((current) => (current + 1) % TESTIMONIALS.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  const scrollToId = (id: string) => {
    setMobileOpen(false);
    if (id === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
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

  const moveCarousel = (direction: 1 | -1) => {
    const node = carouselRef.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.min(340, node.clientWidth * 0.8), behavior: 'smooth' });
  };

  const onCarouselScroll = () => {
    const node = carouselRef.current;
    if (!node) return;
    const max = node.scrollWidth - node.clientWidth;
    setProgress(max <= 0 ? 100 : Math.round((node.scrollLeft / max) * 100));
  };

  if (siteStatus === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#031b4e] px-4 text-white">
        <div className="text-center">
          {brandLogoUrl ? (
            <img
              src={brandLogoUrl}
              alt={`${brandName} logo`}
              referrerPolicy="no-referrer"
              className="mx-auto h-16 w-auto max-w-[240px] rounded-xl bg-white/95 object-contain p-2"
            />
          ) : (
            <FlaskConical className="mx-auto h-9 w-9 animate-pulse text-white/80" />
          )}
          <div className="mt-4 text-xs font-semibold uppercase tracking-[0.28em]">
            Preparing {brandName}…
          </div>
        </div>
      </div>
    );
  }

  if (siteStatus === 'maintenance') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#031b4e] px-4 text-white">
        <div className="w-full max-w-lg border border-white/15 bg-white/[0.04] p-8 text-center shadow-2xl">
          {brandLogoUrl && (
            <img
              src={brandLogoUrl}
              alt={`${brandName} logo`}
              referrerPolicy="no-referrer"
              className="mx-auto mb-4 h-14 w-auto max-w-[220px] rounded-lg bg-white/95 object-contain p-2"
            />
          )}
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/25 text-amber-300">
            <ShieldCheck className="h-7 w-7" />
          </span>
          <div className="mt-5 text-[10px] font-bold uppercase tracking-[0.28em] text-white/70">
            System under maintenance
          </div>
          <h1 className="mt-3 text-3xl font-light">We’ll be back shortly.</h1>
          <p className="mt-3 text-sm leading-relaxed text-white/70">{maintenanceMessage}</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <a
              href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
              className="inline-flex items-center justify-center gap-2 bg-[#2a65c1] px-4 py-2.5 text-xs font-bold text-white"
            >
              <Phone className="h-4 w-4" /> {contact.phone}
            </a>
            <button
              type="button"
              onClick={onStaffLogin}
              className="inline-flex items-center justify-center gap-2 border border-white/25 px-4 py-2.5 text-xs font-bold text-white"
            >
              Staff Portal <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-5 text-[10px] text-white/45">
            The website is unavailable while maintenance mode is active. Existing facility operations resume when the
            super administrator restores service.
          </p>
        </div>
      </div>
    );
  }

  const activeVal = about.values[activeValue] || about.values[0];

  return (
    <div className="marketing-site relative min-h-screen overflow-x-hidden">
      <a href="#home" className="sr-only focus:not-sr-only">
        Skip to content
      </a>

      {/* Header */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
          headerHidden ? '-translate-y-full' : 'translate-y-0'
        } ${
          scrolled
            ? 'border-b border-white/10 bg-[#031b4e]/95 py-3 shadow-[0_18px_40px_-30px_rgba(3,27,78,.9)] backdrop-blur'
            : 'bg-transparent py-5 sm:py-7'
        }`}
      >
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-5 sm:px-8">
          <button type="button" onClick={() => scrollToId('home')} className="flex items-center gap-3 text-left">
            <BrandIdentity logoUrl={brandLogoUrl} name={brandName} tagline={brandTagline} />
          </button>

          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToId('contact')}
              className="hidden items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/85 transition hover:text-white sm:inline-flex"
            >
              Book a test <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="group flex items-center gap-3 text-white"
            >
              <span className="hidden text-[10px] font-semibold uppercase tracking-[0.28em] text-white/70 sm:block">
                Menu
              </span>
              <span className="flex h-10 w-11 flex-col items-end justify-center gap-[6px]">
                <span className="h-[2px] w-8 bg-white transition-all duration-300 group-hover:w-9" />
                <span className="h-[2px] w-6 bg-white transition-all duration-300 group-hover:w-9" />
                <span className="h-[2px] w-8 bg-white transition-all duration-300 group-hover:w-5" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Full-screen menu */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-[#041f4f] text-white">
          <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between px-5 py-5 sm:px-8 sm:py-7">
            <BrandIdentity logoUrl={brandLogoUrl} name={brandName} tagline={brandTagline} />
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 transition hover:rotate-90 hover:border-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="mx-auto grid w-full max-w-[1280px] flex-1 content-center gap-1 overflow-y-auto px-5 py-8 sm:px-8">
            {NAV_LINKS.map((link, index) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToId(link.id)}
                className="ms-menu-link group flex items-center justify-between border-b border-white/10 py-4 text-left"
                style={{ animationDelay: `${index * 60 + 80}ms` }}
              >
                <span className="flex items-baseline gap-4">
                  <span className="text-[10px] font-semibold tracking-[0.2em] text-white/40">
                    0{index + 1}
                  </span>
                  <span className="ms-display text-3xl font-light transition-transform duration-300 group-hover:translate-x-2 sm:text-4xl">
                    {link.label}
                  </span>
                </span>
                <ArrowUpRight className="h-5 w-5 text-white/40 transition group-hover:text-white" />
              </button>
            ))}
          </nav>

          <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4 border-t border-white/10 px-5 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <div className="flex flex-wrap gap-x-6 gap-y-2 text-[11px] text-white/60">
              <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2 hover:text-white">
                <Phone className="h-3.5 w-3.5" /> {contact.phone}
              </a>
              <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 hover:text-white">
                <Mail className="h-3.5 w-3.5" /> {contact.email}
              </a>
            </div>
            <button
              type="button"
              onClick={onStaffLogin}
              className="inline-flex items-center gap-2 self-start border border-white/25 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.16em] transition hover:bg-white hover:text-[#031b4e]"
            >
              Staff portal <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <main>
        {/* HERO */}
        <section id="home" className="ms-hero relative isolate overflow-hidden bg-[#031b4e]">
          {slides.map((image, index) => (
            <div key={`${image}-${index}`} className={`ms-hero-slide ${index === slide ? 'is-active' : ''}`}>
              <img
                src={image}
                alt="Focus Medical Diagnostics facility"
                loading={index === 0 ? 'eager' : 'lazy'}
                decoding="async"
              />
            </div>
          ))}
          <div className="absolute inset-0 bg-gradient-to-r from-[#031b4e]/92 via-[#062a5e]/68 to-[#0a3a78]/28" />
          <div className="absolute inset-0 bg-[#0b2c5f]/40" />

          <div className="relative mx-auto flex h-full max-w-[1280px] flex-col justify-center px-5 pb-28 pt-28 sm:px-8 sm:pb-32 sm:pt-36">
            <div key={slide} className="max-w-3xl">
              <div className="ms-hero-eyebrow flex items-center gap-3">
                <span className="text-[10px] font-semibold uppercase tracking-[0.3em] text-white/85 sm:text-[11px]">
                  {hero.eyebrow}
                </span>
                <span className="ms-arrow-nudge h-4 w-px bg-white/70" />
              </div>

              <h1 className="mt-6 text-white">
                <span className="ms-hero-line">
                  <span style={{ animationDelay: '120ms' }}>{hero.title}</span>
                </span>
                <span className="ms-hero-line">
                  <span style={{ animationDelay: '260ms' }} className="ms-hero-highlight font-semibold">
                    {hero.highlight}
                  </span>
                </span>
              </h1>

              <p className="ms-hero-sub mt-6 max-w-xl text-[13px] font-light leading-7 text-white/80 sm:text-sm">
                {hero.subtitle}
              </p>

              <div className="ms-hero-cta mt-9 flex flex-wrap items-center gap-6">
                <button
                  type="button"
                  onClick={() => scrollToId('contact')}
                  className="group inline-flex items-center gap-4 bg-[#2a65c1] px-7 py-4 text-[13px] font-semibold text-white transition-colors duration-300 hover:bg-white hover:text-[#031b4e]"
                >
                  {hero.primaryCta}
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToId('services')}
                  className="group inline-flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.16em] text-white/85 transition hover:text-white"
                >
                  {hero.secondaryCta}
                  <span className="h-px w-8 bg-white/50 transition-all duration-300 group-hover:w-12 group-hover:bg-white" />
                </button>
              </div>
            </div>

            <div className="mt-12 flex items-end justify-between gap-6 sm:mt-16">
              <div className="flex items-center gap-4">
                <span className="ms-display text-[22px] font-light text-white">0{slide + 1}</span>
                <div className="flex w-40 gap-2 sm:w-56">
                  {slides.map((_, index) => (
                    <button
                      key={index}
                      type="button"
                      aria-label={`Show slide ${index + 1}`}
                      onClick={() => setSlide(index)}
                      className={`ms-hero-counter-bar ${index === slide ? 'is-active' : ''}`}
                    >
                      <i />
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-medium tracking-[0.2em] text-white/50">
                  0{slides.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => scrollToId('about')}
                className="hidden items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/60 transition hover:text-white sm:inline-flex"
              >
                Scroll to explore <ArrowDown className="ms-bob h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {/* QUICK LINKS */}
        <section className="border-b border-[#031b4e]/10 bg-white">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 divide-y divide-[#031b4e]/10 px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-0">
            {QUICK_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToId(link.id)}
                className="group flex items-center justify-between gap-6 px-4 py-6 text-left transition-colors duration-300 hover:bg-[#eef4fc] sm:px-8"
              >
                <span className="ms-display text-[19px] font-normal text-[#031b4e] sm:text-[21px]">{link.label}</span>
                <ArrowDown className="h-5 w-5 shrink-0 text-[#031b4e] transition-all duration-300 group-hover:translate-y-1.5" />
              </button>
            ))}
          </div>
        </section>

        {/* ABOUT */}
        <section id="about" className="bg-white">
          <div className="mx-auto max-w-[1280px] px-5 pb-16 pt-16 sm:px-8 sm:pt-20">
            <div className="grid items-end gap-10 md:grid-cols-[1.02fr_0.98fr]">
              <div className="ms-reveal ms-left relative">
                <img
                  src={about.image}
                  alt="Focus Medical Diagnostics care team"
                  loading="lazy"
                  decoding="async"
                  className="aspect-[4/5] w-full max-w-[560px] object-cover sm:aspect-[5/6]"
                />
              </div>
              <div className="flex items-center justify-center pb-6 md:justify-end md:pb-10">
                <button
                  type="button"
                  onClick={() => scrollToId('services')}
                  aria-label="More about Focus Medical Diagnostics"
                  className="relative flex h-40 w-40 items-center justify-center sm:h-48 sm:w-48"
                >
                  <svg viewBox="0 0 200 200" className="ms-spin-slow absolute inset-0 h-full w-full">
                    <defs>
                      <path
                        id="ms-badge-circle"
                        d="M100,100 m-76,0 a76,76 0 1,1 152,0 a76,76 0 1,1 -152,0"
                        fill="none"
                      />
                    </defs>
                    <text fill="#031b4e" style={{ fontSize: 11, letterSpacing: '0.34em' }}>
                      <textPath href="#ms-badge-circle" startOffset="0">
                        MORE ABOUT US · MORE ABOUT US ·
                      </textPath>
                    </text>
                  </svg>
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#2a65c1] text-white shadow-lg shadow-[#2a65c1]/25">
                    <ArrowDown className="ms-bob h-6 w-6" />
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-[#eaf2fd]">
            <div className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 sm:py-20">
              <h2 className="ms-reveal max-w-5xl text-[#031b4e]">{about.title}</h2>

              <div className="mt-12 grid gap-10 md:grid-cols-[220px_minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16">
                <div className="ms-reveal ms-left">
                  <div className="inline-block border-b-2 border-[#031b4e] pb-2 text-[14px] font-semibold text-[#031b4e]">
                    Our values
                  </div>
                  <div className="mt-5 space-y-3">
                    {about.values.map((value, index) => (
                      <button
                        key={value.title}
                        type="button"
                        onClick={() => setActiveValue(index)}
                        className={`block text-left text-[15px] font-medium transition-all duration-300 ${
                          index === activeValue
                            ? 'translate-x-1 text-[#2a65c1]'
                            : 'text-[#8b98ad] hover:translate-x-1 hover:text-[#031b4e]'
                        }`}
                      >
                        {value.title}
                      </button>
                    ))}
                  </div>
                </div>

                <div key={activeValue} className="ms-quote-in">
                  <p className="text-[15px] leading-8 text-[#42566f]">{about.body}</p>
                  <p className="mt-4 text-[15px] leading-8 text-[#42566f]">{activeVal?.text}</p>
                  <p className="mt-4 text-[15px] leading-8 text-[#42566f]">{about.secondaryBody}</p>
                  <button
                    type="button"
                    onClick={() => scrollToId('services')}
                    className="group mt-8 inline-flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#031b4e]"
                  >
                    Explore our services
                    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5" />
                  </button>
                </div>
              </div>

              <div className="ms-reveal ms-zoom relative mt-16 overflow-hidden">
                <img
                  src={why.image}
                  alt="Diagnostic laboratory workstation"
                  loading="lazy"
                  decoding="async"
                  className="aspect-[16/9] w-full object-cover transition-transform duration-[1400ms] hover:scale-[1.03] sm:aspect-[16/8]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#031b4e]/92 via-[#031b4e]/45 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-10">
                  <div className="text-[9px] font-semibold uppercase tracking-[0.24em] text-white/60">
                    {why.label}
                  </div>
                  <h3 className="mt-2 max-w-xl text-white">{why.title}</h3>
                  <p className="mt-3 max-w-2xl text-[12px] leading-6 text-white/75">{why.body}</p>
                  <div className="mt-5 grid gap-2 sm:grid-cols-2">
                    {why.points.map((point) => (
                      <div key={point} className="flex items-start gap-2 text-[11px] font-medium text-white/85">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8fc0ff]" />
                        {point}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section id="services" className="relative overflow-hidden bg-[#4779c8] py-20 text-white sm:py-24">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/10" />
          <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full border border-white/10" />
          <div className="relative mx-auto max-w-[1180px] px-5 sm:px-8">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className="ms-reveal text-white">{content.services.title}</h2>
              <p className="ms-reveal mx-auto mt-5 max-w-xl text-[13px] leading-7 text-white/75">
                {content.services.subtitle}
              </p>
            </div>

            <div className="mt-14 grid gap-x-14 md:grid-cols-2 lg:gap-x-16">
              {services.map((service, index) => {
                const Icon = SERVICE_ICONS[index % SERVICE_ICONS.length];
                return (
                  <article
                    key={`${service.title}-${index}`}
                    className="ms-reveal ms-service-row group flex items-center gap-5 border-b border-white/25 py-8 sm:gap-7"
                    style={{ '--ms-delay': `${index * 70}ms` } as React.CSSProperties}
                  >
                    <span className="ms-display w-10 shrink-0 text-[21px] font-light text-white/80">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[9px] font-semibold uppercase tracking-[0.24em] text-white/55">
                        {service.category}
                      </div>
                      <h3 className="mt-2 text-white transition-transform duration-300 group-hover:translate-x-1">
                        {service.title}
                      </h3>
                    </div>
                    <Icon className="h-10 w-10 shrink-0 text-white/40 transition duration-500 group-hover:scale-110 group-hover:text-white/80" />
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* PROCESS */}
        <section id="process" className="ms-dots relative overflow-hidden py-24 sm:py-28">
          <div className="mx-auto max-w-[1180px] px-5 sm:px-8">
            <div className="grid gap-12 md:grid-cols-3 md:gap-6 lg:gap-8">
              {PROCESS.map((step, index) => (
                <div
                  key={step.number}
                  className={`ms-reveal relative ${
                    index === 1 ? 'md:mt-16 lg:mt-20' : index === 2 ? 'md:mt-32 lg:mt-40' : ''
                  }`}
                  style={{ '--ms-delay': `${index * 110}ms` } as React.CSSProperties}
                >
                  <div className="ms-step-number select-none">{step.number}</div>
                  <h3 className="relative -mt-8 max-w-[220px] text-[#031b4e] sm:-mt-10">{step.title}</h3>
                  <p className="mt-6 max-w-sm text-[13px] leading-7 text-[#465a73]">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA BANNER */}
        <section className="relative isolate flex min-h-[460px] items-center overflow-hidden py-24 text-center text-white sm:min-h-[540px]">
          <div
            className="ms-cta-bg absolute inset-0 -z-10"
            style={{ backgroundImage: `url(${why.image})` }}
            aria-hidden="true"
          />
          <div className="absolute inset-0 -z-10 bg-[#1c4b96]/55" />
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <h2 className="ms-reveal text-white">
              We specialise in
              <span className="block font-semibold">all aspects of diagnostics.</span>
            </h2>
            <div className="ms-reveal mt-10" style={{ '--ms-delay': '160ms' } as React.CSSProperties}>
              <button
                type="button"
                onClick={() => scrollToId('contact')}
                className="group inline-flex items-center gap-4 bg-white px-7 py-4 text-[13px] font-semibold text-[#031b4e] transition-colors duration-300 hover:bg-[#031b4e] hover:text-white"
              >
                Read more
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1.5" />
              </button>
            </div>
          </div>
        </section>

        {/* MARQUEE */}
        <section className="overflow-hidden bg-[#eaf2fd] py-14 sm:py-16">
          <div className="ms-marquee select-none" aria-hidden="true">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center">
                {['Laboratory.', 'Imaging.', 'Pathology.', 'Diagnostics.'].map((word) => (
                  <span
                    key={`${copy}-${word}`}
                    className="ms-display ms-outline-text whitespace-nowrap px-8 text-[clamp(3rem,7.4vw,6.8rem)] font-semibold uppercase leading-none"
                  >
                    {word}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <div className="ms-marquee ms-reverse mt-2 select-none" aria-hidden="true">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center">
                {['Accuracy.', 'Quality.', 'Trust.', 'Results.'].map((word) => (
                  <span
                    key={`${copy}-${word}`}
                    className="ms-display whitespace-nowrap px-8 text-[clamp(3rem,7.4vw,6.8rem)] font-semibold uppercase leading-none text-[#031b4e]"
                  >
                    {word}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* CASE STUDIES */}
        <section id="case-studies" className="bg-white py-20 sm:py-24">
          <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="ms-reveal max-w-2xl text-[#031b4e]">Our latest case studies</h2>
              <div className="ms-reveal flex gap-2">
                <button
                  type="button"
                  onClick={() => moveCarousel(-1)}
                  aria-label="Previous case studies"
                  className="flex h-11 w-11 items-center justify-center border border-[#031b4e]/20 text-[#031b4e] transition hover:border-[#2a65c1] hover:bg-[#2a65c1] hover:text-white"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveCarousel(1)}
                  aria-label="Next case studies"
                  className="flex h-11 w-11 items-center justify-center border border-[#031b4e]/20 text-[#031b4e] transition hover:border-[#2a65c1] hover:bg-[#2a65c1] hover:text-white"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div
              ref={carouselRef}
              onScroll={onCarouselScroll}
              className="ms-carousel mt-10 flex snap-x snap-mandatory gap-6 overflow-x-auto pb-2"
            >
              {caseStudies.map((study, index) => (
                <article
                  key={`${study.title}-${index}`}
                  className="group w-[210px] min-w-[210px] snap-start sm:w-[240px] sm:min-w-[240px] lg:w-[260px] lg:min-w-[260px]"
                >
                  <div className="overflow-hidden bg-[#eaf2fd]">
                    <img
                      src={study.image}
                      alt={study.title}
                      loading="lazy"
                      decoding="async"
                      className="aspect-[4/3] w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-4 text-[9px] font-semibold uppercase tracking-[0.2em] text-[#2a65c1]">
                    {study.tag}
                  </div>
                  <div className="ms-display mt-2 max-w-[270px] text-[19px] leading-snug text-[#031b4e] transition-colors group-hover:text-[#2a65c1]">
                    {study.title}
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-10 h-[2px] w-full bg-[#031b4e]/10">
              <div
                className="h-full bg-[#031b4e] transition-all duration-200"
                style={{ width: `${Math.max(8, progress)}%` }}
              />
            </div>
          </div>
        </section>

        {/* TESTIMONIALS + CLIENT LOGOS */}
        <section className="ms-noise relative overflow-hidden bg-[#2a65c1] py-20 text-white sm:py-24">
          <div className="pointer-events-none absolute right-0 top-24 hidden text-[#ffffff] opacity-[0.07] lg:block">
            <svg width="360" height="300" viewBox="0 0 360 300" fill="currentColor" aria-hidden="true">
              <path d="M0 0h120v120H60v60H0V0zm180 0h120v120h-60v60h-60V0z" />
            </svg>
          </div>
          <div className="relative mx-auto max-w-[1180px] px-5 sm:px-8">
            <h2 className="ms-reveal text-white">What our clients say</h2>

            <div key={testimonial} className="ms-quote-in mt-12 grid gap-10 md:grid-cols-[250px_minmax(0,1fr)] md:gap-12 lg:gap-14">
              <div className="text-center md:text-left">
                <img
                  src={TESTIMONIALS[testimonial].avatar}
                  alt={TESTIMONIALS[testimonial].name}
                  loading="lazy"
                  decoding="async"
                  className="mx-auto h-40 w-40 rounded-full border-4 border-white/25 object-cover md:mx-0 lg:h-44 lg:w-44"
                />
                <div className="ms-display mt-5 text-[22px] font-medium">
                  {TESTIMONIALS[testimonial].name}
                </div>
                <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.14em] text-white/60">
                  {TESTIMONIALS[testimonial].role}
                </div>
              </div>

              <div className="border-white/25 md:border-l md:pl-10 lg:pl-12">
                <div className="flex gap-1 text-[#f5b301]">
                  {Array.from({ length: 5 }).map((_, index) => (
                    <Star
                      key={index}
                      className={`h-4 w-4 ${index < 4 ? 'fill-current' : 'text-white/40'}`}
                    />
                  ))}
                </div>
                <p className="mt-6 text-[17px] font-light leading-9 text-white/90 sm:text-[19px]">
                  “{TESTIMONIALS[testimonial].quote}”
                </p>
                <div className="mt-8 flex gap-2">
                  {TESTIMONIALS.map((item, index) => (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => setTestimonial(index)}
                      aria-label={`Show testimonial from ${item.name}`}
                      className={`h-[2px] w-10 transition ${
                        index === testimonial ? 'bg-white' : 'bg-white/30 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-16 overflow-hidden border-t border-white/20 pt-10">
              <div className="ms-logo-marquee items-center">
                {[0, 1].map((copy) => (
                  <div key={copy} className="flex shrink-0 items-center">
                    {LOGOS.map((logo) => (
                      <span
                        key={`${copy}-${logo}`}
                        className="ms-display mx-8 whitespace-nowrap text-[22px] font-medium uppercase tracking-[0.08em] text-white/80 transition hover:text-white sm:mx-12 sm:text-[26px]"
                      >
                        {logo}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ARTICLES */}
        <section id="insights" className="bg-[#eaf2fd] py-20 sm:py-24">
          <div className="mx-auto max-w-[1100px] px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="ms-reveal text-[#031b4e]">Interesting articles updated</h2>
              <p className="ms-reveal mx-auto mt-5 max-w-md text-[13px] leading-7 text-[#4a5d74]">
                Practical guidance to help you prepare for a visit, understand a report and look after your health
                between appointments.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2">
              {ARTICLES.map((article, index) => (
                <article
                  key={article.title}
                  className="ms-reveal group flex min-h-[300px] flex-col bg-white p-8 transition-all duration-500 hover:-translate-y-1.5 hover:shadow-[0_30px_70px_-50px_rgba(3,27,78,.6)]"
                  style={{ '--ms-delay': `${index * 100}ms` } as React.CSSProperties}
                >
                  <div className="text-[9px] font-semibold uppercase tracking-[0.2em] text-[#2a65c1]">
                    {article.category}
                  </div>
                  <div className="ms-display mt-3 max-w-sm text-[23px] leading-snug text-[#031b4e] transition-colors group-hover:text-[#2a65c1]">
                    {article.title}
                  </div>
                  <div className="flex-1" />
                  <div className="mb-4 h-px w-full bg-[#031b4e]/10" />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-medium text-[#5b6c82]">
                    <span>{article.date}</span>
                    <span className="text-[#031b4e]/25">•</span>
                    <span>{article.meta}</span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* CONTACT / CALLBACK */}
        <section id="contact" className="relative overflow-hidden bg-[#031b4e] py-20 text-white sm:py-24">
          <div className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full border border-white/[0.06]" />
          <div className="pointer-events-none absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full border border-white/[0.05]" />
          <div className="relative mx-auto grid max-w-[1180px] gap-12 px-5 sm:px-8 md:grid-cols-[1fr_0.95fr] md:gap-10 lg:gap-20">
            <div className="ms-reveal ms-left">
              <div className="text-[10px] font-semibold uppercase tracking-[0.28em] text-white/55">Contact us</div>
              <h2 className="mt-4 max-w-xl text-white">{contact.title}</h2>
              <p className="mt-5 max-w-lg text-[13px] leading-7 text-white/70">{contact.subtitle}</p>

              <div className="mt-10 grid gap-4 sm:grid-cols-2 md:grid-cols-1">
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

              <button
                type="button"
                onClick={onStaffLogin}
                className="group mt-9 inline-flex items-center gap-3 border border-white/25 px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-white transition hover:bg-white hover:text-[#031b4e]"
              >
                Staff portal <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="ms-reveal ms-right bg-white p-6 text-[#031b4e] shadow-[0_40px_80px_-50px_rgba(0,0,0,.8)] sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-[26px]">Request a call back</h3>
                  <p className="mt-2 text-[11px] leading-5 text-[#5b6c82]">
                    Complete the form and our team will contact you to confirm the right test, preparation and
                    appointment.
                  </p>
                </div>
                <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eaf2fd] text-[#2a65c1] sm:flex">
                  <CalendarDays className="h-5 w-5" />
                </span>
              </div>

              {submitted && (
                <div className="mt-4 flex items-start gap-2 border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  Thank you. Your callback request has been received by the facility team.
                </div>
              )}
              {submitError && (
                <div className="mt-4 border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800">
                  {submitError}
                </div>
              )}

              <form onSubmit={submitEnquiry} className="mt-5 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[10px] font-semibold text-[#4a5d74]">
                    Full name
                    <input required name="name" placeholder="Your name" className="ms-field mt-1.5" />
                  </label>
                  <label className="block text-[10px] font-semibold text-[#4a5d74]">
                    Phone number
                    <input required name="phone" placeholder="+233…" className="ms-field mt-1.5" />
                  </label>
                </div>
                <label className="block text-[10px] font-semibold text-[#4a5d74]">
                  Email (optional)
                  <input type="email" name="email" placeholder="you@example.com" className="ms-field mt-1.5" />
                </label>
                <label className="block text-[10px] font-semibold text-[#4a5d74]">
                  Service of interest
                  <select name="service" className="ms-field mt-1.5">
                    <option>General enquiry</option>
                    <option>Laboratory testing</option>
                    <option>Diagnostic imaging</option>
                    <option>Ultrasound</option>
                    <option>Corporate wellness</option>
                  </select>
                </label>
                <label className="block text-[10px] font-semibold text-[#4a5d74]">
                  Message
                  <textarea
                    rows={3}
                    name="message"
                    placeholder="Tell us what you need help with…"
                    className="ms-field mt-1.5"
                  />
                </label>
                <button
                  type="submit"
                  disabled={submitting}
                  className="group inline-flex w-full items-center justify-center gap-3 bg-[#2a65c1] px-5 py-3.5 text-[12px] font-semibold text-white transition hover:bg-[#031b4e] disabled:opacity-60"
                >
                  {submitting ? 'Sending…' : 'Send request'}
                  <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                </button>
                <p className="text-center text-[9px] leading-5 text-[#8a97a8]">
                  Do not include urgent medical information in this form. For urgent concerns, call the facility.
                </p>
              </form>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="relative overflow-hidden bg-[#141066] text-white">
        <svg
          className="pointer-events-none absolute -left-20 top-0 h-[520px] w-[520px] opacity-[0.16]"
          viewBox="0 0 520 520"
          fill="none"
          aria-hidden="true"
        >
          <g stroke="#ffffff" strokeWidth="0.7">
            <path d="M20 90 L120 150 L90 260 L190 300 L170 400 L280 430" />
            <path d="M120 150 L230 110 L300 190 L250 280 L330 330 L280 430" />
            <path d="M300 190 L400 160 L430 250 L360 290 L430 380" />
            <path d="M90 260 L190 300 L250 280 L230 110" />
            <path d="M330 330 L400 360 L430 250" />
          </g>
          <g fill="#ffffff">
            {[
              [20, 90],
              [120, 150],
              [90, 260],
              [190, 300],
              [170, 400],
              [280, 430],
              [230, 110],
              [300, 190],
              [250, 280],
              [330, 330],
              [400, 160],
              [430, 250],
              [360, 290],
              [430, 380],
              [400, 360]
            ].map(([cx, cy], index) => (
              <circle key={index} cx={cx} cy={cy} r={index % 3 === 0 ? 4 : 2.5} />
            ))}
          </g>
        </svg>

        <div className="relative mx-auto max-w-[1280px] px-5 sm:px-8">
          <div className="grid gap-12 py-16 md:grid-cols-[1.2fr_0.6fr_0.6fr_auto] md:gap-8">
            <div>
              <BrandIdentity logoUrl={brandLogoUrl} name={brandName} tagline={brandTagline} />
              <p className="mt-5 max-w-sm text-[12px] leading-6 text-white/60">
                Laboratory testing, diagnostic imaging and caring clinical support for individuals, families and
                organisations across Ghana.
              </p>
              <div className="mt-6 flex items-center gap-4 text-[10px] uppercase tracking-[0.18em] text-white/50">
                Follow us
                <div className="flex gap-2">
                  {[
                    { icon: Facebook, label: 'Facebook' },
                    { icon: Instagram, label: 'Instagram' },
                    { icon: Twitter, label: 'X' },
                    { icon: Linkedin, label: 'LinkedIn' }
                  ].map((social) => (
                    <a
                      key={social.label}
                      href="#"
                      aria-label={social.label}
                      onClick={(event) => event.preventDefault()}
                      className="flex h-8 w-8 items-center justify-center border border-white/15 text-white/70 transition hover:border-white hover:text-white"
                    >
                      <social.icon className="h-3.5 w-3.5" />
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white">Explore</div>
              <div className="mt-5 space-y-3">
                {NAV_LINKS.slice(1, 6).map((link) => (
                  <button
                    key={link.id}
                    type="button"
                    onClick={() => scrollToId(link.id)}
                    className="block text-[12px] text-white/65 transition hover:text-white"
                  >
                    {link.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white">Services</div>
              <div className="mt-5 space-y-3">
                {services.slice(0, 5).map((service) => (
                  <button
                    key={service.title}
                    type="button"
                    onClick={() => scrollToId('services')}
                    className="block text-left text-[12px] text-white/65 transition hover:text-white"
                  >
                    {service.title}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => scrollToId('contact')}
                className="inline-flex items-center justify-center gap-2 bg-white px-5 py-3 text-[11px] font-semibold text-[#141066] transition hover:bg-[#2a65c1] hover:text-white"
              >
                Book a visit <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onStaffLogin}
                className="inline-flex items-center justify-center gap-2 border border-white/25 px-5 py-3 text-[11px] font-semibold text-white transition hover:bg-white hover:text-[#141066]"
              >
                Staff portal <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="border-t border-white/10 py-12">
            <div className="grid items-end gap-8 lg:grid-cols-[1fr_0.9fr]">
              <h2 className="max-w-2xl text-white">Connect, follow and have a Conversation with us</h2>
              <div>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    setNewsletterDone(true);
                    event.currentTarget.reset();
                  }}
                  className="flex"
                >
                  <label className="sr-only" htmlFor="ms-newsletter">
                    Your email address
                  </label>
                  <input
                    id="ms-newsletter"
                    type="email"
                    required
                    placeholder="Your email address"
                    className="min-w-0 flex-1 border border-white/15 bg-white/10 px-4 py-4 text-[12px] text-white placeholder:text-white/50 focus:border-white/50 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label="Subscribe"
                    className="flex w-16 shrink-0 items-center justify-center bg-white text-[#141066] transition hover:bg-[#2a65c1] hover:text-white"
                  >
                    <ArrowRight className="h-5 w-5" />
                  </button>
                </form>
                {newsletterDone && (
                  <div className="mt-3 text-[11px] font-medium text-emerald-300">
                    Thank you — you are on the list for health updates.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid divide-y divide-white/10 border-t border-white/10 text-[12px] text-white/60 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex items-center gap-3 py-6 sm:pr-6">
              <MapPin className="h-4 w-4 shrink-0" /> {contact.address}
            </div>
            <a
              href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`}
              className="flex items-center gap-3 py-6 transition hover:text-white sm:px-6"
            >
              <Phone className="h-4 w-4 shrink-0" /> {contact.phone}
            </a>
            <a
              href={`mailto:${contact.email}`}
              className="flex items-center gap-3 py-6 transition hover:text-white sm:pl-6"
            >
              <Mail className="h-4 w-4 shrink-0" /> {contact.email}
            </a>
          </div>

          <div className="flex flex-col gap-2 border-t border-white/10 py-6 text-[10px] text-white/40 sm:flex-row sm:items-center sm:justify-between">
            <span>© {year} Focus Medical Diagnostics. All rights reserved.</span>
            <span>Developed by Epahubb Consult · epahubb.com · {contact.phone}</span>
          </div>
        </div>
      </footer>

      {/* Back to top */}
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Back to top"
        className={`fixed bottom-6 right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-[#2a65c1] text-white shadow-lg shadow-[#031b4e]/30 transition-all duration-500 hover:bg-[#031b4e] ${
          showTop ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        <ArrowUp className="h-5 w-5" />
      </button>
    </div>
  );
};

const BrandIdentity: React.FC<{ logoUrl?: string; name: string; tagline?: string }> = ({
  logoUrl,
  name,
  tagline
}) => {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${name} logo`}
        referrerPolicy="no-referrer"
        className="h-11 w-auto max-w-[190px] rounded-lg bg-white/95 object-contain p-1.5 shadow-sm sm:h-12 sm:max-w-[240px]"
      />
    );
  }
  return (
    <span className="flex items-center gap-3 text-white">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-white/35">
        <FlaskConical className="h-5 w-5" />
      </span>
      <span>
        <span className="ms-display block text-[25px] font-light leading-none">{name}</span>
        <span className="mt-1 block text-[8px] font-semibold uppercase tracking-[0.42em] text-white/65">
          {tagline || 'Diagnostics'}
        </span>
      </span>
    </span>
  );
};

const ContactLine: React.FC<{
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  href?: string;
}> = ({ icon: Icon, label, value, href }) => {
  const content = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/20 text-white/80">
        <Icon className="h-4 w-4" />
      </span>
      <span>
        <span className="block text-[8px] font-semibold uppercase tracking-[0.2em] text-white/45">{label}</span>
        <span className="mt-0.5 block text-[12px] font-medium text-white">{value}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} className="group flex items-center gap-3 transition hover:opacity-80">
      {content}
    </a>
  ) : (
    <div className="flex items-center gap-3">{content}</div>
  );
};


