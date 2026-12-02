import heroImg from '../assets/images/hero_medical_center_1794692046857.jpg';
import aboutImg from '../assets/images/about_care_team_1794928449849.jpg';
import labImg from '../assets/images/solution_lis_analyzer_1794929593711.jpg';
import imagingImg from '../assets/images/dept_diagnostics_imaging_1794692047908.jpg';
import pacsImg from '../assets/images/solution_ris_pacs_1794929595027.jpg';
import pharmacyImg from '../assets/images/solution_pharmacy_pos_1794929594686.jpg';
import workstationImg from '../assets/images/hero_diagnostic_workstation_1794929594389.jpg';
import specialistImg from '../assets/images/specialist_efua_boakye_1794928450732.jpg';

export interface WebsiteHeroContent {
  image: string;
  eyebrow: string;
  title: string;
  highlight: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
}

export interface WebsiteAboutContent {
  image: string;
  label: string;
  title: string;
  body: string;
  secondaryBody: string;
  values: Array<{ title: string; text: string }>;
}

export interface WebsiteServiceItem {
  category: string;
  title: string;
  description: string;
  image: string;
}

export interface WebsiteServicesContent {
  label: string;
  title: string;
  subtitle: string;
  items: WebsiteServiceItem[];
}

export interface WebsiteWhyContent {
  label: string;
  title: string;
  body: string;
  image: string;
  points: string[];
}

export interface WebsiteProgrammeItem {
  tag: string;
  title: string;
  description: string;
  image: string;
}

export interface WebsiteProgrammesContent {
  label: string;
  title: string;
  items: WebsiteProgrammeItem[];
}

export interface WebsiteContactContent {
  title: string;
  subtitle: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
}

export interface WebsiteContent {
  hero: WebsiteHeroContent;
  about: WebsiteAboutContent;
  services: WebsiteServicesContent;
  why: WebsiteWhyContent;
  programmes: WebsiteProgrammesContent;
  contact: WebsiteContactContent;
}

export const DEFAULT_WEBSITE_CONTENT: WebsiteContent = {
  hero: {
    image: heroImg,
    eyebrow: 'Welcome to Focus Medical Diagnostics',
    title: 'Accurate diagnostics.',
    highlight: 'Clear answers. Better care.',
    subtitle:
      'Laboratory testing, diagnostic imaging and caring clinical support for individuals, families and organisations across Ghana. One facility, one coordinated diagnostic record.',
    primaryCta: 'Book a test',
    secondaryCta: 'Explore our services'
  },
  about: {
    image: aboutImg,
    label: 'About Focus Medical Diagnostics',
    title: 'We’ll ensure you always get the best results.',
    body:
      'Diagnostics should not feel confusing. We combine accurate testing, careful clinical oversight and plain-language communication so patients and referring clinicians know what happens next.',
    secondaryBody:
      'From sample collection to imaging and final verification, every step is recorded against the right patient and the right request.',
    values: [
      { title: 'Innovation', text: 'Modern workflows that reduce paperwork and delays.' },
      { title: 'Experience', text: 'Qualified people supported by clear operating standards.' }
    ]
  },
  services: {
    label: 'Our main services',
    title: 'Diagnostic services built around you.',
    subtitle:
      'Laboratory, imaging and health screening services in one coordinated facility — with clear pricing, preparation guidance and secure results.',
    items: [
      {
        category: 'Laboratory',
        title: 'Laboratory Testing',
        description:
          'Haematology, chemistry, microbiology, serology and hormone testing with clear, verified reports.',
        image: labImg
      },
      {
        category: 'Imaging',
        title: 'Diagnostic Imaging',
        description:
          'X-ray, CT, MRI and specialised imaging supported by careful reporting and secure image access.',
        image: pacsImg
      },
      {
        category: 'Ultrasound',
        title: 'Ultrasound & Women’s Health',
        description:
          'Abdominal, pelvic, obstetric and soft-tissue ultrasound performed with privacy and care.',
        image: imagingImg
      },
      {
        category: 'Pathology',
        title: 'Pathology & Histology',
        description:
          'Specimen handling and pathology support with an auditable chain from collection to report.',
        image: workstationImg
      },
      {
        category: 'Pharmacy',
        title: 'Pharmacy Support',
        description:
          'Prescription review, dispensing and stock visibility connected to the diagnostic record.',
        image: pharmacyImg
      },
      {
        category: 'Corporate',
        title: 'Corporate Wellness',
        description:
          'Staff screening, executive health checks and workplace wellness programmes for organisations.',
        image: aboutImg
      }
    ]
  },
  why: {
    label: 'Why patients choose us',
    title: 'A calmer, clearer diagnostic experience.',
    body:
      'We focus on the details that make a difference: correct identification, careful sample handling, verified results, and a team that explains what comes next.',
    image: workstationImg,
    points: [
      'Qualified laboratory and imaging professionals',
      'Secure, traceable diagnostic records',
      'Clear reports written for patients and clinicians',
      'Modern equipment and careful quality control'
    ]
  },
  programmes: {
    label: 'Health programmes',
    title: 'Care for every stage of life.',
    items: [
      {
        tag: 'Preventive care',
        title: 'Annual health screening',
        description:
          'A practical set of blood, urine and imaging checks designed to catch common health risks early.',
        image: specialistImg
      },
      {
        tag: 'Workplace health',
        title: 'Corporate staff screening',
        description:
          'On-site and in-facility screening programmes that help employers support a healthier workforce.',
        image: aboutImg
      },
      {
        tag: 'Family health',
        title: 'Women’s health checks',
        description:
          'Confidential consultations, ultrasound and laboratory testing across every stage of life.',
        image: imagingImg
      }
    ]
  },
  contact: {
    title: 'Tell us what you need. We’ll guide you.',
    subtitle:
      'Send an enquiry for a test, imaging appointment, corporate screening or general question. Our team will respond with the next steps.',
    phone: '+233 57 036 4383',
    email: 'hello@focusmedicaldiagnostics.com',
    address: 'Accra, Ghana',
    hours: 'Monday – Saturday · 7:00 AM – 7:00 PM'
  }
};
