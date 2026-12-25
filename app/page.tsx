'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  Play,
  X,
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  Lock,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  PhoneCall,
  FileCheck2,
  CalendarCheck,
  Activity,
  Check,
} from 'lucide-react';
import { supabase, DatabaseLead } from '@/lib/supabase';
import { triggerWhatsAppAlert } from '@/lib/whatsappNotify';
import { getTodayDateStr } from '@/lib/dates';
import CinematicBridgeBg from '@/components/CinematicBridgeBg';
import TiltGlassCard from '@/components/TiltGlassCard';

const TECH_TRACKS: Array<{ id: string; label: string; subs: string[] }> = [
  {
    id: 'Developer',
    label: 'Developer',
    subs: ['Frontend', 'Backend', 'Full Stack', 'Mobile App', 'Other'],
  },
  {
    id: 'ERP & CRM',
    label: 'ERP & CRM',
    subs: ['Oracle Fusion', 'SAP', 'Salesforce', 'Workday', 'Other'],
  },
  {
    id: 'Cloud & DevOps',
    label: 'Cloud & DevOps',
    subs: ['AWS', 'Azure / GCP', 'DevOps / K8s', 'Linux / SRE', 'Other'],
  },
  {
    id: 'Data & AI',
    label: 'Data & AI',
    subs: ['Data Engineering', 'Data Analytics / BI', 'AI / ML', 'SQL / DB', 'Other'],
  },
  {
    id: 'QA & Testing',
    label: 'QA & Testing',
    subs: ['Automation QA', 'Manual / API QA', 'SDET / Performance', 'Other'],
  },
  {
    id: 'Other',
    label: 'Other',
    subs: [],
  },
];

const ALL_DOMAINS = [
  'Oracle Fusion',
  'SAP',
  'Java / Spring',
  'React / Angular',
  'Python / Data',
  'AWS / Azure / DevOps',
  'QA Automation',
];

function getYoutubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '').trim();
      return id ? `https://www.youtube.com/embed/${id}?autoplay=1&loop=1&playlist=${id}&rel=0` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) return `${url}${url.includes('?') ? '&' : '?'}autoplay=1`;
      const v = u.searchParams.get('v');
      return v ? `https://www.youtube.com/embed/${v}?autoplay=1&loop=1&playlist=${v}&rel=0` : null;
    }
    if (u.hostname.includes('vimeo.com')) {
      const id = u.pathname.split('/').filter(Boolean)[0];
      return id ? `https://player.vimeo.com/video/${id}?autoplay=1&loop=1` : null;
    }
  } catch {
    // Local file path such as /tspark-promo.mp4
  }
  return null;
}

export default function TSparkLandingPage() {
  const [fullName, setFullName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');

  // 2-Step Cascading Technology Selector State
  const [selectedTrack, setSelectedTrack] = useState<string>('');
  const [selectedSubRole, setSelectedSubRole] = useState<string>('');
  const [customTechText, setCustomTechText] = useState<string>('');
  const customTechInputRef = useRef<HTMLInputElement | null>(null);

  const [attribution, setAttribution] = useState<{ uid?: string; src?: string }>({});
  const [mounted, setMounted] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState('');
  const [confirmedTechSummary, setConfirmedTechSummary] = useState('');

  // Video Modal State
  const [isVideoOpen, setIsVideoOpen] = useState(false);
  const [videoLoadError, setVideoLoadError] = useState(false);

  // Track phones already pinged on blur so we never duplicate
  const blurAlertedPhonesRef = useRef<Set<string>>(new Set());

  const promoVideoSrc = process.env.NEXT_PUBLIC_PROMO_VIDEO_URL?.trim() || '/tspark-promo.mp4';
  const embedUrl = getYoutubeEmbedUrl(promoVideoSrc);

  const activeTrackObj = TECH_TRACKS.find((t) => t.id === selectedTrack) || null;
  const isCustomInputOpen = selectedTrack === 'Other' || selectedSubRole === 'Other';

  // Derive final clean technology string
  const resolvedTechStack = (() => {
    if (!selectedTrack) return '';
    if (selectedTrack === 'Other') {
      return customTechText.trim() ? `Other · ${customTechText.trim()}` : '';
    }
    if (selectedSubRole === 'Other') {
      return customTechText.trim() ? `${selectedTrack} · ${customTechText.trim()}` : '';
    }
    if (selectedSubRole) {
      return `${selectedTrack} · ${selectedSubRole}`;
    }
    return '';
  })();

  useEffect(() => {
    setMounted(true);
    try {
      const params = new URLSearchParams(window.location.search);
      const uid = params.get('uid')?.trim() || undefined;
      const src = params.get('src')?.trim() || undefined;
      if (uid || src) {
        setAttribution({ uid, src });
      }
    } catch {
      // ignore
    }
  }, []);

  // Auto-focus custom tech input when Other is chosen
  useEffect(() => {
    if (isCustomInputOpen) {
      const t = setTimeout(() => customTechInputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [isCustomInputOpen]);

  // Close video modal on Escape
  useEffect(() => {
    if (!isVideoOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsVideoOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVideoOpen]);

  const scrollToBooking = () => {
    const el = document.getElementById('book-call');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleSelectTrack = (trackId: string) => {
    setSelectedTrack(trackId);
    setSelectedSubRole('');
    if (trackId !== 'Other') {
      setCustomTechText('');
    }
  };

  const handleSelectSubRole = (sub: string) => {
    setSelectedSubRole(sub);
    if (sub !== 'Other') {
      setCustomTechText('');
    }
  };

  // Preserve onBlur WhatsApp abandonment alert if user enters a 10-digit number
  const handlePhoneBlur = () => {
    const cleanPhone = whatsappNumber.replace(/\D/g, '');
    if (cleanPhone.length < 10 || isConfirmed || blurAlertedPhonesRef.current.has(cleanPhone)) {
      return;
    }
    blurAlertedPhonesRef.current.add(cleanPhone);
    triggerWhatsAppAlert('new_lead', {
      full_name: fullName.trim() || 'Website Visitor (Phone Entered)',
      tech_stack: resolvedTechStack || selectedTrack || 'Pending Selection',
      target_ctc_lpa: 'Abandonment Check',
      booking_date: getTodayDateStr(),
      booking_time: 'Phone Blur Lead',
      whatsapp_number: whatsappNumber.trim(),
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!fullName.trim()) {
      setValidationError('Please enter your full name.');
      return;
    }

    const cleanPhone = whatsappNumber.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setValidationError('Please enter a valid 10-digit WhatsApp number.');
      return;
    }

    if (!selectedTrack) {
      setValidationError('Please select your technology track.');
      return;
    }

    if (selectedTrack !== 'Other' && !selectedSubRole) {
      setValidationError(`Please pick a specialization under ${selectedTrack}.`);
      return;
    }

    if (isCustomInputOpen && !customTechText.trim()) {
      setValidationError('Please type your exact technology.');
      customTechInputRef.current?.focus();
      return;
    }

    const finalTech = resolvedTechStack || 'IT / Software Engineering';
    setIsSubmitting(true);

    try {
      const attrParts: string[] = [];
      if (attribution.src) attrParts.push(`src=${attribution.src}`);
      if (attribution.uid) attrParts.push(`uid=${attribution.uid}`);

      const payload: DatabaseLead = {
        full_name: fullName.trim(),
        whatsapp_number: whatsappNumber.trim(),
        tech_stack: finalTech,
        current_ctc_lpa: 'Not Disclosed',
        target_ctc_lpa: 'Strategy Call',
        notice_period: 'Immediate',
        willing_to_invest: 'Yes',
        booking_date: getTodayDateStr(),
        booking_time: 'Callback Requested',
        status: 'Pending Verification',
        ...(attrParts.length > 0 ? { notes: `Attribution: ${attrParts.join(' | ')}` } : {}),
      };

      const { data, error } = await supabase
        .from('candidate_leads')
        .insert([payload])
        .select();

      if (error) {
        throw new Error(error.message);
      }

      const generatedId =
        data && data[0]?.id
          ? `TS-${data[0].id.slice(0, 8).toUpperCase()}`
          : 'TS-' + Math.floor(100000 + Math.random() * 900000);

      setConfirmedBookingId(generatedId);
      setConfirmedTechSummary(finalTech);
      setIsConfirmed(true);
      blurAlertedPhonesRef.current.add(cleanPhone);

      triggerWhatsAppAlert('new_lead', {
        full_name: payload.full_name,
        tech_stack: payload.tech_stack,
        target_ctc_lpa: payload.target_ctc_lpa,
        booking_date: payload.booking_date,
        booking_time: payload.booking_time,
        whatsapp_number: payload.whatsapp_number,
      });
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'Failed to submit request. Please try again.';
      setValidationError(errMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen text-white flex flex-col overflow-x-hidden">
      <CinematicBridgeBg />

      {/* 1. Ultra-Clean Minimal Floating Glass Header (Logo Left + Book a Call Right) */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#050811]/70 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="relative h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-amber-500/20 border border-white/15 flex items-center justify-center shadow-[0_0_24px_rgba(56,189,248,0.28)] group-hover:scale-105 transition-transform">
              <Sparkles className="h-4 w-4 text-amber-300" />
            </div>
            <span className="font-display font-extrabold text-lg sm:text-xl tracking-tight text-white">
              T-Spark
            </span>
          </Link>

          <button
            type="button"
            onClick={scrollToBooking}
            className="px-4 py-2 rounded-full bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs sm:text-sm shadow-[0_0_24px_rgba(255,255,255,0.2)] transition-all cursor-pointer"
          >
            Book a Call
          </button>
        </div>
      </header>

      {/* 2. Above-the-Fold Split Hero */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-14 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left 7 Cols: Story + Cinematic Video Preview */}
            <div className="lg:col-span-7 space-y-6">
              {/* Eyebrow Pill */}
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/10 backdrop-blur-md text-xs font-semibold text-slate-200 transition-all duration-700 ${
                  mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
                }`}
              >
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
                </span>
                <span>IT Career · Interview · On-Job Support</span>
              </div>

              {/* Headline */}
              <div
                className={`space-y-3 transition-all duration-700 delay-75 ${
                  mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
                }`}
              >
                <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08] text-white">
                  Stop Watching Others Get Offers.{' '}
                  <span className="bg-gradient-to-r from-cyan-300 via-sky-200 to-amber-300 bg-clip-text text-transparent">
                    Bridge the Gap.
                  </span>
                </h1>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                  Your resume isn&apos;t broken—your strategy is. T-Spark pairs ATS resume engineering, live interview backing, and on-job support to move you from rejections to offer letters.
                </p>
              </div>

              {/* Cinematic Video Card (Inline Preview -> Continuous Modal) */}
              <div
                className={`transition-all duration-700 delay-150 ${
                  mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
                }`}
              >
                <TiltGlassCard maxTilt={4} className="group cursor-pointer">
                  <button
                    type="button"
                    onClick={() => {
                      setVideoLoadError(false);
                      setIsVideoOpen(true);
                    }}
                    className="w-full text-left p-4 sm:p-5 flex items-center gap-4 cursor-pointer"
                  >
                    <div className="relative w-20 h-16 sm:w-24 sm:h-18 rounded-2xl bg-gradient-to-br from-indigo-950 via-[#0d1730] to-amber-950/60 border border-white/15 flex items-center justify-center shrink-0 overflow-hidden shadow-inner">
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-tr from-cyan-400/15 via-transparent to-amber-400/20 group-hover:opacity-100 opacity-75 transition-opacity"
                      />
                      <div className="relative h-10 w-10 rounded-full bg-white text-slate-950 flex items-center justify-center shadow-[0_0_25px_rgba(56,189,248,0.5)] group-hover:scale-110 transition-transform">
                        <Play className="h-4 w-4 fill-slate-950 ml-0.5" />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                        60s Story
                      </span>
                      <strong className="font-display block text-sm sm:text-base font-bold text-white tracking-tight mt-0.5 group-hover:text-cyan-200 transition-colors">
                        Watch: How T-Spark Bridges the Gap
                      </strong>
                      <span className="block text-xs text-slate-400 mt-0.5">
                        See the full story in 60 seconds
                      </span>
                    </div>

                    <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-white group-hover:translate-x-1 transition-all shrink-0 hidden sm:block" />
                  </button>
                </TiltGlassCard>
              </div>

              {/* 3 Compact Trust Micro-Pills */}
              <div
                className={`flex flex-wrap items-center gap-2 text-xs text-slate-300 transition-all duration-700 delay-200 ${
                  mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
                }`}
              >
                {[
                  'ATS Resume Rebuild',
                  'Live Interview Support',
                  'Personal Candidate Portal',
                ].map((label) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-medium"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>{label}</span>
                  </span>
                ))}
              </div>
            </div>

            {/* Right 5 Cols: 3-Field Booking Card with 2-Step Cascading Tech Selector */}
            <div
              id="book-call"
              className={`lg:col-span-5 scroll-mt-24 transition-all duration-700 delay-150 ${
                mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
              }`}
            >
              <TiltGlassCard maxTilt={3.5} className="p-5 sm:p-7">
                {isConfirmed ? (
                  <div className="py-4 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 flex items-center justify-center mx-auto shadow-[0_0_30px_rgba(52,211,153,0.25)]">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                        Ref: {confirmedBookingId}
                      </span>
                      <h2 className="font-display text-xl font-extrabold text-white tracking-tight">
                        Slot Request Received
                      </h2>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Our senior mentor has your request for{' '}
                        <strong className="text-white">{confirmedTechSummary}</strong> and will reach out on WhatsApp shortly.
                      </p>
                    </div>
                    <div className="pt-2 space-y-2.5">
                      <a
                        href={`https://wa.me/919032598858?text=${encodeURIComponent(
                          `Hi T-Spark, I just requested a strategy call (${confirmedBookingId}) for ${confirmedTechSummary}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Urgent? Message on WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setIsConfirmed(false);
                          setFullName('');
                          setWhatsappNumber('');
                          setSelectedTrack('');
                          setSelectedSubRole('');
                          setCustomTechText('');
                        }}
                        className="w-full py-2 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
                      >
                        Submit another request
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                      <h2 className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight">
                        Book Your Free Strategy Call
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Takes 15 seconds · Direct callback
                      </p>
                    </div>

                    {validationError && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span>{validationError}</span>
                      </div>
                    )}

                    {/* Field 1: Full Name */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your name"
                        className="w-full bg-black/50 border border-white/15 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none transition-all"
                      />
                    </div>

                    {/* Field 2: WhatsApp Number */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                        WhatsApp Number
                      </label>
                      <div className="relative flex items-center">
                        <span className="absolute left-3.5 text-xs font-mono font-bold text-slate-400 select-none">
                          +91
                        </span>
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          onBlur={handlePhoneBlur}
                          placeholder="10-digit WhatsApp number"
                          className="w-full bg-black/50 border border-white/15 focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 rounded-xl pl-12 pr-3.5 py-2.5 text-sm font-mono tabular-nums text-white placeholder:text-slate-500 focus:outline-none transition-all"
                        />
                      </div>
                    </div>

                    {/* Field 3: Smart 2-Step Cascading Technology Selector */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-300">
                          Select Your Track
                        </label>
                        {resolvedTechStack && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-[10px] font-bold text-emerald-300 truncate max-w-[200px]">
                            <Check className="w-2.5 h-2.5 stroke-[3] shrink-0" />
                            <span className="truncate">{resolvedTechStack}</span>
                          </span>
                        )}
                      </div>

                      {/* Step 1: 2x3 Interactive Track Pill Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {TECH_TRACKS.map((track) => {
                          const isSelected = selectedTrack === track.id;
                          return (
                            <button
                              key={track.id}
                              type="button"
                              onClick={() => handleSelectTrack(track.id)}
                              className={`px-2.5 py-2 rounded-xl text-xs font-semibold border text-center transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-gradient-to-r from-cyan-400/20 to-amber-400/15 text-white border-cyan-300/70 shadow-[0_0_18px_rgba(56,189,248,0.28)]'
                                  : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {track.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Step 2: Smooth Sub-Role Reveal */}
                      {activeTrackObj && activeTrackObj.subs.length > 0 && (
                        <div className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-1.5">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                            {activeTrackObj.label} Specialization
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {activeTrackObj.subs.map((sub) => {
                              const activeSub = selectedSubRole === sub;
                              return (
                                <button
                                  key={sub}
                                  type="button"
                                  onClick={() => handleSelectSubRole(sub)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                                    activeSub
                                      ? 'bg-white text-slate-950 border-white font-bold shadow-sm'
                                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:border-white/25 hover:text-white'
                                  }`}
                                >
                                  {sub}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Inline Custom Technology Input (Other at Step 1 or Step 2) */}
                      {isCustomInputOpen && (
                        <div>
                          <input
                            ref={customTechInputRef}
                            type="text"
                            value={customTechText}
                            onChange={(e) => setCustomTechText(e.target.value)}
                            placeholder="Type your exact technology (e.g. Angular, Oracle HCM)..."
                            className="w-full bg-black/60 border border-cyan-400/50 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-400/20 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all"
                          />
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-300 hover:brightness-105 text-slate-950 font-display font-extrabold text-sm shadow-[0_0_32px_rgba(56,189,248,0.35)] transition-all flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.99] cursor-pointer"
                    >
                      {isSubmitting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Submitting...</span>
                        </>
                      ) : (
                        <>
                          <span>Request Callback</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>

                    <p className="text-center text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
                      <Lock className="w-3 h-3 text-emerald-400" />
                      <span>100% Private &amp; Confidential · No Spam</span>
                    </p>
                  </form>
                )}
              </TiltGlassCard>
            </div>
          </div>
        </section>

        {/* 3. Compact "The T-Spark Bridge" + Personal Candidate Portal Highlight */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 space-y-6">
          <div className="relative">
            <div
              aria-hidden="true"
              className="hidden md:block absolute top-1/2 left-8 right-8 h-px -translate-y-1/2 bg-gradient-to-r from-cyan-400/20 via-indigo-400/40 to-amber-400/25 pointer-events-none"
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 relative z-10">
              {[
                {
                  step: '01',
                  title: 'Profile & Resume Architecture',
                  desc: 'Rebuilt to clear ATS filters and unlock real recruiter calls.',
                },
                {
                  step: '02',
                  title: 'Live Interview Backing',
                  desc: 'Structured slot booking & real-time technical support across every round.',
                },
                {
                  step: '03',
                  title: 'Offer & On-Job Support',
                  desc: 'Smooth transition from offer negotiation through your initial project milestones.',
                },
              ].map((item) => (
                <TiltGlassCard key={item.step} maxTilt={3} className="p-5">
                  <span className="font-mono tabular-nums text-[11px] font-bold text-cyan-300 tracking-wider">
                    {item.step}
                  </span>
                  <h3 className="font-display text-base font-extrabold text-white tracking-tight mt-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed mt-1.5">
                    {item.desc}
                  </p>
                </TiltGlassCard>
              ))}
            </div>
          </div>

          {/* Dedicated Personal Candidate Portal Highlight Card */}
          <TiltGlassCard maxTilt={2.5} className="p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1.5 max-w-2xl">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  <Sparkles className="w-3 h-3" />
                  <span>Included With Onboarding</span>
                </span>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight">
                  Your Own Personal Candidate Portal
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Every onboarded candidate gets a dedicated personal portal to manage their master resume, book verified interview slots, and track every scheduled round in real time.
                </p>
              </div>

              {/* Miniature UI Preview Strip */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs font-semibold text-white">
                  <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Master Resume</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs font-semibold text-white">
                  <CalendarCheck className="w-3.5 h-3.5 text-cyan-300" />
                  <span>Verified Slots</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.05] border border-white/15 text-xs font-semibold text-white">
                  <Activity className="w-3.5 h-3.5 text-amber-300" />
                  <span>Live Schedule</span>
                </span>
              </div>
            </div>
          </TiltGlassCard>

          {/* Technologies & Commitment Strip */}
          <div className="rounded-2xl bg-[#0b1121]/70 backdrop-blur-xl border border-white/10 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_DOMAINS.map((domain) => (
                <span
                  key={domain}
                  className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] font-medium text-slate-200"
                >
                  {domain}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-300 shrink-0">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Dedicated 1-on-1 Backing
              </span>
              <span className="text-slate-600">•</span>
              <span>Personal Portal Included</span>
              <span className="text-slate-600">•</span>
              <span>Strict Privacy</span>
            </div>
          </div>
        </section>
      </main>

      {/* 4. Minimal Clean Footer (No Public Candidate Portal Link) */}
      <footer className="border-t border-white/10 bg-[#050811]/70 backdrop-blur-md py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>© 2026 T-Spark Solutions. All rights reserved.</p>
          <a
            href="https://wa.me/919032598858"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>WhatsApp Support</span>
          </a>
        </div>
      </footer>

      {/* Instant Continuous Cinematic Video Lightbox Modal (Zero Gating) */}
      {isVideoOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-lg flex items-center justify-center p-4"
          onClick={() => setIsVideoOpen(false)}
        >
          <div
            className="relative max-w-3xl w-full bg-[#0b1121] border border-white/15 rounded-3xl p-4 sm:p-6 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <strong className="font-display text-sm sm:text-base font-bold text-white tracking-tight">
                How T-Spark Bridges the Gap
              </strong>
              <button
                type="button"
                onClick={() => setIsVideoOpen(false)}
                aria-label="Close video"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {videoLoadError ? (
              <div className="rounded-2xl bg-black/60 border border-white/10 p-8 text-center">
                <p className="text-xs sm:text-sm text-slate-300">
                  Video file not found — place tspark-promo.mp4 in /public
                </p>
              </div>
            ) : embedUrl ? (
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
                <iframe
                  src={embedUrl}
                  title="T-Spark Promo Video"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="flex items-center justify-center bg-black rounded-2xl overflow-hidden">
                <video
                  src={promoVideoSrc}
                  controls
                  autoPlay
                  loop
                  playsInline
                  onError={() => setVideoLoadError(true)}
                  className="max-h-[80vh] w-auto max-w-full mx-auto rounded-2xl shadow-2xl"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
