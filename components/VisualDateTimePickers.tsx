'use client';

import React, { useState } from 'react';
import { Calendar, Clock, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatLocalDateStr, getTodayDateStr, parseTimeToMinutes } from '@/lib/dates';

interface VisualDatePickerProps {
  value: string;
  onChange: (dateStr: string) => void;
  todayStr?: string;
}

export function VisualDatePickerButton({ value, onChange, todayStr }: VisualDatePickerProps) {
  const [open, setOpen] = useState(false);
  const effectiveToday = todayStr || getTodayDateStr();

  const initialDate = value && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const firstDayOfMonth = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            const [y, m] = value.split('-').map(Number);
            setViewYear(y);
            setViewMonth(m - 1);
          }
          setOpen(true);
        }}
        className="w-full flex items-center justify-between gap-2 bg-black border border-zinc-800 hover:border-zinc-600 rounded-xl px-3 py-2 text-xs text-white transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 font-mono">
          <Calendar className="w-3.5 h-3.5 text-zinc-400" />
          <span>{value || 'Pick a date'}</span>
        </span>
        <span className="text-[11px] font-bold text-zinc-400">Open Calendar</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121214] border border-zinc-800 rounded-3xl max-w-xs w-full p-5 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between">
              <strong className="text-sm font-extrabold">Select Interview Date</strong>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={goPrevMonth}
                className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-extrabold">
                {monthNames[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={goNextMonth}
                className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-zinc-500">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
                <div key={`empty-${idx}`} />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const d = new Date(viewYear, viewMonth, dayNum, 12, 0, 0);
                const dateStr = formatLocalDateStr(d);
                const isPast = dateStr < effectiveToday;
                const isSelected = dateStr === value;
                const isToday = dateStr === effectiveToday;

                return (
                  <button
                    key={dateStr}
                    type="button"
                    disabled={isPast}
                    onClick={() => {
                      onChange(dateStr);
                      setOpen(false);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition-all ${
                      isPast
                        ? 'text-zinc-700 cursor-not-allowed'
                        : isSelected
                        ? 'bg-white text-black font-extrabold shadow-sm cursor-pointer'
                        : isToday
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/25 cursor-pointer'
                        : 'text-zinc-200 hover:bg-zinc-800 cursor-pointer'
                    }`}
                  >
                    {dayNum}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

interface VisualTimePickerProps {
  value: string;
  selectedDate: string;
  onChange: (timeStr: string) => void;
  now?: Date | null;
}

export function VisualTimePickerButton({
  value,
  selectedDate,
  onChange,
  now,
}: VisualTimePickerProps) {
  const [open, setOpen] = useState(false);

  const currentNow = now || new Date();
  const todayStr = formatLocalDateStr(currentNow);
  const isToday = selectedDate === todayStr;
  const currentMinutes = currentNow.getHours() * 60 + currentNow.getMinutes();

  // Parse initial hour/min/meridiem from value
  const parsedMatch = value.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  const [hour12, setHour12] = useState<number>(parsedMatch ? parseInt(parsedMatch[1], 10) : 2);
  const [minute, setMinute] = useState<number>(parsedMatch ? parseInt(parsedMatch[2], 10) : 30);
  const [meridiem, setMeridiem] = useState<'AM' | 'PM'>(
    parsedMatch ? (parsedMatch[3].toUpperCase() as 'AM' | 'PM') : 'PM'
  );

  const candidateTimeStr = `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${meridiem} IST`;
  const candidateMins = parseTimeToMinutes(candidateTimeStr);
  const isCandidatePassed = isToday && candidateMins <= currentMinutes;

  const quickTimes = [
    '09:00 AM IST', '10:30 AM IST', '12:00 PM IST',
    '02:00 PM IST', '04:00 PM IST', '06:00 PM IST',
    '07:30 PM IST', '09:00 PM IST',
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => {
          const m = value.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
          if (m) {
            setHour12(parseInt(m[1], 10));
            setMinute(parseInt(m[2], 10));
            setMeridiem(m[3].toUpperCase() as 'AM' | 'PM');
          }
          setOpen(true);
        }}
        className="w-full flex items-center justify-between gap-2 bg-black border border-zinc-800 hover:border-zinc-600 rounded-xl px-3 py-2 text-xs text-white transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 font-mono">
          <Clock className="w-3.5 h-3.5 text-zinc-400" />
          <span>{value || 'Pick exact time'}</span>
        </span>
        <span className="text-[11px] font-bold text-zinc-400">Open Time Picker</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121214] border border-zinc-800 rounded-3xl max-w-xs w-full p-5 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between">
              <strong className="text-sm font-extrabold">Select Exact Time (IST)</strong>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Hour / Minute / AM-PM Controls */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 mb-1">Hour</label>
                <select
                  value={hour12}
                  onChange={(e) => setHour12(Number(e.target.value))}
                  className="w-full bg-black border border-zinc-800 rounded-xl px-2.5 py-2 text-xs font-mono text-white"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 mb-1">Minute</label>
                <select
                  value={minute}
                  onChange={(e) => setMinute(Number(e.target.value))}
                  className="w-full bg-black border border-zinc-800 rounded-xl px-2.5 py-2 text-xs font-mono text-white"
                >
                  {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => (
                    <option key={m} value={m}>{String(m).padStart(2, '0')}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 mb-1">AM / PM</label>
                <div className="grid grid-cols-2 gap-1 bg-black border border-zinc-800 rounded-xl p-1">
                  {(['AM', 'PM'] as const).map((mer) => (
                    <button
                      key={mer}
                      type="button"
                      onClick={() => setMeridiem(mer)}
                      className={`py-1.5 text-[11px] font-extrabold rounded-lg cursor-pointer ${
                        meridiem === mer ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {mer}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Quick Custom Presets */}
            <div>
              <span className="block text-[10px] font-bold text-zinc-400 mb-1.5">Quick Pick</span>
              <div className="grid grid-cols-2 gap-1.5">
                {quickTimes.map((qt) => {
                  const qtPassed = isToday && parseTimeToMinutes(qt) <= currentMinutes;
                  return (
                    <button
                      key={qt}
                      type="button"
                      disabled={qtPassed}
                      onClick={() => {
                        onChange(qt);
                        setOpen(false);
                      }}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-mono border transition-colors ${
                        qtPassed
                          ? 'bg-zinc-950 border-zinc-900 text-zinc-600 opacity-50 cursor-not-allowed'
                          : 'bg-black border-zinc-800 text-zinc-200 hover:border-zinc-500 cursor-pointer'
                      }`}
                    >
                      {qt.replace(' IST', '')} {qtPassed ? '(Passed)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {isCandidatePassed && (
              <p className="text-[11px] text-amber-400 font-bold">
                This time has already passed today. Please choose a future time.
              </p>
            )}

            <button
              type="button"
              disabled={isCandidatePassed}
              onClick={() => {
                onChange(candidateTimeStr);
                setOpen(false);
              }}
              className="w-full bg-white hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed text-black font-extrabold text-xs py-2.5 rounded-xl cursor-pointer"
            >
              Set Time: {candidateTimeStr}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
