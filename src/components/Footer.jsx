import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, ShieldCheck, Lock, Package } from 'lucide-react';
import { CARE_GUIDES, CARE_SECTIONS, careGuidePath } from '../data/careGuides';

const COMPANY_LINKS = [
  { label: 'About Our Mission', to: '/about' },
  { label: 'Careers', to: '/about', hiring: true },
  { label: 'Press & Research', to: '/about' },
  { label: 'Sexual Health Feed', to: '/health-feed' },
  { label: 'Ask a Doctor (Q&A)', to: '/ask-doctor' },
  { label: 'Confidential Contact', to: '/contact' },
  { label: '256-Bit Data Privacy', to: '/privacy-standards' },
];

const CARE_LINK_GROUPS = ['rehabilitation', 'psychiatry'].map(section => ({
  id: section,
  title: `${CARE_SECTIONS[section].label} Care`,
  links: [
    { label: section === 'rehabilitation' ? 'Explore Rehabilitation' : 'Explore Psychiatry', to: `/${section}`, featured: true },
    ...CARE_GUIDES.filter(guide => guide.section === section).map(guide => ({ label: guide.title, to: careGuidePath(guide) })),
  ],
}));

const LINK_GROUPS = [
  {
    id: 'sexual-wellness', title: 'Sexual Wellness',
    links: [
      { label: 'Erectile Dysfunction Care', to: '/condition/erectile-dysfunction' },
      { label: 'Premature Ejaculation Care', to: '/condition/premature-ejaculation' },
      { label: 'Instant Video/Audio Consult', to: '/video-consult' },
      { label: 'At-Home Testosterone Test', to: '/condition/testosterone' },
      { label: 'Confidential 7-Panel STI Test', to: '/condition/sti-screening' },
      { label: 'Painless ZSR Circumcision', to: '/condition/zsr-circumcision' },
      { label: 'Discreet Wellness Store', to: '/wellness-store' },
    ],
  },
  {
    id: 'womens-intimacy', title: "Women's Intimacy",
    links: [
      { label: 'Vaginismus Rehabilitation', to: '/condition/vaginismus' },
      { label: 'Low Libido & Desire', to: '/condition/low-libido' },
      { label: 'Dyspareunia (Painful Sex)', to: '/condition/dyspareunia' },
      { label: 'PCOS & Hormonal Balance', to: '/condition/pcos-intimacy' },
      { label: 'pH-Balanced Intimate Gels', to: '/wellness-store' },
    ],
  },
  ...CARE_LINK_GROUPS,
  {
    id: 'for-sexologists', title: 'For Sexologists',
    links: [
      { label: 'Join Sexologist Network', to: '/for-sexologists', featured: true },
      { label: 'Encrypted EMR System', to: '/for-sexologists' },
      { label: 'Private Teleconsult Suite', to: '/for-sexologists' },
      { label: 'Nayacura Pro Mobile App', to: '/for-sexologists' },
      { label: 'Clinical Research Board', to: '/for-sexologists' },
    ],
  },
  {
    id: 'privacy', title: 'Privacy Standards',
    links: [
      { label: '100% Plain Box Delivery', to: '/privacy-standards', icon: Package, featured: true },
      { label: 'Anonymous Barcodes', to: '/privacy-standards', icon: Lock, featured: true },
      { label: 'Zero Patient Stigma', to: '/privacy-standards', icon: ShieldCheck, featured: true },
      { label: 'HIPAA & ISO 27001', to: '/privacy-standards' },
      { label: 'Terms & Medical Ethics', to: '/privacy-standards' },
    ],
  },
];

const linkClass = 'inline-flex items-start gap-2 py-0.5 text-xs leading-5 transition-colors hover:text-emerald-300 focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400';
const headingClass = 'mb-3 text-xs font-bold uppercase tracking-wider text-white';

function FooterLinks({ links, columns = false }) {
  return (
    <ul className={columns ? "grid grid-cols-2 items-start gap-x-6 gap-y-1" : "space-y-1"}>
      {links.map(({ label, to, featured, hiring, icon: Icon }) => (
        <li key={label}>
          <Link to={to} className={`${linkClass} ${featured ? 'font-semibold text-emerald-400' : 'text-slate-300'}`}>
            {Icon && <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            <span>{label}{hiring && <span className="ml-2 rounded bg-emerald-500/20 px-1.5 py-0.5 text-xs font-semibold text-emerald-400">Hiring</span>}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Footer() {
  const careGroups = LINK_GROUPS.filter(group => !['for-sexologists', 'privacy'].includes(group.id));
  const serviceGroups = LINK_GROUPS.filter(group => ['for-sexologists', 'privacy'].includes(group.id));

  return (
    <footer className="border-t border-slate-800 bg-slate-900 pb-24 pt-8 text-slate-300 sm:pb-8">
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-5 border-b border-slate-800 pb-6">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/" aria-label="Nayacura home" className="inline-flex shrink-0 items-center rounded-lg bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
              <img src="/logo.png" alt="Nayacura" className="h-8 w-auto object-contain" />
            </Link>
            <p className="text-sm text-slate-400">Care, information &amp; support</p>
          </div>
          <a href="mailto:support@nayacura.com" className="inline-flex items-center gap-2 py-2 text-sm font-medium text-emerald-400 transition-colors hover:text-emerald-300">
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>support@nayacura.com</span>
          </a>
        </div>

        <nav aria-label="Footer care links" className="grid grid-cols-2 items-start gap-x-6 gap-y-7 py-7 lg:grid-cols-4 lg:gap-x-10">
          {careGroups.map(group => (
            <section key={group.id} aria-labelledby={`footer-${group.id}-title`} className="min-w-0">
              <h2 id={`footer-${group.id}-title`} className={headingClass}>{group.title}</h2>
              <FooterLinks links={group.links} />
            </section>
          ))}
        </nav>

        <nav aria-label="Footer company and service links" className="grid grid-cols-2 items-start gap-x-6 gap-y-7 border-t border-slate-800 py-7 lg:grid-cols-4 lg:gap-x-10">
          <section aria-labelledby="footer-company-title" className="col-span-2 min-w-0">
            <h2 id="footer-company-title" className={headingClass}>Nayacura</h2>
            <FooterLinks links={COMPANY_LINKS} columns />
          </section>
          {serviceGroups.map(group => (
            <section key={group.id} aria-labelledby={`footer-${group.id}-title`} className="min-w-0">
              <h2 id={`footer-${group.id}-title`} className={headingClass}>{group.title}</h2>
              <FooterLinks links={group.links} />
            </section>
          ))}
        </nav>

        <div className="flex flex-col gap-4 border-t border-slate-800 pt-5 lg:flex-row lg:items-center lg:justify-between">
          <p className="max-w-xl text-xs leading-5 text-slate-400">
            Copyright © 2026, Nayacura Health Technologies Ltd. India's trusted, 100% confidential sexual health &amp; intimate wellness ecosystem.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-400">
            <Link to="/privacy-standards" className="inline-flex items-center gap-2 py-2 transition-colors hover:text-emerald-300">
              <Lock className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>100% Anonymous Consultations</span>
            </Link>
            <Link to="/privacy-standards" className="inline-flex items-center gap-2 py-2 transition-colors hover:text-emerald-300">
              <Package className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>Discreet Plain Packaging</span>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
