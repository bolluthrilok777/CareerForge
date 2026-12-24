'use client';

import { useState, useEffect } from 'react';

// Centralized Date & Schedule Helpers (IST / local browser time, never UTC toISOString().split('T')[0])

export function formatLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateStr(): string {
  return formatLocalDateStr(new Date());
}

export function getUpcomingDates(daysCount = 14): { dateStr: string; label: string; dayName: string }[] {
  const dates = [];
  const now = new Date();

  for (let i = 0; i < daysCount; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12, 0, 0);
    const dateStr = formatLocalDateStr(d);
    const dayName = i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-US', { weekday: 'short' });
    const label = d.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
    dates.push({ dateStr, label, dayName });
  }
  return dates;
}

export const DEFAULT_SLOT_TIME = '02:30 PM IST';

/**
 * Converts formatted time string (e.g. "02:30 PM IST", "14:30", or "10:00 AM") to minutes from midnight.
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const ampmMatch = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (ampmMatch) {
    let hours = parseInt(ampmMatch[1], 10);
    const minutes = parseInt(ampmMatch[2], 10);
    const meridiem = ampmMatch[3].toUpperCase();
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
    return hours * 60 + minutes;
  }
  const h24Match = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (h24Match) {
    return parseInt(h24Match[1], 10) * 60 + parseInt(h24Match[2], 10);
  }
  return 0;
}

/**
 * Converts 24h "HH:mm" string to "hh:mm AM/PM IST".
 */
export function format24hToSlotTime(hhmm: string): string {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  let hours = parseInt(match[1], 10);
  const mins = match[2];
  const meridiem = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${String(hours).padStart(2, '0')}:${mins} ${meridiem} IST`;
}

/**
 * Returns true if the given dateStr (YYYY-MM-DD) and timeStr are <= current local time.
 */
export function isSlotPassed(dateStr: string, timeStr: string, now: Date = new Date()): boolean {
  if (!dateStr) return false;
  const todayStr = formatLocalDateStr(now);
  if (dateStr < todayStr) return true;
  if (dateStr > todayStr) return false;
  const slotMins = parseTimeToMinutes(timeStr);
  const currentMins = now.getHours() * 60 + now.getMinutes();
  return slotMins <= currentMins;
}

/**
 * Computes timestamp (ms) for sorting scheduled slots.
 */
export function getSlotTimestampMs(dateStr?: string | null, timeStr?: string | null, fallbackCreatedAt?: string | null): number {
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const mins = timeStr ? parseTimeToMinutes(timeStr) : 0;
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return new Date(y, m - 1, d, hrs, remMins, 0).getTime();
  }
  if (fallbackCreatedAt) {
    const ts = new Date(fallbackCreatedAt).getTime();
    if (!Number.isNaN(ts)) return ts;
  }
  return 0;
}

/**
 * Computes screenshot_expires_at = scheduled interview timestamp + 24 hours (ISO string).
 */
export function computeScreenshotExpiresAt(dateStr: string, timeStr: string): string {
  const baseMs = getSlotTimestampMs(dateStr, timeStr) || Date.now();
  return new Date(baseMs + 24 * 60 * 60 * 1000).toISOString();
}

// Client Hook that avoids Next.js prerender error by populating on mount
export function useLiveUpcomingDates(daysCount = 14) {
  const [upcomingDates, setUpcomingDates] = useState<{ dateStr: string; label: string; dayName: string }[]>([]);
  const [todayStr, setTodayStr] = useState<string>('');

  useEffect(() => {
    const today = getTodayDateStr();
    setTodayStr(today);
    setUpcomingDates(getUpcomingDates(daysCount));
  }, [daysCount]);

  return { upcomingDates, todayStr };
}

// Live clock hook updating every 30s for real-time passed-slot detection
export function useLiveNow(intervalMs = 30000): Date | null {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);

  return now;
}
