import React from 'react';
import DoctorDirectory from '../components/DoctorDirectory';
import { Link, useLocation } from 'react-router-dom';
import { CARE_SECTIONS, getCareGuide, careGuidePath } from '../data/careGuides';

export default function ConsultSexologistPage({ 
  selectedCity, 
  selectedSpecialty, 
  setSelectedSpecialty, 
  onBookAppointment, 
  onStartVideoConsult 
}) {
  const { state } = useLocation();
  const reference = state?.careGuide;
  const guide = reference ? getCareGuide(reference.section, reference.slug) : null;
  return (
    <div className="pt-4">
      {guide && selectedSpecialty === CARE_SECTIONS[guide.section].specialty && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div><p className="text-xs font-bold uppercase tracking-wider text-brand-green-dark">Continuing from your care guide</p><p className="mt-1 text-sm font-bold text-brand-navy">{guide.title}</p><p className="mt-1 text-sm text-slate-600">Compare specialists and fees. Your consultation starts with an individual assessment.</p></div>
            <Link to={careGuidePath(guide)} className="inline-flex min-h-11 items-center text-sm font-bold text-brand-navy underline underline-offset-4">Back to guide</Link>
          </div>
        </div>
      )}
      <DoctorDirectory
        selectedCity={selectedCity}
        selectedSpecialty={selectedSpecialty}
        setSelectedSpecialty={setSelectedSpecialty}
        onBookAppointment={onBookAppointment}
        onStartVideoConsult={onStartVideoConsult}
      />
    </div>
  );
}
