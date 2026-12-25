'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  LogOut,
  Download,
  X,
  RefreshCw,
  Calendar,
  Clock,
  CheckCircle2,
  FileText,
  ShieldCheck,
  ArrowRight,
  Upload,
  Check,
  Building,
  ChevronRight,
  AlertTriangle,
  MessageCircle,
  Edit3,
  User,
  Trash2,
  ArrowLeft,
  Users
} from 'lucide-react';
import {
  supabase,
  DatabaseClient,
  DatabaseInterviewSlot
} from '@/lib/supabase';
import { broadcastSync, subscribeToSync } from '@/lib/portalSync';
import { triggerWhatsAppAlert } from '@/lib/whatsappNotify';
import {
  checkSlotCollision,
  getTimeSlotsAvailability,
  STANDARD_TIME_SLOTS
} from '@/lib/slotCollision';
import { serializeSlotProof } from '@/lib/inviteProof';
import {
  getUpcomingDates,
  getTodayDateStr,
  DEFAULT_SLOT_TIME,
  useLiveUpcomingDates,
  useLiveNow,
  isSlotPassed,
  getSlotTimestampMs,
  format24hToSlotTime,
  parseTimeToMinutes,
} from '@/lib/dates';
import { compressScreenshotFile } from '@/lib/imageCompress';
import { VisualDatePickerButton, VisualTimePickerButton } from '@/components/VisualDateTimePickers';

// Production Client & Cohort State
const FALLBACK_CLIENTS: DatabaseClient[] = [];
const INITIAL_COHORT_SLOTS: DatabaseInterviewSlot[] = [];

function timeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export default function CandidatePortal() {
  // Auth State
  const [phoneInput, setPhoneInput] = useState('');
  const [currentClient, setCurrentClient] = useState<DatabaseClient | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Slots & 3-Screen Navigation State
  const [allSlots, setAllSlots] = useState<DatabaseInterviewSlot[]>([]);
  const [activeView, setActiveView] = useState<'home' | 'my-interviews' | 'all-bookings'>('home');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modal State
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const [isSubmittingSlot, setIsSubmittingSlot] = useState(false);

  // Custom Round Type State
  const [isCustomRound, setIsCustomRound] = useState(false);
  const [customRoundText, setCustomRoundText] = useState('');

  // Edit Profile Modal State
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [editProfileForm, setEditProfileForm] = useState({
    full_name: '',
    tech_stack: '',
    current_ctc_lpa: '',
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Booking Form State
  const [slotForm, setSlotForm] = useState({
    company_name: '',
    round_type: 'Technical Coding L1',
    scheduled_date: '',
    scheduled_time: DEFAULT_SLOT_TIME,
    jd_text: '',
  });

  // Edit My Slot (Reschedule) Modal State
  const [editingMySlot, setEditingMySlot] = useState<DatabaseInterviewSlot | null>(null);
  const [editMySlotForm, setEditMySlotForm] = useState({
    company_name: '',
    round_type: 'Technical Coding L1',
    scheduled_date: '',
    scheduled_time: DEFAULT_SLOT_TIME,
    jd_text: '',
  });
  const [isEditMySlotCustomRound, setIsEditMySlotCustomRound] = useState(false);
  const [editMySlotCustomRoundText, setEditMySlotCustomRoundText] = useState('');
  const [isSavingMySlotEdit, setIsSavingMySlotEdit] = useState(false);
  const [editMySlotError, setEditMySlotError] = useState<string | null>(null);

  // Real OCR Recruiter Invite Scanner (24-Hour retention)
  const [inviteFile, setInviteFile] = useState<File | null>(null);
  const [invitePreviewUrl, setInvitePreviewUrl] = useState<string | null>(null);
  const [isScanningInvite, setIsScanningInvite] = useState(false);
  const [inviteVerified, setInviteVerified] = useState<boolean>(false);
  const [ocrData, setOcrData] = useState<{
    preview_data_url?: string;
    uploaded_at?: string;
    expires_at?: string;
    confidence?: number;
    isGenuine?: boolean;
    verificationSignals?: string[];
    meetingLink?: string | null;
  } | null>(null);
  const [scanStatusText, setScanStatusText] = useState<string | null>(null);
  const [screenshotStepUnlocked, setScreenshotStepUnlocked] = useState(false);
  const [screenshotPath, setScreenshotPath] = useState<string | null>(null);
  const [screenshotVerified, setScreenshotVerified] = useState(false);
  const [scannedDate, setScannedDate] = useState<string | null>(null);
  const [scannedTime, setScannedTime] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null);
  const [deletingSlotId, setDeletingSlotId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveNow = useLiveNow(30000);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Restore session from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('cf_current_client');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && parsed.id) {
          setCurrentClient(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Fetch live client details & slots from server API (cache: 'no-store' so Admin toggles sync immediately)
  const loadPortalData = async () => {
    try {
      const qs = currentClient?.id ? `?clientId=${encodeURIComponent(currentClient.id)}` : '';
      const res = await fetch(`/api/candidate/slots${qs}`, { cache: 'no-store' });
      const json = await res.json().catch(() => null);

      if (res.ok && json?.success) {
        if (Array.isArray(json.slots)) {
          setAllSlots(json.slots);
        }
        if (json.client) {
          setCurrentClient((prev) => ({
            ...prev,
            ...json.client,
            profiles_status: json.client.naukri_status || json.client.profiles_status || 'in_progress',
          }));
          localStorage.setItem('cf_current_client', JSON.stringify(json.client));
        }
        return;
      }

      const { data: slotsData, error: slotsErr } = await supabase
        .from('interview_slots')
        .select('*, client:clients(*)')
        .order('scheduled_date', { ascending: true });

      if (!slotsErr && slotsData) {
        setAllSlots(slotsData);
      }
    } catch (err) {
      console.error('Network error loading portal data:', err);
    }
  };

  useEffect(() => {
    loadPortalData();

    // 1. Supabase Postgres Realtime Subscription for cross-device & instant sync
    const realtimeChannel = supabase
      .channel('portal_realtime_interview_slots')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'interview_slots' },
        () => {
          loadPortalData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients' },
        () => {
          loadPortalData();
        }
      )
      .subscribe();

    // 2. Real-time synchronization with Admin Portal via BroadcastChannel
    const unsubscribe = subscribeToSync((msg) => {
      loadPortalData();
      if (msg.type === 'RESUME_UPDATED') {
        showToast('Your ATS Verified Resume has been updated!');
      } else if (msg.type === 'CLIENT_UPDATED') {
        showToast('Your Job Profiles status was updated.');
      } else if (msg.type === 'SLOT_UPDATED') {
        showToast('Your interview prep status was updated.');
      }
    });

    // 3. Refetch on window focus / tab visibility so Admin toggles reflect immediately
    const handleFocusRefresh = () => {
      if (document.visibilityState === 'visible') {
        loadPortalData();
      }
    };
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);

    return () => {
      supabase.removeChannel(realtimeChannel);
      unsubscribe();
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
    };
  }, [currentClient?.id]);

  // Open Edit/Reschedule My Slot Modal
  const handleOpenEditMySlot = (slot: DatabaseInterviewSlot) => {
    const standardRounds = [
      'Technical Coding L1',
      'System Design L2',
      'Screening Round',
      'Hiring Manager L3',
      'HR Discussion',
    ];
    const isCustom = !standardRounds.includes(slot.round_type);
    setIsEditMySlotCustomRound(isCustom);
    setEditMySlotCustomRoundText(isCustom ? slot.round_type : '');
    setEditMySlotForm({
      company_name: slot.company_name || '',
      round_type: isCustom ? 'Custom' : slot.round_type,
      scheduled_date: slot.scheduled_date || getTodayDateStr(),
      scheduled_time: slot.scheduled_time || DEFAULT_SLOT_TIME,
      jd_text: slot.jd_text || '',
    });
    setEditMySlotError(null);
    setEditingMySlot(slot);
  };

  // Save Edit/Reschedule My Slot (Resets status to 'requested' for Admin Re-Approval)
  const handleSaveMySlotEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMySlot) return;
    setEditMySlotError(null);

    const effectiveRoundType = isEditMySlotCustomRound
      ? editMySlotCustomRoundText.trim()
      : editMySlotForm.round_type;

    if (isEditMySlotCustomRound && !editMySlotCustomRoundText.trim()) {
      setEditMySlotError('Please enter your custom round type name.');
      return;
    }

    // Clash detection against all other slots
    const collision = checkSlotCollision(
      editMySlotForm.scheduled_time,
      editMySlotForm.scheduled_date,
      allSlots,
      editingMySlot.id
    );
    if (collision.isClash) {
      setEditMySlotError(
        collision.message || 'This time slot is already booked. Please choose an open slot.'
      );
      return;
    }

    setIsSavingMySlotEdit(true);
    try {
      const updatePayload = {
        company_name: editMySlotForm.company_name.trim(),
        round_type: effectiveRoundType,
        scheduled_date: editMySlotForm.scheduled_date,
        scheduled_time: editMySlotForm.scheduled_time,
        jd_text: editMySlotForm.jd_text.trim() || null,
        status: 'requested' as const, // Automatically reset for admin approval!
      };

      const { data, error } = await supabase
        .from('interview_slots')
        .update(updatePayload)
        .eq('id', editingMySlot.id)
        .select('*, client:clients(*)');

      if (error) throw new Error(error.message);

      const updatedSlot = data && data[0] ? data[0] : { ...editingMySlot, ...updatePayload };

      setAllSlots((prev) =>
        prev.map((s) => (s.id === editingMySlot.id ? updatedSlot : s))
      );

      broadcastSync('SLOT_UPDATED', { slotId: editingMySlot.id, ...updatePayload });

      // Trigger WhatsApp Alert to Admin
      triggerWhatsAppAlert('client_slot_rescheduled', {
        client_name: currentClient?.full_name || 'Candidate',
        company_name: editMySlotForm.company_name.trim(),
        round_type: effectiveRoundType,
        date: editMySlotForm.scheduled_date,
        time: editMySlotForm.scheduled_time,
      });

      showToast('Interview slot updated! Requested admin re-approval.');
      setEditingMySlot(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not update slot. Please try again.';
      setEditMySlotError(msg);
    } finally {
      setIsSavingMySlotEdit(false);
    }
  };

  // Fast client-side image downscale (max 800px) so upload & OCR complete in ~1 second
  const resizeImageForOcr = async (file: File): Promise<Blob> => {
    return new Promise((resolve) => {
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        const maxDim = 800; // Optimal 800px: crisp text, 3x faster OCR
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              resolve(blob || file);
            },
            'image/jpeg',
            0.8
          );
        } else {
          resolve(file);
        }
      };
      img.onerror = () => resolve(file);
      img.src = objectUrl;
    });
  };

  // Smart AI Screenshot Scanner (Resets all fields -> Compress -> Drive Upload + Gemini Scan in PARALLEL)
  const handleDropInvite = async (file: File) => {
    if (!file || !file.type.startsWith('image/')) {
      showToast('Please select an image file (PNG, JPG, or WEBP).');
      return;
    }

    // 1. Immediately reset ALL booking fields & scan state before starting
    if (invitePreviewUrl) URL.revokeObjectURL(invitePreviewUrl);
    setInviteFile(file);
    const localUrl = URL.createObjectURL(file);
    setInvitePreviewUrl(localUrl);
    setIsScanningInvite(true);
    setInviteVerified(false);
    setScreenshotVerified(false);
    setScreenshotPath(null);
    setUploadError(null);
    setScreenshotStepUnlocked(false);
    setScannedDate(null);
    setScannedTime(null);
    setOcrData(null);
    setIsCustomRound(false);
    setCustomRoundText('');
    setSlotForm({
      company_name: '',
      round_type: 'Technical Coding L1',
      scheduled_date: '',
      scheduled_time: '',
      jd_text: '',
    });
    setScanStatusText('Scanning...');

    try {
      const compressedFile = await compressScreenshotFile(file, 1024, 0.7);
      const cleanDate = getTodayDateStr();
      const safeName = (currentClient?.full_name || 'Candidate').replace(/[^a-zA-Z0-9_-]/g, '_');
      const driveFilename = `${cleanDate}_Interview_${safeName}.jpg`;

      const uploadForm = new FormData();
      uploadForm.append('file', compressedFile, compressedFile.name);
      uploadForm.append('filename', driveFilename);
      const scanForm = new FormData();
      scanForm.append('file', compressedFile, compressedFile.name);

      const uploadController = new AbortController();
      const uploadTimeout = setTimeout(() => uploadController.abort(), 15000);
      const scanController = new AbortController();
      const scanTimeout = setTimeout(() => scanController.abort(), 10000);

      const [uploadSettled, scanSettled] = await Promise.allSettled([
        fetch('/api/upload-screenshot', {
          method: 'POST',
          body: uploadForm,
          signal: uploadController.signal,
        })
          .then((r) => r.json())
          .finally(() => clearTimeout(uploadTimeout)),
        fetch('/api/scan-screenshot', {
          method: 'POST',
          body: scanForm,
          signal: scanController.signal,
        })
          .then((r) => r.json())
          .finally(() => clearTimeout(scanTimeout)),
      ]);

      // 1. Handle Upload Result
      if (uploadSettled.status === 'fulfilled' && uploadSettled.value?.success && uploadSettled.value?.screenshot_path) {
        console.log('[T-Spark Upload]', {
          storage: uploadSettled.value.storage,
          screenshot_path: uploadSettled.value.screenshot_path,
          driveError: uploadSettled.value.driveError,
        });
        setScreenshotPath(uploadSettled.value.screenshot_path);
        setUploadError(null);
      } else {
        const uploadErr =
          uploadSettled.status === 'rejected'
            ? (uploadSettled.reason instanceof Error ? uploadSettled.reason.message : String(uploadSettled.reason))
            : uploadSettled.value?.error || 'Upload failed';
        console.error('❌ Screenshot upload error:', uploadErr);
        setScreenshotPath(null);
        setUploadError(`Screenshot upload failed: ${uploadErr}`);
        showToast(`Screenshot upload failed: ${uploadErr}`);
      }

      // 2. Handle AI Scan Result
      const scanJson = scanSettled.status === 'fulfilled' ? scanSettled.value : null;
      const formattedTime = scanJson?.time ? format24hToSlotTime(String(scanJson.time)) : null;

      if (scanJson?.success && scanJson?.detected) {
        setInviteVerified(true);
        setScreenshotVerified(true);
        setScannedDate(scanJson.date || null);
        setScannedTime(formattedTime || null);

        setSlotForm((prev) => ({
          ...prev,
          company_name: scanJson.company_name || '',
          round_type: scanJson.round_type || 'Technical Coding L1',
          scheduled_date: scanJson.date || todayStr || getTodayDateStr(),
          scheduled_time: formattedTime || DEFAULT_SLOT_TIME,
        }));

        if (
          scanJson.round_type &&
          !['Technical Coding L1', 'System Design L2', 'Screening Round', 'Hiring Manager L3', 'HR Discussion'].includes(scanJson.round_type)
        ) {
          setIsCustomRound(true);
          setCustomRoundText(scanJson.round_type);
        }

        showToast('Auto-scanned interview details from screenshot!');
      } else {
        setInviteVerified(false);
        setScreenshotVerified(false);
        setScannedDate(null);
        setScannedTime(null);
        setSlotForm((prev) => ({
          ...prev,
          company_name: '',
          round_type: 'Technical Coding L1',
          scheduled_date: '',
          scheduled_time: '',
        }));
        showToast('Screenshot attached — please fill details manually below.');
      }
    } catch (err) {
      console.error('Scan error:', err);
      setInviteVerified(false);
      setScreenshotVerified(false);
      setScannedDate(null);
      setScannedTime(null);
    } finally {
      setIsScanningInvite(false);
      setScanStatusText(null);
      setScreenshotStepUnlocked(true);
    }
  };

  const handleRemoveScreenshot = () => {
    if (invitePreviewUrl) URL.revokeObjectURL(invitePreviewUrl);
    setInviteFile(null);
    setInvitePreviewUrl(null);
    setInviteVerified(false);
    setScreenshotVerified(false);
    setScreenshotPath(null);
    setUploadError(null);
    setScreenshotStepUnlocked(false);
    setScannedDate(null);
    setScannedTime(null);
    setOcrData(null);
    setSlotForm({
      company_name: '',
      round_type: 'Technical Coding L1',
      scheduled_date: '',
      scheduled_time: '',
      jd_text: '',
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDeletePendingSlot = async (slotId: string) => {
    if (!currentClient?.id) return;
    setDeletingSlotId(slotId);
    try {
      const res = await fetch('/api/candidate/delete-slot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotId, candidateId: currentClient.id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not delete slot');
      }
      setAllSlots((prev) => prev.filter((s) => s.id !== slotId));
      setConfirmDeleteSlotId(null);
      broadcastSync('SLOT_UPDATED', { slotId, deleted: true });
      showToast('Interview request deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete slot.');
    } finally {
      setDeletingSlotId(null);
    }
  };

  // Submit Slot Request with Strict Asterisk Field Validation
  const handleSubmitSlotRequest = async (e: React.FormEvent) => {
    e.preventDefault();

    // 1. Strict Asterisk Validation
    if (!slotForm.company_name.trim()) {
      showToast('Please enter the company name.');
      return;
    }

    const effectiveRoundType = isCustomRound ? customRoundText.trim() : slotForm.round_type;
    if (isCustomRound && !customRoundText.trim()) {
      showToast('Please enter your custom interview round type.');
      return;
    }

    if (!slotForm.scheduled_date) {
      showToast('Please select your interview date.');
      return;
    }

    if (!slotForm.scheduled_time) {
      showToast('Please select your interview time slot.');
      return;
    }

    if (isSlotPassed(slotForm.scheduled_date, slotForm.scheduled_time, liveNow || new Date())) {
      showToast('This time slot has already passed. Please select a future time.');
      return;
    }

    // 2. Strict Unified Slot Collision Prevention (Approved-only blocking)
    const collision = checkSlotCollision(
      slotForm.scheduled_time,
      slotForm.scheduled_date,
      allSlots
    );
    if (collision.isClash) {
      showToast(
        collision.message || 'This time slot is already booked. Please choose an open slot.'
      );
      return;
    }

    setIsSubmittingSlot(true);

    if (!currentClient?.id) {
      showToast('Please sign in to request an interview slot.');
      setIsSubmittingSlot(false);
      return;
    }

    if (isScanningInvite || !screenshotPath) {
      showToast('Please wait for screenshot upload to finish before submitting.');
      return;
    }

    // 3. Serialize metadata
    const serializedJd = serializeSlotProof(slotForm.jd_text, ocrData);

    const newSlotPayload = {
      client_id: currentClient.id,
      company_name: slotForm.company_name.trim(),
      round_type: effectiveRoundType,
      scheduled_date: slotForm.scheduled_date,
      scheduled_time: slotForm.scheduled_time,
      jd_text: serializedJd || null,
      status: 'requested' as const,
      round_fee: '0',
      screenshot_path: screenshotPath,
      screenshot_verified: effectiveScreenshotVerified,
    };

    try {
      const res = await fetch('/api/candidate/create-slot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSlotPayload),
      });
      const json = await res.json().catch(() => ({}));

      if (!res.ok || !json?.success || !json?.slot) {
        throw new Error(json?.error || 'Failed to submit slot request.');
      }

      const createdSlot: DatabaseInterviewSlot = json.slot;

      setAllSlots((prev) => [createdSlot, ...prev]);

      broadcastSync('SLOT_CREATED', createdSlot);

      // Trigger official Meta WhatsApp Cloud API alert (non-blocking)
      triggerWhatsAppAlert('client_slot_request', {
        client_name: currentClient.full_name || 'Enrolled Client',
        company_name: slotForm.company_name.trim(),
        round_type: effectiveRoundType,
        date: slotForm.scheduled_date,
        time: slotForm.scheduled_time,
      });

      showToast(`Slot requested for ${slotForm.company_name}! Mentor will get in touch.`);
      setIsRequestModalOpen(false);
      handleRemoveScreenshot();
      setActiveView('my-interviews');
    } catch (err: unknown) {
      console.error('Error submitting slot request:', err);
      showToast(err instanceof Error ? err.message : 'Could not submit slot. Please try again.');
    } finally {
      setIsSubmittingSlot(false);
    }
  };

  // Login handler
  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const clean = phoneInput.replace(/\D/g, '');
    if (clean.length < 10) {
      setAuthError('Enter a valid 10-digit WhatsApp number.');
      return;
    }

    setIsAuthenticating(true);
    setTimeout(async () => {
      try {
        const { data, error } = await supabase
          .from('clients')
          .select('*')
          .or(`whatsapp_number.ilike.%${clean}%,whatsapp_number.eq.${clean},whatsapp_number.eq.${phoneInput.trim()}`)
          .limit(1);

        if (error) {
          throw new Error(error.message);
        }

        if (data && data.length > 0) {
          const client = data[0];
          client.profiles_status = client.naukri_status || client.profiles_status || 'in_progress';
          setCurrentClient(client);
          localStorage.setItem('cf_current_client', JSON.stringify(client));
          setIsAuthenticating(false);
          return;
        }

        // Real security check: No fake fallback
        setAuthError('No registered candidate found with this WhatsApp number. Please check the number or contact your onboarding mentor.');
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Login failed. Please verify your connection.');
      } finally {
        setIsAuthenticating(false);
      }
    }, 200);
  };

  const handleLogout = () => {
    setCurrentClient(null);
    localStorage.removeItem('cf_current_client');
  };

  const handleOpenEditProfile = () => {
    if (!currentClient) return;
    setEditProfileForm({
      full_name: currentClient.full_name || '',
      tech_stack: currentClient.tech_stack || '',
      current_ctc_lpa: String(currentClient.target_ctc_lpa || currentClient.current_ctc_lpa || '14.0'),
    });
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentClient?.id || !editProfileForm.full_name.trim()) return;

    setIsSavingProfile(true);
    const cleanCtc = editProfileForm.current_ctc_lpa.trim();
    const updatedClient: DatabaseClient = {
      ...currentClient,
      full_name: editProfileForm.full_name.trim(),
      tech_stack: editProfileForm.tech_stack.trim() || currentClient.tech_stack,
      target_ctc_lpa: cleanCtc || currentClient.target_ctc_lpa,
      current_ctc_lpa: cleanCtc || currentClient.current_ctc_lpa,
    };

    try {
      const { error } = await supabase
        .from('clients')
        .update({
          full_name: updatedClient.full_name,
          tech_stack: updatedClient.tech_stack,
          target_ctc_lpa: updatedClient.target_ctc_lpa,
        })
        .eq('id', currentClient.id);

      if (error) {
        throw new Error(error.message);
      }

      setCurrentClient(updatedClient);
      localStorage.setItem('cf_current_client', JSON.stringify(updatedClient));
      broadcastSync('CLIENT_UPDATED', { clientId: currentClient.id });
      showToast('Profile updated successfully!');
      setIsEditProfileOpen(false);
    } catch (err: unknown) {
      console.error('Error updating profile:', err);
      showToast(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const isDateEdited = Boolean(
    screenshotVerified &&
      scannedDate &&
      slotForm.scheduled_date &&
      slotForm.scheduled_date.trim() !== scannedDate.trim()
  );
  const isTimeEdited = Boolean(
    screenshotVerified &&
      scannedTime &&
      slotForm.scheduled_time &&
      parseTimeToMinutes(slotForm.scheduled_time) !== parseTimeToMinutes(scannedTime)
  );
  const isDateOrTimeEdited = isDateEdited || isTimeEdited;
  const effectiveScreenshotVerified = screenshotVerified && !isDateOrTimeEdited;

  const mySlots = [...allSlots]
    .filter((s) => s.client_id === currentClient?.id)
    .sort((a, b) => {
      const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
      const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
      if (bCreated !== aCreated) return bCreated - aCreated;
      return (
        getSlotTimestampMs(b.scheduled_date, b.scheduled_time, b.created_at) -
        getSlotTimestampMs(a.scheduled_date, a.scheduled_time, a.created_at)
      );
    });
  // STRICT APPROVED-ONLY FILTER for All Bookings
  const approvedBookings = [...allSlots]
    .filter((s) => s.status === 'approved')
    .sort(
      (a, b) =>
        getSlotTimestampMs(b.scheduled_date, b.scheduled_time, b.created_at) -
        getSlotTimestampMs(a.scheduled_date, a.scheduled_time, a.created_at)
    );

  const getInitials = (name?: string | null) => {
    const parts = (name || 'C').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  };

  const formatDayHeading = (dateStr: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const d = new Date(`${dateStr}T12:00:00`);
    const formatted = d.toLocaleDateString('en-US', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    if (todayStr && dateStr === todayStr) {
      return `Today · ${d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' })}`;
    }
    return formatted;
  };

  const groupSlotsByDateDesc = (list: DatabaseInterviewSlot[]) => {
    const grouped: Record<string, DatabaseInterviewSlot[]> = {};
    list.forEach((slot) => {
      const key = slot.scheduled_date || 'Unscheduled';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(slot);
    });
    return Object.entries(grouped)
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([dateStr, daySlots]) => {
        const approved = daySlots
          .filter((s) => s.status === 'approved')
          .sort((a, b) => parseTimeToMinutes(a.scheduled_time) - parseTimeToMinutes(b.scheduled_time));
        const unapproved = daySlots
          .filter((s) => s.status !== 'approved')
          .sort((a, b) => parseTimeToMinutes(a.scheduled_time) - parseTimeToMinutes(b.scheduled_time));
        return {
          dateStr,
          approved,
          unapproved,
          orderedSlots: [...approved, ...unapproved],
        };
      });
  };
  const { upcomingDates, todayStr } = useLiveUpcomingDates();
  const confirmedSlotsOnDate = approvedBookings.filter(
    (s) => s.scheduled_date === slotForm.scheduled_date
  );

  useEffect(() => {
    if (todayStr) {
      setSlotForm((prev) => (prev.scheduled_date ? prev : { ...prev, scheduled_date: todayStr }));
    }
  }, [todayStr]);

  const profilesStatus = currentClient?.naukri_status || currentClient?.profiles_status || 'in_progress';

  // -------------------------------------------------------------
  // LOGIN SCREEN (TRUE PURE DARK BLACK)
  // -------------------------------------------------------------
  if (!currentClient) {
    return (
      <div className="min-h-screen bg-black text-white flex flex-col justify-center px-4 py-12">
        <div className="w-full max-w-sm mx-auto">
          <div className="mb-8 text-center">
            <span className="inline-block px-3 py-1 text-xs font-bold uppercase tracking-wider rounded-full bg-zinc-900 text-zinc-300 border border-zinc-800 mb-3">
              Candidate Portal
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              T-Spark
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Interview clearance & mentor drills desk
            </p>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-3xl p-6 shadow-2xl space-y-4">
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Registered WhatsApp Number
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs font-mono text-zinc-500 font-bold">+91</span>
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="9999999999"
                    className="w-full bg-black border border-zinc-800 rounded-xl pl-12 pr-4 py-2.5 text-sm font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none transition-all"
                  />
                </div>
              </div>

              {authError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-400 font-bold">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isAuthenticating}
                className="w-full bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-md active:scale-[0.98]"
              >
                {isAuthenticating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <span>Enter Portal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>

            <div className="pt-3 border-t border-zinc-800/80 text-center text-[11px] text-zinc-500 font-medium">
              Authorized candidate access only
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // MAIN CANDIDATE PORTAL (TRUE PURE DARK BLACK THEME)
  // -------------------------------------------------------------
  return (
    <div className="min-h-screen bg-black text-white pb-20 pt-4 sm:pt-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-4 inset-x-4 max-w-sm mx-auto z-50 bg-zinc-900 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between text-xs border border-zinc-700">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-zinc-400 hover:text-white ml-2">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Container */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-4">
        {/* ======================================================== */}
        {/* SCREEN 1: CANDIDATE HOME INTERFACE (3 VERTICAL BLOCKS)   */}
        {/* ======================================================== */}
        {activeView === 'home' && (
          <>
            {/* Top Brand Bar */}
            <header className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <span className="text-[11px] font-semibold text-zinc-400 block leading-none">
                    T-Spark
                  </span>
                  <h1 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight mt-0.5">
                    Candidate Portal
                  </h1>
                </div>
              </div>
              <button
                onClick={handleLogout}
                title="Sign out"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white bg-zinc-950 hover:bg-zinc-900 rounded-xl transition-colors border border-zinc-800 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </header>

            {/* BLOCK 1: COMPACT UPPER PROFILE BOX (WITH MASTER RESUME & JOB PROFILE INSIDE) */}
            <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-zinc-800 border border-emerald-500/30 flex items-center justify-center text-sm font-display font-extrabold text-emerald-300 shrink-0">
                    {getInitials(currentClient.full_name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
                        {currentClient.full_name}
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        Active
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-zinc-400 mt-1">
                      <span className="font-medium text-zinc-300 truncate">
                        {currentClient.tech_stack || 'Software Engineering'}
                      </span>
                      <span className="text-zinc-600">•</span>
                      <span className="font-mono tabular-nums text-[11px]">
                        {currentClient.whatsapp_number}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenEditProfile}
                  className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-xl border border-zinc-800 text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                >
                  <Edit3 className="w-3 h-3 text-zinc-400" />
                  <span>Edit</span>
                </button>
              </div>

              {/* Integrated Bottom Strip: Master Resume & Job Profile */}
              <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-zinc-800/80">
                {/* Master Resume Compact Tile */}
                <div className="bg-black/60 border border-zinc-800/80 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block font-display text-xs font-bold text-white truncate">
                      Master Resume
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold mt-0.5 ${
                        currentClient.resume_url ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {currentClient.resume_url ? (
                        <>
                          <Check className="w-3 h-3 stroke-[3]" />
                          <span>ATS Verified</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          <span>In Progress</span>
                        </>
                      )}
                    </span>
                  </div>
                  {currentClient.resume_url ? (
                    <a
                      href={currentClient.resume_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Download Resume PDF"
                      className="p-1.5 text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 rounded-lg border border-zinc-800 transition-colors shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="p-1.5 text-zinc-600 bg-zinc-950 rounded-lg border border-zinc-900 cursor-not-allowed shrink-0">
                      <Download className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                {/* Job Profile Compact Tile */}
                <div className="bg-black/60 border border-zinc-800/80 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block font-display text-xs font-bold text-white truncate">
                      Job Profile
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold mt-0.5 ${
                        profilesStatus === 'Optimized' ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {profilesStatus === 'Optimized' ? (
                        <>
                          <Check className="w-3 h-3 stroke-[3]" />
                          <span>Optimized</span>
                        </>
                      ) : (
                        <>
                          <Clock className="w-3 h-3" />
                          <span>In Progress</span>
                        </>
                      )}
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-zinc-500 shrink-0 hidden sm:inline">
                    Naukri & LI
                  </span>
                </div>
              </div>
            </div>

            {/* BLOCK 2: TWO SMALL SIDE-BY-SIDE ACTION BUTTON BOXES */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setActiveView('my-interviews')}
                className="bg-[#111113] hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-2xl p-3.5 sm:p-4 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
                      <Calendar className="w-3.5 h-3.5" />
                    </div>
                    <span className="tabular-nums text-xs font-extrabold px-2 py-0.5 rounded-full bg-white text-black">
                      {mySlots.length}
                    </span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <strong className="font-display block text-sm sm:text-base font-extrabold text-white tracking-tight mt-2">
                  My Interviews
                </strong>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Your requests & status
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('all-bookings')}
                className="bg-[#111113] hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-600 rounded-2xl p-3.5 sm:p-4 text-left transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
                      <Users className="w-3.5 h-3.5" />
                    </div>
                    <span className="tabular-nums text-xs font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {approvedBookings.length}
                    </span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>
                <strong className="font-display block text-sm sm:text-base font-extrabold text-white tracking-tight mt-2">
                  All Bookings
                </strong>
                <span className="block text-[11px] text-zinc-400 mt-0.5">
                  Approved cohort slots
                </span>
              </button>
            </div>

            {/* BLOCK 3: REQUEST AN INTERVIEW SLOT CARD */}
            <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-extrabold text-white tracking-tight">
                    Request an Interview Slot
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Upload your invite screenshot to unlock & schedule 1-on-1 mentor prep.
                  </p>
                </div>
                {inviteFile && (
                  <button
                    type="button"
                    onClick={handleRemoveScreenshot}
                    className="text-[11px] font-semibold text-zinc-400 hover:text-white px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 cursor-pointer shrink-0"
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Step 1: Screenshot Dropzone */}
              <div>
                {!inviteFile ? (
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.files?.[0];
                      if (dropped) handleDropInvite(dropped);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-zinc-700 hover:border-zinc-500 rounded-2xl p-6 text-center cursor-pointer bg-black/60 hover:bg-black transition-colors"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const selected = e.target.files?.[0];
                        e.target.value = '';
                        if (selected) handleDropInvite(selected);
                      }}
                    />
                    <Upload className="w-5 h-5 mx-auto mb-2 text-zinc-400" />
                    <strong className="font-display block text-xs sm:text-sm font-bold text-white">
                      Drop invite screenshot here
                    </strong>
                    <span className="block text-[11px] text-zinc-400 mt-0.5">
                      or tap to choose · Gmail, Outlook, WhatsApp, Teams, Zoom
                    </span>
                  </div>
                ) : (
                  <div className="border border-zinc-800 rounded-2xl p-3 bg-black/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        {invitePreviewUrl && (
                          <img
                            src={invitePreviewUrl}
                            alt="Screenshot"
                            className="w-10 h-10 object-cover rounded-xl border border-zinc-700 shrink-0"
                          />
                        )}
                        <div className="overflow-hidden">
                          <p className="text-xs font-bold text-white truncate">
                            {inviteFile.name}
                          </p>
                          <span className="text-[10px] text-zinc-400 font-mono">
                            Uploaded
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveScreenshot}
                        className="p-1 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {uploadError && (
                      <div className="flex items-center gap-2 text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span>{uploadError}</span>
                      </div>
                    )}

                    {isScanningInvite ? (
                      <div className="flex items-center gap-2 text-xs text-zinc-300 pt-2 border-t border-zinc-800">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                        <span>{scanStatusText || 'Scanning...'}</span>
                      </div>
                    ) : screenshotVerified ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-xl">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>Auto-Scanned — details pre-filled below</span>
                        </div>
                        {isDateOrTimeEdited && (
                          <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                            Date/time edited — will submit as Unverified for Admin check
                          </div>
                        )}
                        {scannedDate && todayStr && scannedDate < todayStr && (
                          <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                            Note: This invite date ({scannedDate}) has passed — please pick an upcoming slot below.
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-start gap-2 text-xs font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Couldn&apos;t auto-read details — screenshot attached for Admin review, please fill manually.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Step 2: Form Fields (Unlocked after screenshot upload + scan) */}
              {screenshotStepUnlocked && !isScanningInvite && (
                <form onSubmit={handleSubmitSlotRequest} className="space-y-3.5 pt-3 border-t border-zinc-800/80">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Company Name *
                      </label>
                      <div className="relative">
                        <Building className="w-4 h-4 absolute left-3 top-2.5 text-zinc-500" />
                        <input
                          type="text"
                          required
                          value={slotForm.company_name}
                          onChange={(e) => setSlotForm({ ...slotForm, company_name: e.target.value })}
                          placeholder="e.g. Swiggy, Wells Fargo, PhonePe"
                          className="w-full bg-black border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-300 mb-1">
                        Interview Round *
                      </label>
                      <select
                        value={isCustomRound ? 'Custom' : slotForm.round_type}
                        onChange={(e) => {
                          if (e.target.value === 'Custom') {
                            setIsCustomRound(true);
                          } else {
                            setIsCustomRound(false);
                            setSlotForm({ ...slotForm, round_type: e.target.value });
                          }
                        }}
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                      >
                        <option value="Technical Coding L1">Technical Coding L1</option>
                        <option value="System Design L2">System Design L2</option>
                        <option value="Screening Round">Screening Round</option>
                        <option value="Hiring Manager L3">Hiring Manager L3</option>
                        <option value="HR Discussion">HR Discussion</option>
                        <option value="Custom">Custom (Enter manually)...</option>
                      </select>
                    </div>
                  </div>

                  {isCustomRound && (
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                        Custom Round Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={customRoundText}
                        onChange={(e) => setCustomRoundText(e.target.value)}
                        placeholder="e.g. Take-home review, Director Round, Live architecture"
                        className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Inline Date Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-300">
                        Interview Date (IST) *
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-zinc-400 font-bold">
                        {slotForm.scheduled_date}
                      </span>
                    </div>

                    <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                      {upcomingDates.map(({ dateStr, label, dayName }) => {
                        const isSelected = dateStr === slotForm.scheduled_date;
                        const bookedCount = allSlots.filter(
                          (s) => s.scheduled_date === dateStr && s.status === 'approved'
                        ).length;

                        return (
                          <button
                            key={dateStr}
                            type="button"
                            onClick={() => {
                              setSlotForm((prev) => ({ ...prev, scheduled_date: dateStr }));
                              const avail = getTimeSlotsAvailability(dateStr, allSlots);
                              const firstFree = avail.find(
                                (a) => !a.isBooked && !isSlotPassed(dateStr, a.time, liveNow || new Date())
                              );
                              if (firstFree) {
                                setSlotForm((prev) => ({ ...prev, scheduled_time: firstFree.time }));
                              }
                            }}
                            className={`flex flex-col items-center py-2 px-3 rounded-2xl border text-center shrink-0 transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-white text-black border-white shadow-md'
                                : 'bg-black border-zinc-800 text-zinc-400 hover:bg-zinc-900'
                            }`}
                          >
                            <span className="text-[10px] font-mono uppercase">{dayName}</span>
                            <strong className="text-xs font-extrabold mt-0.5 tabular-nums">{label}</strong>
                            <span
                              className={`text-[9px] mt-1 px-1 rounded font-mono tabular-nums ${
                                isSelected
                                  ? 'bg-zinc-800 text-white'
                                  : bookedCount > 0
                                  ? 'bg-zinc-900 text-zinc-500'
                                  : 'bg-zinc-900 text-emerald-400'
                              }`}
                            >
                              {bookedCount > 0 ? `${bookedCount} booked` : 'Open'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-1.5 border-t border-zinc-800/80">
                      <VisualDatePickerButton
                        value={slotForm.scheduled_date}
                        todayStr={todayStr}
                        onChange={(newDate) => {
                          setSlotForm((prev) => ({ ...prev, scheduled_date: newDate }));
                        }}
                      />
                    </div>
                  </div>

                  {/* Inline Time Slot Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-300">
                        Interview Time (IST) *
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-zinc-400 font-bold">
                        {slotForm.scheduled_time}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-black/60 border border-zinc-800 rounded-xl">
                      {getTimeSlotsAvailability(slotForm.scheduled_date, allSlots).map(
                        ({ time, isBooked, conflictInfo }) => {
                          const passed = isSlotPassed(slotForm.scheduled_date, time, liveNow || new Date());
                          const isSelected = slotForm.scheduled_time === time && !passed;
                          return (
                            <button
                              key={time}
                              type="button"
                              disabled={passed}
                              onClick={() => {
                                setSlotForm((prev) => ({ ...prev, scheduled_time: time }));
                              }}
                              title={passed ? 'Time has passed' : isBooked ? `Clash: ${conflictInfo}` : undefined}
                              className={`py-1.5 px-1 rounded-xl text-center border text-[11px] font-mono tabular-nums transition-all flex flex-col items-center justify-center ${
                                passed
                                  ? 'bg-zinc-950 border-zinc-900 text-zinc-600 opacity-45 cursor-not-allowed'
                                  : isSelected
                                  ? 'bg-white text-black font-extrabold border-white shadow-md cursor-pointer'
                                  : isBooked
                                  ? 'bg-zinc-950 border-red-900/40 text-red-400/80 hover:border-red-700 cursor-pointer'
                                  : 'bg-black border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer'
                              }`}
                            >
                              <span>{time.replace(' IST', '')}</span>
                              <span
                                className={`text-[9px] mt-0.5 ${
                                  passed
                                    ? 'text-zinc-600'
                                    : isSelected
                                    ? 'text-zinc-800 font-bold'
                                    : isBooked
                                    ? 'text-red-400 font-semibold'
                                    : 'text-zinc-500'
                                }`}
                              >
                                {passed ? 'Passed' : isBooked ? 'Clash' : 'Free'}
                              </span>
                            </button>
                          );
                        }
                      )}
                    </div>

                    <div className="pt-1.5 border-t border-zinc-800/80">
                      <VisualTimePickerButton
                        value={slotForm.scheduled_time}
                        selectedDate={slotForm.scheduled_date}
                        now={liveNow}
                        onChange={(newTime) => {
                          setSlotForm((prev) => ({ ...prev, scheduled_time: newTime }));
                        }}
                      />
                    </div>

                    {(() => {
                      const check = checkSlotCollision(
                        slotForm.scheduled_time,
                        slotForm.scheduled_date,
                        allSlots
                      );
                      if (check.isClash) {
                        return (
                          <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <div>
                              <strong>Mentor Slot Busy:</strong> {check.message}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1">
                      Key Topics / Notes (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={slotForm.jd_text}
                      onChange={(e) => setSlotForm({ ...slotForm, jd_text: e.target.value })}
                      placeholder="e.g. Distributed caching, Redis, Spring Cloud, live coding"
                      className="w-full bg-black border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingSlot || isScanningInvite || !screenshotPath || !slotForm.company_name.trim()}
                    className="w-full bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-md disabled:opacity-50 active:scale-[0.98] cursor-pointer"
                  >
                    {isSubmittingSlot ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Confirming...</span>
                      </>
                    ) : (
                      <>
                        <span>Confirm Interview Slot</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </>
        )}

        {/* ======================================================== */}
        {/* SCREEN 2: DEDICATED MY INTERVIEWS INTERFACE              */}
        {/* ======================================================== */}
        {activeView === 'my-interviews' && (
          <div className="space-y-4">
            {/* Sticky Top Bar */}
            <header className="sticky top-0 z-30 bg-black/90 backdrop-blur-md py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveView('home')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h1 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight">
                  My Interviews
                </h1>
              </div>
              <span className="tabular-nums text-xs font-extrabold px-2.5 py-1 rounded-full bg-white text-black">
                {mySlots.length}
              </span>
            </header>

            {mySlots.length === 0 ? (
              <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-8 text-center space-y-2">
                <Calendar className="w-7 h-7 text-zinc-600 mx-auto" />
                <p className="font-display text-sm font-bold text-white">
                  No interview requests yet
                </p>
                <p className="text-xs text-zinc-400">
                  Go back to Home and upload your invite screenshot to book a slot.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('home')}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-black text-xs font-extrabold cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Home</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {groupSlotsByDateDesc(mySlots).map(({ dateStr, approved, unapproved, orderedSlots }) => {
                  const pendingCount = unapproved.filter((s) => s.status !== 'declined' && s.status !== 'cancelled').length;
                  const declinedCount = unapproved.length - pendingCount;
                  return (
                    <div key={dateStr} className="bg-[#111113] border border-zinc-800 rounded-2xl overflow-hidden">
                      {/* Day Header */}
                      <div className="px-4 py-3 bg-zinc-950/80 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                          <h3 className="font-display text-xs sm:text-sm font-bold text-white tracking-tight tabular-nums">
                            {formatDayHeading(dateStr)}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {approved.length > 0 && (
                            <span className="tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                              {approved.length} Approved
                            </span>
                          )}
                          {pendingCount > 0 && (
                            <span className="tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                              {pendingCount} Pending
                            </span>
                          )}
                          {declinedCount > 0 && (
                            <span className="tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30">
                              {declinedCount} Declined
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Interview Cards */}
                      <div className="divide-y divide-zinc-800/70">
                        {orderedSlots.map((slot) => {
                          const isApproved = slot.status === 'approved';
                          const isDeclined = slot.status === 'declined' || slot.status === 'cancelled';
                          const isConfirmingDelete = confirmDeleteSlotId === slot.id;
                          const accentBorder = isApproved
                            ? 'border-l-2 border-l-emerald-400'
                            : isDeclined
                            ? 'border-l-2 border-l-rose-400'
                            : 'border-l-2 border-l-amber-400';

                          return (
                            <div key={slot.id} className={`p-3.5 sm:p-4 space-y-2.5 ${accentBorder}`}>
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap min-w-0">
                                  <span className="tabular-nums text-xs font-mono font-bold text-white bg-black border border-zinc-800 px-2 py-0.5 rounded-lg shrink-0">
                                    {slot.scheduled_time}
                                  </span>
                                  <strong className="font-display text-sm font-extrabold text-white tracking-tight truncate">
                                    {slot.company_name}
                                  </strong>
                                  <span className="text-[11px] font-medium text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-md">
                                    {slot.round_type}
                                  </span>
                                </div>

                                <span
                                  className={`self-start sm:self-auto text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
                                    isApproved
                                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                      : isDeclined
                                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                      : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {isApproved ? 'Approved' : isDeclined ? 'Declined' : 'Pending for Approval'}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {slot.screenshot_verified ? (
                                    <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full font-bold border border-emerald-500/30 inline-flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      <span>Verified</span>
                                    </span>
                                  ) : slot.screenshot_path ? (
                                    <span className="text-[10px] text-amber-400/90 bg-amber-500/10 px-2 py-0.5 rounded-full font-bold border border-amber-500/30 inline-flex items-center gap-1">
                                      <span>Unverified (Pending Admin Check)</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-amber-400/90 bg-amber-500/10 px-2 py-0.5 rounded-full font-bold border border-amber-500/30 inline-flex items-center gap-1">
                                      <span>⚠️ Unverified (No Screenshot Attached)</span>
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {!isApproved && (
                                    isConfirmingDelete ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={deletingSlotId === slot.id}
                                          onClick={() => handleDeletePendingSlot(slot.id)}
                                          className="text-[10px] font-extrabold bg-red-500 hover:bg-red-400 text-white px-2 py-1 rounded-lg cursor-pointer disabled:opacity-50"
                                        >
                                          {deletingSlotId === slot.id ? 'Deleting...' : 'Confirm Delete?'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteSlotId(null)}
                                          className="text-[10px] font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 px-2 py-1 rounded-lg cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteSlotId(slot.id)}
                                        className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Delete</span>
                                      </button>
                                    )
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditMySlot(slot)}
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-3 h-3 text-zinc-400" />
                                    <span>Reschedule</span>
                                  </button>
                                </div>
                              </div>

                              {isApproved && slot.meeting_link && (
                                <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/20">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span>
                                    Meeting link ready:{' '}
                                    <a
                                      href={slot.meeting_link}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="underline font-bold text-white hover:text-emerald-300"
                                    >
                                      Join Video Call
                                    </a>
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* SCREEN 3: DEDICATED ALL BOOKINGS (STRICT APPROVED-ONLY)  */}
        {/* ======================================================== */}
        {activeView === 'all-bookings' && (
          <div className="space-y-4">
            {/* Sticky Top Bar */}
            <header className="sticky top-0 z-30 bg-black/90 backdrop-blur-md py-3 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveView('home')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h1 className="font-display text-base sm:text-lg font-extrabold text-white tracking-tight">
                  All Bookings
                </h1>
              </div>
              <span className="tabular-nums text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {approvedBookings.length} Approved
              </span>
            </header>

            {approvedBookings.length === 0 ? (
              <div className="bg-[#111113] border border-zinc-800 rounded-2xl p-8 text-center space-y-2">
                <Calendar className="w-7 h-7 text-zinc-600 mx-auto" />
                <p className="font-display text-sm font-bold text-white">
                  No approved cohort bookings yet
                </p>
                <p className="text-xs text-zinc-400">
                  Approved interviews appear here once confirmed by Admin.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {groupSlotsByDateDesc(approvedBookings).map(({ dateStr, orderedSlots }) => (
                  <div key={dateStr} className="bg-[#111113] border border-zinc-800 rounded-2xl overflow-hidden">
                    {/* Day Header */}
                    <div className="px-4 py-3 bg-zinc-950/80 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                        <h3 className="font-display text-xs sm:text-sm font-bold text-white tracking-tight tabular-nums">
                          {formatDayHeading(dateStr)}
                        </h3>
                      </div>
                      <span className="tabular-nums text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                        {orderedSlots.length} {orderedSlots.length === 1 ? 'Slot' : 'Slots'}
                      </span>
                    </div>

                    {/* Approved Slots with Self-Highlight */}
                    <div className="divide-y divide-zinc-800/70">
                      {orderedSlots.map((slot) => {
                        const rawName = slot.candidate_name || slot.client?.full_name || 'Candidate';
                        const isMine =
                          slot.client_id === currentClient.id ||
                          (Boolean(currentClient.full_name) &&
                            rawName.trim().toLowerCase() === currentClient.full_name.trim().toLowerCase());
                        const nameParts = rawName.trim().split(/\s+/);
                        const maskedName =
                          nameParts.length > 1
                            ? `${nameParts[0]} ${nameParts[1][0]}.`
                            : nameParts[0];

                        return (
                          <div
                            key={slot.id}
                            className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors ${
                              isMine
                                ? 'border-l-4 border-l-emerald-400 bg-emerald-500/[0.08]'
                                : 'border-l-2 border-l-zinc-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="tabular-nums text-xs font-mono font-bold text-white bg-black border border-zinc-800 px-2 py-0.5 rounded-lg shrink-0">
                                {slot.scheduled_time}
                              </span>
                              <strong className="font-display text-sm font-extrabold text-white tracking-tight truncate">
                                {slot.company_name}
                              </strong>
                              <span className="text-[11px] font-medium text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-md">
                                {slot.round_type}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 flex-wrap">
                              <span
                                className={`text-xs ${
                                  isMine
                                    ? 'font-bold text-emerald-300'
                                    : 'font-medium text-zinc-400'
                                }`}
                              >
                                {isMine ? currentClient.full_name : maskedName}
                              </span>
                              {isMine && (
                                <span className="text-[10px] bg-emerald-400 text-black font-extrabold px-2 py-0.5 rounded-full">
                                  Your Slot
                                </span>
                              )}
                              <span className="text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                                Approved
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* MODAL: REQUEST AN INTERVIEW SLOT (DARK BLACK)            */}
      {/* ======================================================== */}
      {isRequestModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#121214] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto border border-zinc-800 text-white">
            {/* Mobile Drag Indicator */}
            <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto -mt-1 mb-2 sm:hidden"></div>

            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="text-base font-extrabold text-white">Request Interview Slot</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Verify invite screenshot & schedule mentor prep.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsRequestModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Screenshot Dropzone */}
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">
                Interview Invite Screenshot
              </label>
              <p className="text-[11px] text-zinc-400 mb-2">
                Upload your interview email or calendar screenshot to verify the round with mentors.
              </p>

              {!inviteFile ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = e.dataTransfer.files?.[0];
                    if (dropped) handleDropInvite(dropped);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-zinc-700 hover:border-zinc-500 rounded-2xl p-5 text-center cursor-pointer bg-black/60 hover:bg-black transition-colors"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const selected = e.target.files?.[0];
                      e.target.value = '';
                      if (selected) handleDropInvite(selected);
                    }}
                  />
                  <Upload className="w-5 h-5 mx-auto mb-1.5 text-zinc-400" />
                  <strong className="block text-xs font-extrabold text-white">
                    Drop invite screenshot here
                  </strong>
                  <span className="block text-[11px] text-zinc-400 mt-0.5">
                    or tap to choose · Gmail, Outlook, Teams, Zoom, HackerRank
                  </span>
                </div>
              ) : (
                <div className="border border-zinc-800 rounded-2xl p-3 bg-black/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 overflow-hidden">
                      {invitePreviewUrl && (
                        <img
                          src={invitePreviewUrl}
                          alt="Screenshot"
                          className="w-10 h-10 object-cover rounded-xl border border-zinc-700 shrink-0"
                        />
                      )}
                      <div className="overflow-hidden">
                        <p className="text-xs font-extrabold text-white truncate">
                          {inviteFile.name}
                        </p>
                        <span className="text-[10px] text-zinc-400 font-mono">
                          Uploaded
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveScreenshot}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {uploadError && (
                    <div className="flex items-center gap-2 text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-xl">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {isScanningInvite ? (
                    <div className="flex items-center gap-2 text-xs text-zinc-300 pt-2 border-t border-zinc-800">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-white" />
                      <span>{scanStatusText || 'Scanning...'}</span>
                    </div>
                  ) : screenshotVerified ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1.5 rounded-xl">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Auto-Scanned — details pre-filled below</span>
                      </div>
                      {isDateOrTimeEdited && (
                        <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                          Date/time edited — will submit as Unverified for Admin check
                        </div>
                      )}
                      {scannedDate && todayStr && scannedDate < todayStr && (
                        <div className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-xl">
                          Note: This invite date ({scannedDate}) has passed — please pick an upcoming slot below.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 text-xs font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-xl">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        Couldn&apos;t auto-read details — screenshot attached for Admin review, please fill manually.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Step 2: Form Fields (Unlocked after screenshot upload + scan) */}
            {screenshotStepUnlocked && !isScanningInvite && (
            <form onSubmit={handleSubmitSlotRequest} className="space-y-3.5 pt-2 border-t border-zinc-800/80">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Company Name *
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 absolute left-3 top-2.5 text-zinc-500" />
                  <input
                    type="text"
                    required
                    value={slotForm.company_name}
                    onChange={(e) => setSlotForm({ ...slotForm, company_name: e.target.value })}
                    placeholder="e.g. Swiggy, Wells Fargo, PhonePe"
                    className="w-full bg-black border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Interview Round *
                </label>
                <select
                  value={isCustomRound ? 'Custom' : slotForm.round_type}
                  onChange={(e) => {
                    if (e.target.value === 'Custom') {
                      setIsCustomRound(true);
                    } else {
                      setIsCustomRound(false);
                      setSlotForm({ ...slotForm, round_type: e.target.value });
                    }
                  }}
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                >
                  <option value="Technical Coding L1">Technical Coding L1</option>
                  <option value="System Design L2">System Design L2</option>
                  <option value="Screening Round">Screening Round</option>
                  <option value="Hiring Manager L3">Hiring Manager L3</option>
                  <option value="HR Discussion">HR Discussion</option>
                  <option value="Custom">Custom (Enter manually)...</option>
                </select>
              </div>

              {isCustomRound && (
                <div>
                  <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                    Custom Round Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customRoundText}
                    onChange={(e) => setCustomRoundText(e.target.value)}
                    placeholder="e.g. Take-home review, Director Round, Live architecture"
                    className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              {/* Inline Date Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300">
                    Interview Date (IST) *
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 font-bold">
                    {slotForm.scheduled_date}
                  </span>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {upcomingDates.map(({ dateStr, label, dayName }) => {
                    const isSelected = dateStr === slotForm.scheduled_date;
                    const bookedCount = allSlots.filter(
                      (s) => s.scheduled_date === dateStr && s.status === 'approved'
                    ).length;

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => {
                          setSlotForm((prev) => ({ ...prev, scheduled_date: dateStr }));
                          const avail = getTimeSlotsAvailability(dateStr, allSlots);
                          const firstFree = avail.find(
                            (a) => !a.isBooked && !isSlotPassed(dateStr, a.time, liveNow || new Date())
                          );
                          if (firstFree) {
                            setSlotForm((prev) => ({ ...prev, scheduled_time: firstFree.time }));
                          }
                        }}
                        className={`flex flex-col items-center py-2 px-3 rounded-2xl border text-center shrink-0 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-white text-black border-white shadow-md'
                            : 'bg-black border-zinc-800 text-zinc-400 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="text-[10px] font-mono uppercase">{dayName}</span>
                        <strong className="text-xs font-extrabold mt-0.5">{label}</strong>
                        <span
                          className={`text-[9px] mt-1 px-1 rounded font-mono ${
                            isSelected
                              ? 'bg-zinc-800 text-white'
                              : bookedCount > 0
                              ? 'bg-zinc-900 text-zinc-500'
                              : 'bg-zinc-900 text-emerald-400'
                          }`}
                        >
                          {bookedCount > 0 ? `${bookedCount} booked` : 'Open'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Visual Popup Calendar Picker */}
                <div className="pt-1.5 border-t border-zinc-800/80">
                  <VisualDatePickerButton
                    value={slotForm.scheduled_date}
                    todayStr={todayStr}
                    onChange={(newDate) => {
                      setSlotForm((prev) => ({ ...prev, scheduled_date: newDate }));
                    }}
                  />
                </div>
              </div>

              {/* Inline Time Slot Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300">
                    Interview Time (IST) *
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 font-bold">
                    {slotForm.scheduled_time}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-black/60 border border-zinc-800 rounded-xl">
                  {getTimeSlotsAvailability(slotForm.scheduled_date, allSlots).map(
                    ({ time, isBooked, conflictInfo }) => {
                      const passed = isSlotPassed(slotForm.scheduled_date, time, liveNow || new Date());
                      const isSelected = slotForm.scheduled_time === time && !passed;
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={passed}
                          onClick={() => {
                            setSlotForm((prev) => ({ ...prev, scheduled_time: time }));
                          }}
                          title={passed ? 'Time has passed' : isBooked ? `Clash: ${conflictInfo}` : undefined}
                          className={`py-1.5 px-1 rounded-xl text-center border text-[11px] font-mono transition-all flex flex-col items-center justify-center ${
                            passed
                              ? 'bg-zinc-950 border-zinc-900 text-zinc-600 opacity-45 cursor-not-allowed'
                              : isSelected
                              ? 'bg-white text-black font-extrabold border-white shadow-md cursor-pointer'
                              : isBooked
                              ? 'bg-zinc-950 border-red-900/40 text-red-400/80 hover:border-red-700 cursor-pointer'
                              : 'bg-black border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer'
                          }`}
                        >
                          <span>{time.replace(' IST', '')}</span>
                          <span
                            className={`text-[9px] mt-0.5 ${
                              passed
                                ? 'text-zinc-600'
                                : isSelected
                                ? 'text-zinc-800 font-bold'
                                : isBooked
                                ? 'text-red-400 font-semibold'
                                : 'text-zinc-500'
                            }`}
                          >
                            {passed ? 'Passed' : isBooked ? 'Clash' : 'Free'}
                          </span>
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Visual Popup Time Picker */}
                <div className="pt-1.5 border-t border-zinc-800/80">
                  <VisualTimePickerButton
                    value={slotForm.scheduled_time}
                    selectedDate={slotForm.scheduled_date}
                    now={liveNow}
                    onChange={(newTime) => {
                      setSlotForm((prev) => ({ ...prev, scheduled_time: newTime }));
                    }}
                  />
                </div>

                {/* Conflict warning if the chosen time has a clash */}
                {(() => {
                  const check = checkSlotCollision(
                    slotForm.scheduled_time,
                    slotForm.scheduled_date,
                    allSlots
                  );
                  if (check.isClash) {
                    return (
                      <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <strong>Mentor Slot Busy:</strong> {check.message}
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Key Topics / Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={slotForm.jd_text}
                  onChange={(e) => setSlotForm({ ...slotForm, jd_text: e.target.value })}
                  placeholder="e.g. Distributed caching, Redis, Spring Cloud, live coding"
                  className="w-full bg-black border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingSlot || isScanningInvite || !screenshotPath || !slotForm.company_name.trim()}
                className="w-full bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-3 px-4 rounded-xl transition-all flex items-center justify-center gap-2 shadow-md disabled:opacity-50 active:scale-[0.98]"
              >
                {isSubmittingSlot ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Confirming...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm Interview Slot</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </form>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: RESCHEDULE / EDIT MY INTERVIEW SLOT               */}
      {/* ======================================================== */}
      {editingMySlot && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-md w-full p-6 border border-zinc-800 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4 text-emerald-400" />
                  <span>Reschedule Interview Slot</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Changes will be submitted for admin re-approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMySlot(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editMySlotError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-400 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editMySlotError}</span>
              </div>
            )}

            <form onSubmit={handleSaveMySlotEdit} className="space-y-3.5">
              {/* Company Name */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Company Name *
                </label>
                <div className="relative">
                  <Building className="w-4 h-4 absolute left-3 top-2.5 text-zinc-500" />
                  <input
                    type="text"
                    required
                    value={editMySlotForm.company_name}
                    onChange={(e) =>
                      setEditMySlotForm({ ...editMySlotForm, company_name: e.target.value })
                    }
                    placeholder="e.g. Swiggy, Wells Fargo, PhonePe"
                    className="w-full bg-black border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Round Type */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Interview Round *
                </label>
                <select
                  value={isEditMySlotCustomRound ? 'Custom' : editMySlotForm.round_type}
                  onChange={(e) => {
                    if (e.target.value === 'Custom') {
                      setIsEditMySlotCustomRound(true);
                    } else {
                      setIsEditMySlotCustomRound(false);
                      setEditMySlotForm({ ...editMySlotForm, round_type: e.target.value });
                    }
                  }}
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                >
                  <option value="Technical Coding L1">Technical Coding L1</option>
                  <option value="System Design L2">System Design L2</option>
                  <option value="Screening Round">Screening Round</option>
                  <option value="Hiring Manager L3">Hiring Manager L3</option>
                  <option value="HR Discussion">HR Discussion</option>
                  <option value="Custom">Custom (Enter manually)...</option>
                </select>
              </div>

              {isEditMySlotCustomRound && (
                <div>
                  <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                    Custom Round Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editMySlotCustomRoundText}
                    onChange={(e) => setEditMySlotCustomRoundText(e.target.value)}
                    placeholder="e.g. Director Round, Live architecture"
                    className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              {/* Inline Date Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300">
                    Interview Date (IST) *
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 font-bold">
                    {editMySlotForm.scheduled_date}
                  </span>
                </div>

                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {upcomingDates.map(({ dateStr, label, dayName }) => {
                    const isSelected = dateStr === editMySlotForm.scheduled_date;
                    const bookedCount = allSlots.filter(
                      (s) =>
                        s.scheduled_date === dateStr &&
                        s.id !== editingMySlot.id &&
                        s.status !== 'declined' &&
                        s.status !== 'cancelled'
                    ).length;

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => {
                          setEditMySlotForm((prev) => ({ ...prev, scheduled_date: dateStr }));
                          const avail = getTimeSlotsAvailability(dateStr, allSlots, editingMySlot.id);
                          const firstFree = avail.find((a) => !a.isBooked);
                          if (firstFree) {
                            setEditMySlotForm((prev) => ({ ...prev, scheduled_time: firstFree.time }));
                          }
                        }}
                        className={`flex flex-col items-center py-2 px-3 rounded-2xl border text-center shrink-0 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-white text-black border-white shadow-md'
                            : 'bg-black border-zinc-800 text-zinc-400 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="text-[10px] font-mono uppercase">{dayName}</span>
                        <strong className="text-xs font-extrabold mt-0.5">{label}</strong>
                        <span
                          className={`text-[9px] mt-1 px-1 rounded font-mono ${
                            isSelected
                              ? 'bg-zinc-800 text-white'
                              : bookedCount > 0
                              ? 'bg-zinc-900 text-zinc-500'
                              : 'bg-zinc-900 text-emerald-400'
                          }`}
                        >
                          {bookedCount > 0 ? `${bookedCount} booked` : 'Open'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Visual Popup Calendar Picker */}
                <div className="pt-1.5 border-t border-zinc-800/80">
                  <VisualDatePickerButton
                    value={editMySlotForm.scheduled_date}
                    todayStr={todayStr}
                    onChange={(newDate) => setEditMySlotForm((prev) => ({ ...prev, scheduled_date: newDate }))}
                  />
                </div>
              </div>

              {/* Inline Time Slot Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300">
                    Interview Time (IST) *
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 font-bold">
                    {editMySlotForm.scheduled_time}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-black/60 border border-zinc-800 rounded-xl">
                  {getTimeSlotsAvailability(editMySlotForm.scheduled_date, allSlots, editingMySlot.id).map(
                    ({ time, isBooked, conflictInfo }) => {
                      const passed = isSlotPassed(editMySlotForm.scheduled_date, time, liveNow || new Date());
                      const isSelected = editMySlotForm.scheduled_time === time && !passed;
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={passed}
                          onClick={() =>
                            setEditMySlotForm((prev) => ({ ...prev, scheduled_time: time }))
                          }
                          title={passed ? 'Time has passed' : isBooked ? `Clash: ${conflictInfo}` : undefined}
                          className={`py-1.5 px-1 rounded-xl text-center border text-[11px] font-mono transition-all flex flex-col items-center justify-center ${
                            passed
                              ? 'bg-zinc-950 border-zinc-900 text-zinc-600 opacity-45 cursor-not-allowed'
                              : isSelected
                              ? 'bg-white text-black font-extrabold border-white shadow-md cursor-pointer'
                              : isBooked
                              ? 'bg-zinc-950 border-red-900/40 text-red-400/80 hover:border-red-700 cursor-pointer'
                              : 'bg-black border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white cursor-pointer'
                          }`}
                        >
                          <span>{time.replace(' IST', '')}</span>
                          <span
                            className={`text-[9px] mt-0.5 ${
                              passed
                                ? 'text-zinc-600'
                                : isSelected
                                ? 'text-zinc-800 font-bold'
                                : isBooked
                                ? 'text-red-400 font-semibold'
                                : 'text-zinc-500'
                            }`}
                          >
                            {passed ? 'Passed' : isBooked ? 'Clash' : 'Free'}
                          </span>
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Visual Popup Time Picker */}
                <div className="pt-1.5 border-t border-zinc-800/80">
                  <VisualTimePickerButton
                    value={editMySlotForm.scheduled_time}
                    selectedDate={editMySlotForm.scheduled_date}
                    now={liveNow}
                    onChange={(newTime) => setEditMySlotForm((prev) => ({ ...prev, scheduled_time: newTime }))}
                  />
                </div>

                {/* Conflict warning if the chosen time has a clash */}
                {(() => {
                  const check = checkSlotCollision(
                    editMySlotForm.scheduled_time,
                    editMySlotForm.scheduled_date,
                    allSlots,
                    editingMySlot.id
                  );
                  if (check.isClash) {
                    return (
                      <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 flex items-start gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <strong>Mentor Slot Busy:</strong> {check.message}
                        </div>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Notes / JD */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Key Topics / Notes
                </label>
                <textarea
                  rows={2}
                  value={editMySlotForm.jd_text}
                  onChange={(e) =>
                    setEditMySlotForm({ ...editMySlotForm, jd_text: e.target.value })
                  }
                  placeholder="e.g. Distributed caching, Redis, Spring Cloud, live coding"
                  className="w-full bg-black border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {/* Re-approval notice */}
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-[11px] text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Admin Re-Approval Required:</strong> Rescheduling will reset this slot's status to <em>Requested</em> and ping the operations team on WhatsApp to confirm the new mentor assignment.
                </span>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditingMySlot(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMySlotEdit || !editMySlotForm.company_name.trim()}
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors disabled:opacity-50"
                >
                  {isSavingMySlotEdit ? 'Rescheduling...' : 'Save & Request Approval'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: EDIT CANDIDATE PROFILE                            */}
      {/* ======================================================== */}
      {isEditProfileOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-sm w-full p-6 border border-zinc-800 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-white">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">Edit Profile Details</h3>
                  <p className="text-[11px] text-zinc-400">Update your name & target tech stack</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={editProfileForm.full_name}
                  onChange={(e) =>
                    setEditProfileForm({ ...editProfileForm, full_name: e.target.value })
                  }
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Primary Tech Stack / Role *
                </label>
                <input
                  type="text"
                  required
                  value={editProfileForm.tech_stack}
                  onChange={(e) =>
                    setEditProfileForm({ ...editProfileForm, tech_stack: e.target.value })
                  }
                  placeholder="e.g. Java Full Stack / Spring Boot / React"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Current CTC (LPA)
                </label>
                <input
                  type="text"
                  value={editProfileForm.current_ctc_lpa}
                  onChange={(e) =>
                    setEditProfileForm({ ...editProfileForm, current_ctc_lpa: e.target.value })
                  }
                  placeholder="e.g. 14.5"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(false)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors"
                >
                  {isSavingProfile ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
