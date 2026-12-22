import React, { useState } from 'react';
import { Compass, Calendar, HeartHandshake, Home, Search, User, AlertCircle } from 'lucide-react';
import type { PatientTab } from './TopNav';

interface NotFoundViewProps {
  requestedPath: string;
  onNavigateTab: (tab: PatientTab) => void;
  onSearchCare: (query: string) => void;
  onOpenCrisis: () => void;
}

export const NotFoundView: React.FC<NotFoundViewProps> = ({
  requestedPath,
  onNavigateTab,
  onSearchCare,
  onOpenCrisis,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearchCare(searchQuery.trim());
  };

  return (
    <section
      aria-labelledby="not-found-heading"
      className="max-w-2xl mx-auto py-8 sm:py-14 px-4"
    >
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 sm:p-10 shadow-sm text-center space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-[#2B6BF3]">
            404 · Page Not Found
          </p>
          <h1
            id="not-found-heading"
            className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white"
          >
            We couldn&rsquo;t find that page
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg mx-auto">
            The address <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono-tabular break-all">{requestedPath}</code> doesn&rsquo;t exist or may have moved. Search for a verified clinician or jump straight to a section below.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 max-w-lg mx-auto">
          <label htmlFor="notfound-search" className="sr-only">
            Search clinicians, specialties, or concerns
          </label>
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="notfound-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search anxiety, sleep, CBT, therapist..."
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <button type="submit" className="btn-primary min-h-[44px] px-5 whitespace-nowrap">
            Search Care
          </button>
        </form>

        <nav aria-label="Helpful navigation links" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onNavigateTab('home')}
            className="btn-secondary min-h-[44px] flex items-center justify-center gap-2 text-xs"
          >
            <Home className="w-4 h-4" /> Home
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('find-care')}
            className="btn-secondary min-h-[44px] flex items-center justify-center gap-2 text-xs"
          >
            <Compass className="w-4 h-4" /> Find Care
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('appointments')}
            className="btn-secondary min-h-[44px] flex items-center justify-center gap-2 text-xs"
          >
            <Calendar className="w-4 h-4" /> Appointments
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('wellbeing')}
            className="btn-secondary min-h-[44px] flex items-center justify-center gap-2 text-xs"
          >
            <HeartHandshake className="w-4 h-4" /> Wellbeing
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('profile')}
            className="btn-secondary min-h-[44px] flex items-center justify-center gap-2 text-xs"
          >
            <User className="w-4 h-4" /> Privacy &amp; Profile
          </button>
          <button
            type="button"
            onClick={onOpenCrisis}
            className="min-h-[44px] px-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors"
          >
            <AlertCircle className="w-4 h-4" /> Crisis Help
          </button>
        </nav>
      </div>
    </section>
  );
};
