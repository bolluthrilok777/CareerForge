'use client';

import React, { useState, useEffect } from 'react';
import {
  Lock,
  MessageCircle,
  X,
  RefreshCw,
  LogOut,
  Trash2,
  Check,
  Clock,
  UserPlus,
  FileText,
  Calendar,
  AlertTriangle,
  UserMinus,
  Edit3,
  StickyNote,
  Users,
  Award,
  ShieldCheck,
  ArrowRight,
  Zap,
  Plus,
  Eye,
  CheckCircle2,
  Search,
  Copy,
  Sparkles,
  Link2
} from 'lucide-react';
import {
  supabase,
  DatabaseLead,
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
import { parseSlotProof, SlotProofMetadata } from '@/lib/inviteProof';
import { getUpcomingDates, getTodayDateStr, DEFAULT_SLOT_TIME, useLiveUpcomingDates, getSlotTimestampMs } from '@/lib/dates';

// Initial Empty States for Production
const INITIAL_MOCK_LEADS: DatabaseLead[] = [];
const INITIAL_MOCK_CLIENTS: DatabaseClient[] = [];
const INITIAL_MOCK_SLOTS: DatabaseInterviewSlot[] = [];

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

export default function MobileAdminCommandCenter() {
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(false);
  const [adminPinInput, setAdminPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Tab: 'slots' | 'clients' | 'leads'
  const [activeTab, setActiveTab] = useState<'slots' | 'clients' | 'leads'>('slots');
  const [interviewStatusTab, setInterviewStatusTab] = useState<'all' | 'pending' | 'approved' | 'declined'>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [interviewSearch, setInterviewSearch] = useState('');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [leadSearch, setLeadSearch] = useState('');

  // Data States
  const [leads, setLeads] = useState<DatabaseLead[]>(INITIAL_MOCK_LEADS);
  const [clients, setClients] = useState<DatabaseClient[]>(INITIAL_MOCK_CLIENTS);
  const [slots, setSlots] = useState<DatabaseInterviewSlot[]>(INITIAL_MOCK_SLOTS);

  // Note Modal State
  const [noteModalTarget, setNoteModalTarget] = useState<{
    type: 'lead' | 'client';
    id: string;
    name: string;
    currentNote: string;
  } | null>(null);
  const [noteInputText, setNoteInputText] = useState('');

  // Resume Upload / Edit Modal
  const [editingResumeClient, setEditingResumeClient] = useState<DatabaseClient | null>(null);
  const [resumeUrlInput, setResumeUrlInput] = useState('');
  const [isProcessingFile, setIsProcessingFile] = useState(false);

  // Emergency Slot Booking Modal State (Supports Registered Candidates & Single Round Instant)
  const [isEmergencyModalOpen, setIsEmergencyModalOpen] = useState(false);
  const [emergencyBookingType, setEmergencyBookingType] = useState<'registered' | 'single_round'>('registered');
  const [selectedRegisteredClientId, setSelectedRegisteredClientId] = useState<string>('');
  const [isEmergencyCustomRound, setIsEmergencyCustomRound] = useState(false);
  const [emergencyCustomRoundText, setEmergencyCustomRoundText] = useState('');
  const { upcomingDates, todayStr } = useLiveUpcomingDates();

  const [emergencyForm, setEmergencyForm] = useState({
    candidate_name: '',
    whatsapp_number: '',
    company_name: '',
    round_type: 'Technical Coding L1',
    round_fee: '₹3,000',
    scheduled_date: '',
    scheduled_time: DEFAULT_SLOT_TIME,
  });
  const [isSubmittingEmergency, setIsSubmittingEmergency] = useState(false);
  const [emergencyError, setEmergencyError] = useState<string | null>(null);

  // Edit Candidate Details (Admin Master Power) Modal State
  const [editingClientModal, setEditingClientModal] = useState<DatabaseClient | null>(null);
  const [editClientForm, setEditClientForm] = useState({
    full_name: '',
    whatsapp_number: '',
    tech_stack: '',
    current_ctc_lpa: '',
    client_type: 'full_package',
    fee_status: 'registration_paid_20k',
    naukri_status: 'in_progress',
    notes: '',
  });
  const [isSavingClientEdit, setIsSavingClientEdit] = useState(false);

  // Edit Interview Slot Modal State (Admin Master Control)
  const [editingSlotModal, setEditingSlotModal] = useState<DatabaseInterviewSlot | null>(null);
  const [editSlotForm, setEditSlotForm] = useState({
    company_name: '',
    round_type: 'Technical Coding L1',
    scheduled_date: '',
    scheduled_time: DEFAULT_SLOT_TIME,
    meeting_link: '',
    status: 'requested' as DatabaseInterviewSlot['status'],
    round_fee: '',
    jd_text: '',
  });

  useEffect(() => {
    if (todayStr) {
      setEmergencyForm((prev) => (prev.scheduled_date ? prev : { ...prev, scheduled_date: todayStr }));
      setEditSlotForm((prev) => (prev.scheduled_date ? prev : { ...prev, scheduled_date: todayStr }));
    }
  }, [todayStr]);
  const [isEditSlotCustomRound, setIsEditSlotCustomRound] = useState(false);
  const [editSlotCustomRoundText, setEditSlotCustomRoundText] = useState('');
  const [isSavingSlotEdit, setIsSavingSlotEdit] = useState(false);
  const [editSlotError, setEditSlotError] = useState<string | null>(null);

  // Leads Filter State
  const [leadFilter, setLeadFilter] = useState<'all' | 'active' | 'converted'>('all');

  // Slots Filter State (Differentiate Emergency vs Retainer Candidates)
  const [slotFilter, setSlotFilter] = useState<'all' | 'candidates' | 'emergency'>('all');

  // Proof Screenshot Modal State (24h Retention Inspection)
  const [viewingProofSlot, setViewingProofSlot] = useState<{
    slot: DatabaseInterviewSlot;
    proof: SlotProofMetadata;
  } | null>(null);
  const [lightboxSlot, setLightboxSlot] = useState<DatabaseInterviewSlot | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [isLoadingLightbox, setIsLoadingLightbox] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [confirmDeleteLeadId, setConfirmDeleteLeadId] = useState<string | null>(null);
  const [confirmDemoteClientId, setConfirmDemoteClientId] = useState<string | null>(null);
  const [isAddCandidateOpen, setIsAddCandidateOpen] = useState(false);
  const [newCandidateForm, setNewCandidateForm] = useState({
    full_name: '',
    whatsapp_number: '',
    tech_stack: '',
    client_type: 'full_package',
  });
  const [isAddingCandidate, setIsAddingCandidate] = useState(false);

  const getInitials = (name?: string | null) => {
    const parts = (name || 'T').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  };

  const handleCopyPortalLink = async (phone?: string) => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const url = `${origin}/candidate`;
      await navigator.clipboard.writeText(url);
      showToast(phone ? `Portal link copied (${phone})` : 'Portal link copied');
    } catch {
      showToast('Could not copy portal link.');
    }
  };

  const handleCopyInstantLink = async () => {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}/instant`);
      showToast('Instant booking link copied');
    } catch {
      showToast('Could not copy instant link.');
    }
  };

  const handleAddCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = newCandidateForm.whatsapp_number.replace(/\D/g, '');
    if (!newCandidateForm.full_name.trim() || cleanPhone.length < 10) {
      showToast('Enter candidate name and a valid 10-digit WhatsApp number.');
      return;
    }
    setIsAddingCandidate(true);
    try {
      const payload = {
        full_name: newCandidateForm.full_name.trim(),
        whatsapp_number: cleanPhone,
        tech_stack: newCandidateForm.tech_stack.trim() || 'Software Engineering',
        client_type: newCandidateForm.client_type,
        fee_status: 'registration_paid_20k',
        naukri_status: 'in_progress',
      };
      const { data, error } = await supabase
        .from('clients')
        .insert([payload])
        .select();
      if (error || !data || !data[0]) {
        throw new Error(error?.message || 'Failed to add candidate.');
      }
      setClients((prev) => [data[0], ...prev]);
      broadcastSync('CLIENT_UPDATED');
      showToast(`${data[0].full_name} added to Candidates.`);
      setIsAddCandidateOpen(false);
      setNewCandidateForm({
        full_name: '',
        whatsapp_number: '',
        tech_stack: '',
        client_type: 'full_package',
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add candidate.');
    } finally {
      setIsAddingCandidate(false);
    }
  };

  const handleOpenScreenshotLightbox = (slot: DatabaseInterviewSlot) => {
    if (!slot.screenshot_path) return;
    setLightboxSlot(slot);
    setIsLoadingLightbox(true);
    setLightboxUrl(`/api/screenshot-url?path=${encodeURIComponent(slot.screenshot_path)}`);
  };

  const handleToggleVerified = async (slotId: string, nextVerified: boolean) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, screenshot_verified: nextVerified } : s))
    );
    setLightboxSlot((prev) =>
      prev && prev.id === slotId ? { ...prev, screenshot_verified: nextVerified } : prev
    );
    try {
      const res = await fetch('/api/admin/toggle-verified', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotId, verified: nextVerified }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update verification status');
      }
      broadcastSync('SLOT_UPDATED', { slotId, screenshot_verified: nextVerified });
      showToast(nextVerified ? 'Marked Verified' : 'Marked Unverified');
    } catch (err) {
      setSlots((prev) =>
        prev.map((s) => (s.id === slotId ? { ...s, screenshot_verified: !nextVerified } : s))
      );
      setLightboxSlot((prev) =>
        prev && prev.id === slotId ? { ...prev, screenshot_verified: !nextVerified } : prev
      );
      showToast(err instanceof Error ? err.message : 'Could not toggle verification.');
    }
  };

  // Restore auth
  useEffect(() => {
    try {
      if (sessionStorage.getItem('cf_admin_auth') === 'true') {
        setIsAdminAuthenticated(true);
      }
    } catch {
      // ignore
    }
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Fetch fresh data from Supabase
  const fetchAllData = async () => {
    try {
      const [leadsRes, clientsRes, slotsRes] = await Promise.all([
        supabase.from('candidate_leads').select('*').order('created_at', { ascending: false }),
        supabase.from('clients').select('*').order('created_at', { ascending: false }),
        supabase.from('interview_slots').select('*, client:clients(*)').order('scheduled_date', { ascending: true }),
      ]);

      if (leadsRes.error) {
        console.error('Error fetching leads:', leadsRes.error.message);
      } else if (leadsRes.data) {
        setLeads(leadsRes.data);
      }

      if (clientsRes.error) {
        console.error('Error fetching clients:', clientsRes.error.message);
      } else if (clientsRes.data) {
        setClients(clientsRes.data);
      }

      if (slotsRes.error) {
        console.error('Error fetching slots:', slotsRes.error.message);
      } else if (slotsRes.data) {
        setSlots(slotsRes.data);
      }
    } catch (err) {
      console.error('Network error fetching admin data:', err);
    }
  };

  useEffect(() => {
    fetchAllData();

    // 1. Supabase Postgres Realtime Subscription for cross-device & instant sync
    const realtimeChannel = supabase
      .channel('admin_realtime_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'interview_slots' },
        () => {
          fetchAllData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients' },
        () => {
          fetchAllData();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'candidate_leads' },
        () => {
          fetchAllData();
        }
      )
      .subscribe();

    // 2. Listen to cross-tab BroadcastChannel sync
    const unsubscribe = subscribeToSync((msg) => {
      fetchAllData();
      if (msg.type === 'SLOT_CREATED') {
        showToast('New Interview Slot booked by candidate!');
      } else if (msg.type === 'RESUME_UPDATED') {
        showToast('Resume sync acknowledged.');
      }
    });

    return () => {
      supabase.removeChannel(realtimeChannel);
      unsubscribe();
    };
  }, []);

  // Admin Login
  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPinInput.trim() === '8899') {
      setIsAdminAuthenticated(true);
      sessionStorage.setItem('cf_admin_auth', 'true');
      setPinError('');
    } else {
      setPinError('Invalid PIN code. Authorized team members only.');
    }
  };

  const handleAdminLogout = () => {
    setIsAdminAuthenticated(false);
    sessionStorage.removeItem('cf_admin_auth');
    setAdminPinInput('');
  };

  // Convert Lead -> Client
  const handleConvertLead = async (lead: DatabaseLead) => {
    try {
      const cleanPhone = lead.whatsapp_number.trim().replace(/\D/g, '');
      const existingClient = clients.find(
        (c) => c.whatsapp_number.replace(/\D/g, '') === cleanPhone
      );

      let createdClient: DatabaseClient;

      if (existingClient) {
        createdClient = existingClient;
      } else {
        const clientPayload = {
          full_name: lead.full_name,
          whatsapp_number: cleanPhone,
          tech_stack: lead.tech_stack,
          target_ctc_lpa: String(lead.current_ctc_lpa || '12.0').replace(/\s*LPA/i, ''),
          fee_status: 'registration_paid_20k' as const,
          naukri_status: 'in_progress',
          linkedin_status: 'in_progress',
          client_type: 'full_package',
          lead_id: lead.id || null,
          notes: lead.notes || 'Converted from Lead.',
        };

        const { data: insertedClient, error: clientError } = await supabase
          .from('clients')
          .insert([clientPayload])
          .select();

        if (clientError || !insertedClient || !insertedClient[0]) {
          throw new Error(clientError?.message || 'Failed to create candidate record.');
        }

        createdClient = insertedClient[0];
      }

      if (lead.id) {
        await supabase
          .from('candidate_leads')
          .update({ status: 'Converted' })
          .eq('id', lead.id);
      }

      // Keep lead in list with Converted status so it never disappears
      setLeads((prev) =>
        prev.map((l) => (l.id === lead.id ? { ...l, status: 'Converted' } : l))
      );
      setClients((prev) => [createdClient, ...prev.filter((c) => c.id !== createdClient.id)]);

      broadcastSync('LEAD_CONVERTED', { leadId: lead.id, client: createdClient });

      showToast(`🎉 ${lead.full_name} enrolled as Candidate! Lead marked Converted.`);
    } catch (err: unknown) {
      console.error('Error converting lead:', err);
      showToast(err instanceof Error ? err.message : 'Could not convert lead.');
    }
  };

  const handleUpdateLeadStatus = async (leadId: string, newStatus: string) => {
    const targetLead = leads.find((l) => l.id === leadId);
    if (newStatus === 'Converted' && targetLead) {
      await handleConvertLead(targetLead);
      return;
    }

    try {
      await supabase
        .from('candidate_leads')
        .update({ status: newStatus })
        .eq('id', leadId);

      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
      );
      showToast(`Lead status updated to: ${newStatus}`);
    } catch {
      setLeads((prev) =>
        prev.map((l) => (l.id === leadId ? { ...l, status: newStatus } : l))
      );
      showToast(`Lead status updated.`);
    }
  };

  const handleDeleteLead = async (leadId: string) => {
    if (!confirm('Permanently delete this lead?')) return;

    try {
      await supabase.from('candidate_leads').delete().eq('id', leadId);
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      showToast('Lead deleted.');
    } catch {
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
      showToast('Lead removed.');
    }
  };

  // Revert / Remove Client -> Reappears in Leads
  const handleRemoveClientToLeads = async (client: DatabaseClient) => {
    if (!confirm(`Remove ${client.full_name} from active candidates? They will reappear in Leads.`)) return;

    try {
      await supabase.from('clients').delete().eq('id', client.id);

      const matchingLead = leads.find((l) => l.whatsapp_number === client.whatsapp_number);
      if (matchingLead && matchingLead.id) {
        await supabase
          .from('candidate_leads')
          .update({ status: 'Pending Verification' })
          .eq('id', matchingLead.id);
      } else {
        await supabase.from('candidate_leads').insert([
          {
            full_name: client.full_name,
            whatsapp_number: client.whatsapp_number,
            tech_stack: client.tech_stack,
            current_ctc_lpa: client.current_ctc_lpa || '12.0',
            notice_period: '30 Days',
            willing_to_invest: 'Yes',
            booking_date: getTodayDateStr(),
            booking_time: '12:00 PM IST',
            status: 'Pending Verification',
            notes: client.notes,
          },
        ]);
      }

      setClients((prev) => prev.filter((c) => c.id !== client.id));
      setLeads((prev) => {
        const existing = prev.find((l) => l.whatsapp_number === client.whatsapp_number);
        if (existing) {
          return prev.map((l) => (l.whatsapp_number === client.whatsapp_number ? { ...l, status: 'Pending Verification' } : l));
        }
        const newLead: DatabaseLead = {
          id: client.lead_id || `lead-${Date.now()}`,
          full_name: client.full_name,
          whatsapp_number: client.whatsapp_number,
          tech_stack: client.tech_stack,
          current_ctc_lpa: client.current_ctc_lpa || '12.0',
          notice_period: '30 Days',
          willing_to_invest: 'Yes',
          booking_date: getTodayDateStr(),
          booking_time: '12:00 PM IST',
          status: 'Pending Verification',
          notes: client.notes,
        };
        return [newLead, ...prev];
      });

      broadcastSync('CLIENT_UPDATED');
      showToast(`${client.full_name} moved back to Leads list.`);
      setActiveTab('leads');
    } catch {
      setClients((prev) => prev.filter((c) => c.id !== client.id));
      setLeads((prev) =>
        prev.map((l) => (l.whatsapp_number === client.whatsapp_number ? { ...l, status: 'Pending Verification' } : l))
      );
      showToast(`${client.full_name} moved to Leads.`);
      setActiveTab('leads');
    }
  };

  // Toggle Job Profiles (Naukri & LinkedIn)
  const handleToggleProfilesStatus = async (clientId: string) => {
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;

    const currentStatus = client.naukri_status || client.profiles_status || 'in_progress';
    const nextStatus = currentStatus === 'Optimized' ? 'in_progress' : 'Optimized';

    try {
      const { error } = await supabase
        .from('clients')
        .update({
          naukri_status: nextStatus,
          linkedin_status: nextStatus,
        })
        .eq('id', clientId);

      if (error) throw error;

      setClients((prev) =>
        prev.map((c) =>
          c.id === clientId
            ? { ...c, naukri_status: nextStatus, linkedin_status: nextStatus, profiles_status: nextStatus }
            : c
        )
      );

      broadcastSync('CLIENT_UPDATED', { clientId, profiles_status: nextStatus });
      showToast(`Profiles updated to ${nextStatus === 'Optimized' ? 'Optimized' : 'In Progress'}`);
    } catch {
      setClients((prev) =>
        prev.map((c) =>
          c.id === clientId
            ? { ...c, naukri_status: nextStatus, linkedin_status: nextStatus, profiles_status: nextStatus }
            : c
        )
      );
      broadcastSync('CLIENT_UPDATED');
      showToast(`Profiles updated to ${nextStatus}`);
    }
  };

  // Save Resume Link
  const handleSaveResumeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingResumeClient) return;

    const cleanUrl = resumeUrlInput.trim();

    try {
      await supabase
        .from('clients')
        .update({ resume_url: cleanUrl || null })
        .eq('id', editingResumeClient.id);

      setClients((prev) =>
        prev.map((c) => (c.id === editingResumeClient.id ? { ...c, resume_url: cleanUrl || null } : c))
      );

      broadcastSync('RESUME_UPDATED', {
        clientId: editingResumeClient.id,
        resume_url: cleanUrl || null,
      });

      setEditingResumeClient(null);
      showToast('ATS Verified Resume saved and synced to Candidate Portal!');
    } catch {
      setClients((prev) =>
        prev.map((c) => (c.id === editingResumeClient.id ? { ...c, resume_url: cleanUrl || null } : c))
      );
      broadcastSync('RESUME_UPDATED', {
        clientId: editingResumeClient.id,
        resume_url: cleanUrl || null,
      });
      setEditingResumeClient(null);
      showToast('Resume link saved locally.');
    }
  };

  const handleUploadResumeFile = (file: File) => {
    if (!file) return;
    setIsProcessingFile(true);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setIsProcessingFile(false);
      const dataUrl = ev.target?.result as string;
      if (dataUrl) {
        setResumeUrlInput(dataUrl);
        showToast('PDF loaded! Click Save to apply.');
      }
    };
    reader.onerror = () => {
      setIsProcessingFile(false);
      showToast('Could not read PDF file.');
    };
    reader.readAsDataURL(file);
  };

  // Cycle Fee Milestone
  const handleCycleFeeStatus = async (clientId: string) => {
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;

    const cycle: DatabaseClient['fee_status'][] = [
      'registration_paid_20k',
      'offer_locked',
      'final_12_percent_paid',
    ];
    const idx = cycle.indexOf(client.fee_status);
    const next = cycle[(idx + 1) % cycle.length];

    try {
      await supabase
        .from('clients')
        .update({ fee_status: next })
        .eq('id', clientId);

      setClients((prev) =>
        prev.map((c) => (c.id === clientId ? { ...c, fee_status: next } : c))
      );
      broadcastSync('CLIENT_UPDATED', { clientId, fee_status: next });
      showToast('Milestone status updated');
    } catch {
      setClients((prev) =>
        prev.map((c) => (c.id === clientId ? { ...c, fee_status: next } : c))
      );
      showToast('Milestone status updated');
    }
  };

  // Notes Modal
  const handleOpenNoteModal = (type: 'lead' | 'client', id: string, name: string, currentNote: string = '') => {
    setNoteModalTarget({ type, id, name, currentNote });
    setNoteInputText(currentNote || '');
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModalTarget) return;

    const { type, id } = noteModalTarget;
    const cleanNote = noteInputText.trim();

    try {
      if (type === 'lead') {
        await supabase
          .from('candidate_leads')
          .update({ notes: cleanNote || null })
          .eq('id', id);

        setLeads((prev) =>
          prev.map((l) => (l.id === id ? { ...l, notes: cleanNote || null } : l))
        );
      } else {
        await supabase
          .from('clients')
          .update({ notes: cleanNote || null })
          .eq('id', id);

        setClients((prev) =>
          prev.map((c) => (c.id === id ? { ...c, notes: cleanNote || null } : c))
        );
      }

      showToast('Note saved successfully!');
      setNoteModalTarget(null);
    } catch {
      if (type === 'lead') {
        setLeads((prev) =>
          prev.map((l) => (l.id === id ? { ...l, notes: cleanNote || null } : l))
        );
      } else {
        setClients((prev) =>
          prev.map((c) => (c.id === id ? { ...c, notes: cleanNote || null } : c))
        );
      }
      showToast('Note updated locally.');
      setNoteModalTarget(null);
    }
  };

  // Slots Management: 3-State Cycle (requested -> approved -> declined/cancelled -> requested)
  const handleToggleSlotStatus = async (slotId: string) => {
    const slot = slots.find((s) => s.id === slotId);
    if (!slot) return;

    let nextStatus: DatabaseInterviewSlot['status'] = 'approved';
    const isCurrentlyDeclined = slot.status === 'declined' || slot.status === 'cancelled';
    if (slot.status === 'approved') {
      nextStatus = 'cancelled'; // Saved as 'cancelled' in Postgres to satisfy interview_slots_status_check
    } else if (isCurrentlyDeclined) {
      nextStatus = 'requested';
    } else {
      nextStatus = 'approved';
    }

    try {
      const { data, error } = await supabase
        .from('interview_slots')
        .update({ status: nextStatus })
        .eq('id', slotId)
        .select('*, client:clients(*)');

      if (error) {
        console.error('Error updating slot status:', error);
        showToast(`Failed to update status: ${error.message}`);
        return;
      }

      const updated = data && data[0] ? data[0] : null;

      setSlots((prev) =>
        prev.map((s) =>
          s.id === slotId
            ? updated
              ? { ...s, ...updated }
              : { ...s, status: nextStatus }
            : s
        )
      );
      broadcastSync('SLOT_UPDATED', { slotId, status: nextStatus });
      showToast(
        nextStatus === 'approved'
          ? 'Slot approved (Live in cohort)'
          : nextStatus === 'cancelled'
          ? 'Slot declined'
          : 'Slot reset to pending approval'
      );
    } catch (err: unknown) {
      console.error('Network error setting slot status:', err);
      setSlots((prev) =>
        prev.map((s) => (s.id === slotId ? { ...s, status: nextStatus } : s))
      );
      broadcastSync('SLOT_UPDATED', { slotId, status: nextStatus });
      showToast(nextStatus === 'cancelled' ? 'Slot declined' : `Slot status: ${nextStatus}`);
    }
  };

  const handleSetSlotStatus = async (slotId: string, newStatus: DatabaseInterviewSlot['status']) => {
    const dbStatus = newStatus === 'declined' ? 'cancelled' : newStatus;
    try {
      const res = await fetch('/api/admin/slot-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slotId, status: dbStatus }),
      });
      const json = await res.json();

      if (!res.ok || !json.success) {
        console.error('Error updating slot status:', json.error);
        showToast(`Failed to update status: ${json.error || 'Unknown error'}`);
        return;
      }

      const updated = json.slot || null;

      setSlots((prev) =>
        prev.map((s) => (s.id === slotId ? (updated ? { ...s, ...updated } : { ...s, status: dbStatus }) : s))
      );
      setLightboxSlot((prev) =>
        prev && prev.id === slotId
          ? updated
            ? { ...prev, ...updated }
            : { ...prev, status: dbStatus }
          : prev
      );
      broadcastSync('SLOT_UPDATED', { slotId, status: dbStatus });
      showToast(
        dbStatus === 'cancelled'
          ? 'Slot declined'
          : dbStatus === 'requested'
          ? 'Slot moved to Pending (unapproved)'
          : `Slot status updated to ${dbStatus}`
      );
    } catch (err: unknown) {
      console.error('Network error setting slot status:', err);
      showToast('Error updating slot status in database.');
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    try {
      await supabase.from('interview_slots').delete().eq('id', slotId);
      setSlots((prev) => prev.filter((s) => s.id !== slotId));
      broadcastSync('SLOT_UPDATED');
      showToast('Interview slot removed.');
    } catch {
      setSlots((prev) => prev.filter((s) => s.id !== slotId));
      showToast('Slot removed.');
    }
  };

  // Open Edit Slot Modal (Admin Power)
  const handleOpenEditSlotModal = (slot: DatabaseInterviewSlot) => {
    const standardRounds = [
      'Technical Coding L1',
      'System Design L2',
      'Screening Round',
      'Hiring Manager L3',
      'HR Discussion',
    ];
    const isCustom = !standardRounds.includes(slot.round_type);
    setIsEditSlotCustomRound(isCustom);
    setEditSlotCustomRoundText(isCustom ? slot.round_type : '');
    setEditSlotForm({
      company_name: slot.company_name || '',
      round_type: isCustom ? 'Custom' : slot.round_type,
      scheduled_date: slot.scheduled_date || getTodayDateStr(),
      scheduled_time: slot.scheduled_time || DEFAULT_SLOT_TIME,
      meeting_link: slot.meeting_link || '',
      status: slot.status || 'requested',
      round_fee: slot.round_fee ? String(slot.round_fee) : '',
      jd_text: slot.jd_text || '',
    });
    setEditSlotError(null);
    setEditingSlotModal(slot);
  };

  // Save Edit Slot (Admin Power)
  const handleSaveSlotEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlotModal) return;
    setEditSlotError(null);

    const effectiveRoundType = isEditSlotCustomRound
      ? editSlotCustomRoundText.trim()
      : editSlotForm.round_type;

    if (isEditSlotCustomRound && !editSlotCustomRoundText.trim()) {
      setEditSlotError('Please enter the custom round type name.');
      return;
    }

    // Collision check excluding this slot
    const collision = checkSlotCollision(
      editSlotForm.scheduled_time,
      editSlotForm.scheduled_date,
      slots,
      editingSlotModal.id
    );
    if (collision.isClash) {
      setEditSlotError(collision.message || 'Time slot clash detected. Mentors must not be double-booked.');
      return;
    }

    setIsSavingSlotEdit(true);
    try {
      const dbStatus = editSlotForm.status === 'declined' ? 'cancelled' : editSlotForm.status;
      const updatePayload = {
        company_name: editSlotForm.company_name.trim(),
        round_type: effectiveRoundType,
        scheduled_date: editSlotForm.scheduled_date,
        scheduled_time: editSlotForm.scheduled_time,
        meeting_link: editSlotForm.meeting_link.trim() || null,
        status: dbStatus,
        round_fee: editSlotForm.round_fee.trim() || null,
        jd_text: editSlotForm.jd_text.trim() || null,
      };

      const { data, error } = await supabase
        .from('interview_slots')
        .update(updatePayload)
        .eq('id', editingSlotModal.id)
        .select('*, client:clients(*)');

      if (error) throw new Error(error.message);

      const updatedSlot = data && data[0] ? data[0] : { ...editingSlotModal, ...updatePayload };

      setSlots((prev) =>
        prev.map((s) => (s.id === editingSlotModal.id ? updatedSlot : s))
      );
      broadcastSync('SLOT_UPDATED', { slotId: editingSlotModal.id, ...updatePayload });
      showToast('Interview slot updated successfully!');
      setEditingSlotModal(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update interview slot.';
      setEditSlotError(msg);
    } finally {
      setIsSavingSlotEdit(false);
    }
  };

  // Emergency Slot Booking Submission (Handles Registered Candidates & Single Round Instant)
  const handleEmergencySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmergencyError(null);

    const effectiveRoundType = isEmergencyCustomRound
      ? emergencyCustomRoundText.trim()
      : emergencyForm.round_type;

    if (isEmergencyCustomRound && !emergencyCustomRoundText.trim()) {
      setEmergencyError('Please enter the custom round type name.');
      return;
    }

    if (!emergencyForm.company_name.trim()) {
      setEmergencyError('Company name is required.');
      return;
    }

    // Check collision prevention
    const collision = checkSlotCollision(
      emergencyForm.scheduled_time,
      emergencyForm.scheduled_date,
      slots
    );
    if (collision.isClash) {
      setEmergencyError(collision.message || 'Time slot already booked. Please choose an open slot.');
      return;
    }

    setIsSubmittingEmergency(true);

    try {
      if (emergencyBookingType === 'registered') {
        if (!selectedRegisteredClientId) {
          setEmergencyError('Please select a registered candidate.');
          setIsSubmittingEmergency(false);
          return;
        }

        const registeredClient = clients.find((c) => c.id === selectedRegisteredClientId);
        if (!registeredClient) {
          setEmergencyError('Selected registered candidate could not be found.');
          setIsSubmittingEmergency(false);
          return;
        }

        const slotPayload = {
          client_id: registeredClient.id,
          company_name: emergencyForm.company_name.trim(),
          round_type: effectiveRoundType,
          scheduled_date: emergencyForm.scheduled_date,
          scheduled_time: emergencyForm.scheduled_time,
          status: 'approved' as const, // Instant approval because created by admin
          round_fee: null, // Registered candidates have fee included (₹0) - never asked
          jd_text: `[Emergency Slot for Registered Candidate] Priority Mentor Clearance`,
        };

        const { data: insertedSlot, error: slotErr } = await supabase
          .from('interview_slots')
          .insert([slotPayload])
          .select('*, client:clients(*)');

        if (slotErr || !insertedSlot || !insertedSlot[0]) {
          throw new Error(slotErr?.message || 'Failed to reserve slot for registered candidate.');
        }

        const createdSlot: DatabaseInterviewSlot = insertedSlot[0];
        setSlots((prev) => [createdSlot, ...prev]);
        broadcastSync('SLOT_CREATED', createdSlot);

        // Notify
        triggerWhatsAppAlert('emergency_booking', {
          name: registeredClient.full_name,
          phone: registeredClient.whatsapp_number.replace(/\D/g, ''),
          company_name: emergencyForm.company_name.trim(),
          round_type: effectiveRoundType,
          round_fee: 'Included (Registered)',
          date: emergencyForm.scheduled_date,
          time: emergencyForm.scheduled_time,
        });

        showToast(`⚡ Emergency slot approved for ${registeredClient.full_name}!`);
      } else {
        // Single Round (Instant Member)
        const cleanPhone = emergencyForm.whatsapp_number.replace(/\D/g, '');
        if (cleanPhone.length < 10) {
          setEmergencyError('Please enter a valid 10-digit WhatsApp number.');
          setIsSubmittingEmergency(false);
          return;
        }
        if (!emergencyForm.candidate_name.trim()) {
          setEmergencyError('Candidate name is required.');
          setIsSubmittingEmergency(false);
          return;
        }

        let clientId = `cli-${Date.now()}`;
        let createdClient: DatabaseClient;

        const existingClient = clients.find(
          (c) => c.whatsapp_number.replace(/\D/g, '') === cleanPhone
        );

        if (existingClient) {
          clientId = existingClient.id;
          createdClient = existingClient;
          if (existingClient.client_type !== 'full_package') {
            await supabase
              .from('clients')
              .update({ client_type: 'per_round' })
              .eq('id', clientId);
          }
        } else {
          const clientPayload = {
            full_name: emergencyForm.candidate_name.trim(),
            whatsapp_number: cleanPhone,
            tech_stack: `${effectiveRoundType} (Emergency Support)`,
            target_ctc_lpa: '14.0',
            fee_status: 'offer_locked' as const,
            naukri_status: 'in_progress',
            linkedin_status: 'in_progress',
            client_type: 'per_round',
            notes: `Agreed Round Fee: ${emergencyForm.round_fee} for ${emergencyForm.company_name.trim()}`,
          };

          const { data: insertedClient, error: clientErr } = await supabase
            .from('clients')
            .insert([clientPayload])
            .select();

          if (clientErr || !insertedClient || !insertedClient[0]) {
            throw new Error(clientErr?.message || 'Failed to create client for instant booking.');
          }

          createdClient = insertedClient[0];
          clientId = createdClient.id;
          setClients((prev) => [createdClient, ...prev]);
        }

        const agreedFee = emergencyForm.round_fee.trim() || '₹3,000';
        const slotPayload = {
          client_id: clientId,
          company_name: emergencyForm.company_name.trim(),
          round_type: effectiveRoundType,
          scheduled_date: emergencyForm.scheduled_date,
          scheduled_time: emergencyForm.scheduled_time,
          status: 'approved' as const,
          round_fee: agreedFee,
          jd_text: `[Emergency Per-Round Booking] Agreed Fee: ${agreedFee} | Priority Mentor Clearance`,
        };

        const { data: insertedSlot, error: slotErr } = await supabase
          .from('interview_slots')
          .insert([slotPayload])
          .select('*, client:clients(*)');

        if (slotErr || !insertedSlot || !insertedSlot[0]) {
          throw new Error(slotErr?.message || 'Failed to reserve emergency single-round slot.');
        }

        const createdSlot: DatabaseInterviewSlot = insertedSlot[0];
        setSlots((prev) => [createdSlot, ...prev]);
        broadcastSync('SLOT_CREATED', createdSlot);

        // Notify
        triggerWhatsAppAlert('emergency_booking', {
          name: emergencyForm.candidate_name.trim(),
          phone: cleanPhone,
          company_name: emergencyForm.company_name.trim(),
          round_type: effectiveRoundType,
          round_fee: agreedFee,
          date: emergencyForm.scheduled_date,
          time: emergencyForm.scheduled_time,
        });

        showToast(`⚡ Single-round slot approved for ${emergencyForm.candidate_name}!`);
      }

      setIsEmergencyModalOpen(false);
      setEmergencyForm({
        candidate_name: '',
        whatsapp_number: '',
        company_name: '',
        round_type: 'Technical Coding L1',
        round_fee: '₹3,000',
        scheduled_date: getTodayDateStr(),
        scheduled_time: DEFAULT_SLOT_TIME,
      });
      setSelectedRegisteredClientId('');
      setIsEmergencyCustomRound(false);
      setEmergencyCustomRoundText('');
    } catch (err: unknown) {
      console.error('Emergency submit error:', err);
      showToast(err instanceof Error ? err.message : 'Could not process emergency booking.');
      setIsEmergencyModalOpen(false);
    } finally {
      setIsSubmittingEmergency(false);
    }
  };

  // Open Master Edit Client Modal
  const handleOpenEditClientModal = (client: DatabaseClient) => {
    setEditingClientModal(client);
    setEditClientForm({
      full_name: client.full_name || '',
      whatsapp_number: client.whatsapp_number || '',
      tech_stack: client.tech_stack || '',
      current_ctc_lpa: String(client.target_ctc_lpa || client.current_ctc_lpa || '14.0'),
      client_type: client.client_type || 'full_package',
      fee_status: client.fee_status || 'registration_paid_20k',
      naukri_status: client.naukri_status || client.profiles_status || 'in_progress',
      notes: client.notes || '',
    });
  };

  // Save Master Edit Client
  const handleSaveClientEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClientModal?.id) return;
    if (!editClientForm.full_name.trim() || !editClientForm.whatsapp_number.trim()) {
      showToast('Full name and WhatsApp number are required.');
      return;
    }

    setIsSavingClientEdit(true);
    const cleanCtc = editClientForm.current_ctc_lpa.trim();
    const updatedClient: DatabaseClient = {
      ...editingClientModal,
      full_name: editClientForm.full_name.trim(),
      whatsapp_number: editClientForm.whatsapp_number.trim().replace(/\D/g, ''),
      tech_stack: editClientForm.tech_stack.trim() || 'Software Engineer',
      target_ctc_lpa: cleanCtc || '14.0',
      current_ctc_lpa: cleanCtc || '14.0',
      client_type: editClientForm.client_type,
      fee_status: editClientForm.fee_status as DatabaseClient['fee_status'],
      naukri_status: editClientForm.naukri_status,
      linkedin_status: editClientForm.naukri_status,
      profiles_status: editClientForm.naukri_status,
      notes: editClientForm.notes.trim() || null,
    };

    try {
      const { error } = await supabase
        .from('clients')
        .update({
          full_name: updatedClient.full_name,
          whatsapp_number: updatedClient.whatsapp_number,
          tech_stack: updatedClient.tech_stack,
          target_ctc_lpa: updatedClient.target_ctc_lpa,
          client_type: updatedClient.client_type,
          fee_status: updatedClient.fee_status,
          naukri_status: updatedClient.naukri_status,
          linkedin_status: updatedClient.linkedin_status,
          notes: updatedClient.notes,
        })
        .eq('id', editingClientModal.id);

      if (error) {
        throw new Error(error.message);
      }

      setClients((prev) =>
        prev.map((c) => (c.id === editingClientModal.id ? updatedClient : c))
      );
      broadcastSync('CLIENT_UPDATED', { clientId: editingClientModal.id });
      showToast(`Master update saved for ${updatedClient.full_name}`);
      setEditingClientModal(null);
    } catch (err: unknown) {
      console.error('Error saving client update:', err);
      showToast(err instanceof Error ? err.message : 'Could not save candidate update.');
    } finally {
      setIsSavingClientEdit(false);
    }
  };

  // Header Analytics: Overall Operations Across All Time
  const totalCandidatesCount = clients.length;
  const totalLeadsCount = leads.length;
  const totalInterviewsCount = slots.length;
  const registrationPaidCount = clients.filter((c) => c.fee_status === 'registration_paid_20k').length;
  const offerLockedCount = clients.filter((c) => c.fee_status === 'offer_locked' || c.fee_status === 'final_12_percent_paid').length;

  const activeLeads = leads.filter((l) => l.status !== 'Converted');
  const convertedLeads = leads.filter((l) => l.status === 'Converted');
  const normalizedLeadSearch = leadSearch.trim().toLowerCase();
  const displayedLeads = [...leads]
    .filter((l) => {
      if (leadFilter === 'active' && l.status === 'Converted') return false;
      if (leadFilter === 'converted' && l.status !== 'Converted') return false;
      if (normalizedLeadSearch) {
        const nameMatch = (l.full_name || '').toLowerCase().includes(normalizedLeadSearch);
        const phoneMatch = (l.whatsapp_number || '').toLowerCase().includes(normalizedLeadSearch);
        const techMatch = (l.tech_stack || '').toLowerCase().includes(normalizedLeadSearch);
        if (!nameMatch && !phoneMatch && !techMatch) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  const normalizedCandidateSearch = candidateSearch.trim().toLowerCase();
  const filteredClients = [...clients]
    .filter((c) => {
      if (!normalizedCandidateSearch) return true;
      const nameMatch = (c.full_name || '').toLowerCase().includes(normalizedCandidateSearch);
      const phoneMatch = (c.whatsapp_number || '').toLowerCase().includes(normalizedCandidateSearch);
      const stackMatch = (c.tech_stack || '').toLowerCase().includes(normalizedCandidateSearch);
      const companyMatch = slots.some(
        (s) =>
          s.client_id === c.id &&
          (s.company_name || '').toLowerCase().includes(normalizedCandidateSearch)
      );
      return nameMatch || phoneMatch || stackMatch || companyMatch;
    })
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());

  // Helper to reliably distinguish Emergency/Instant per-round slots vs Enrolled Retainer Candidates
  const isEmergencySlot = (slot: DatabaseInterviewSlot): boolean => {
    const client = clients.find((c) => c.id === slot.client_id) || slot.client;
    // 1. If client is purely a per_round client
    if (client?.client_type === 'per_round') return true;
    // 2. If slot has explicit per-round fee
    if (
      slot.round_fee &&
      slot.round_fee !== '0' &&
      slot.round_fee !== 'Included' &&
      slot.round_fee !== 0
    ) {
      return true;
    }
    // 3. If tagged in candidate name or notes
    if (slot.candidate_name && /emergency|instant/i.test(slot.candidate_name)) return true;
    if (slot.jd_text && /emergency|instant/i.test(slot.jd_text)) return true;
    return false;
  };

  const emergencySlotsCount = slots.filter(isEmergencySlot).length;
  const candidateSlotsCount = slots.length - emergencySlotsCount;

  const isPendingStatus = (s: DatabaseInterviewSlot) =>
    s.status === 'requested' || s.status === 'rescheduled' || !s.status;
  const isDeclinedStatus = (s: DatabaseInterviewSlot) =>
    s.status === 'declined' || s.status === 'cancelled';

  const pendingInterviewsCount = slots.filter(isPendingStatus).length;
  const approvedInterviewsCount = slots.filter((s) => s.status === 'approved').length;
  const declinedInterviewsCount = slots.filter(isDeclinedStatus).length;
  const todaysApprovedInterviewsCount = todayStr
    ? slots.filter((s) => s.status === 'approved' && s.scheduled_date === todayStr).length
    : 0;

  // Filter slots by Status Tab, Admin type selection, and company search, sorted most recent to oldest
  const normalizedInterviewSearch = interviewSearch.trim().toLowerCase();
  const filteredSlots = [...slots]
    .filter((slot) => {
      if (interviewStatusTab === 'pending' && !isPendingStatus(slot)) return false;
      if (interviewStatusTab === 'approved' && slot.status !== 'approved') return false;
      if (interviewStatusTab === 'declined' && !isDeclinedStatus(slot)) return false;
      if (slotFilter === 'emergency' && !isEmergencySlot(slot)) return false;
      if (slotFilter === 'candidates' && isEmergencySlot(slot)) return false;
      if (normalizedInterviewSearch) {
        const client = clients.find((c) => c.id === slot.client_id) || slot.client;
        const candName = (slot.candidate_name || client?.full_name || '').toLowerCase();
        const compName = (slot.company_name || '').toLowerCase();
        if (!compName.includes(normalizedInterviewSearch) && !candName.includes(normalizedInterviewSearch)) {
          return false;
        }
      }
      return true;
    })
    .sort(
      (a, b) =>
        getSlotTimestampMs(b.scheduled_date, b.scheduled_time, b.created_at) -
        getSlotTimestampMs(a.scheduled_date, a.scheduled_time, a.created_at)
    );

  // Group filtered slots by date (already ordered most recent to oldest)
  const slotsGroupedByDate = filteredSlots.reduce<Record<string, DatabaseInterviewSlot[]>>((acc, slot) => {
    const d = slot.scheduled_date || 'Unscheduled';
    if (!acc[d]) acc[d] = [];
    acc[d].push(slot);
    return acc;
  }, {});

  const conflictingDates = new Set<string>();
  Object.entries(slotsGroupedByDate).forEach(([date, daySlots]) => {
    for (let i = 0; i < daySlots.length; i++) {
      for (let j = i + 1; j < daySlots.length; j++) {
        const m1 = timeToMinutes(daySlots[i].scheduled_time);
        const m2 = timeToMinutes(daySlots[j].scheduled_time);
        if (Math.abs(m1 - m2) < 45) {
          conflictingDates.add(date);
        }
      }
    }
  });

  // -------------------------------------------------------------
  // PIN LOCK SCREEN (OBSIDIAN EXECUTIVE GLASS)
  // -------------------------------------------------------------
  if (!isAdminAuthenticated) {
    return (
      <div className="min-h-screen bg-[#060913] text-white flex flex-col justify-center px-4 py-12 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full blur-[130px] opacity-25"
          style={{ background: 'radial-gradient(circle, #38bdf8 0%, #6366f1 45%, transparent 75%)' }}
        />

        <div className="w-full max-w-sm mx-auto relative z-10">
          <div className="mb-7 text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-semibold text-cyan-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>T-Spark Command Center</span>
            </div>
            <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">
              Admin Access
            </h1>
            <p className="text-xs text-slate-400">
              Master schedule, candidate &amp; lead controller
            </p>
          </div>

          <div className="bg-[#0B1120]/90 backdrop-blur-xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_24px_60px_rgba(0,0,0,0.6)] rounded-3xl p-6 space-y-5">
            <div className="w-11 h-11 bg-white/[0.04] border border-white/[0.08] rounded-2xl flex items-center justify-center mx-auto text-cyan-300">
              <Lock className="w-5 h-5" />
            </div>

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 text-center">
                  Enter Master Passkey
                </label>
                <input
                  type="password"
                  maxLength={6}
                  value={adminPinInput}
                  onChange={(e) => setAdminPinInput(e.target.value)}
                  placeholder="••••"
                  className="w-full bg-black/50 border border-white/[0.1] focus:border-cyan-400/60 rounded-xl px-4 py-3 text-center text-lg font-mono tracking-widest text-white placeholder:text-slate-600 focus:outline-none transition-all"
                />
              </div>

              {pinError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 text-center font-semibold">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                className="w-full bg-white hover:bg-slate-100 text-slate-950 font-display font-extrabold text-xs py-3 px-4 rounded-xl transition-all shadow-lg active:scale-[0.98] cursor-pointer"
              >
                Unlock Command Center
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // MAIN OBSIDIAN COMMAND CENTER
  // -------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#060913] text-white pb-24 lg:pb-12 relative">
      {/* Single Soft Top Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-[780px] h-[280px] rounded-full blur-[140px] opacity-20 -z-0"
        style={{ background: 'radial-gradient(circle, #38bdf8 0%, #4f46e5 45%, transparent 75%)' }}
      />

      {/* Sleek Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-auto sm:min-w-[260px] max-w-sm mx-auto z-[80] bg-[#0B1120]/95 backdrop-blur-xl text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3 text-xs border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ======================================================== */}
      {/* LAPTOP FIXED SLIM LEFT SIDEBAR (lg: and up)              */}
      {/* ======================================================== */}
      <aside className="hidden lg:flex lg:flex-col lg:justify-between lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 bg-[#080D1A]/95 backdrop-blur-xl border-r border-white/[0.08] p-4 z-30">
        <div className="space-y-6">
          {/* Brand Mark */}
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500/20 to-amber-500/20 border border-white/[0.12] flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.2)]">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <span className="font-display text-sm font-extrabold text-white tracking-tight block leading-none">
                  T-Spark
                </span>
                <span className="text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">
                  Admin
                </span>
              </div>
            </div>
          </div>

          {/* Nav Items */}
          <nav className="space-y-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('slots')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'slots'
                  ? 'bg-white/[0.08] text-white border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.03] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-cyan-300" />
                <span>Interviews</span>
              </span>
              <span className="flex items-center gap-1.5">
                {pendingInterviewsCount > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                    {pendingInterviewsCount}
                  </span>
                )}
                <span className="tabular-nums text-[11px] font-bold text-slate-400">
                  {slots.length}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('clients')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'clients'
                  ? 'bg-white/[0.08] text-white border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.03] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-emerald-300" />
                <span>Candidates</span>
              </span>
              <span className="tabular-nums text-[11px] font-bold text-slate-400">
                {clients.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('leads')}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                activeTab === 'leads'
                  ? 'bg-white/[0.08] text-white border border-white/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.03] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <UserPlus className="w-4 h-4 text-violet-300" />
                <span>Leads</span>
              </span>
              <span className="tabular-nums text-[11px] font-bold text-slate-400">
                {leads.length}
              </span>
            </button>
          </nav>

          {/* Primary Emergency Slot CTA in Sidebar */}
          <button
            type="button"
            onClick={() => {
              setEmergencyError(null);
              setIsEmergencyModalOpen(true);
            }}
            className="w-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-extrabold text-xs py-2.5 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-[0_0_24px_rgba(34,211,238,0.25)] transition-all cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 fill-slate-950" />
            <span>+ Emergency Slot</span>
          </button>
        </div>

        {/* Bottom Utility Strip */}
        <div className="space-y-1.5 pt-4 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={async () => {
              setIsRefreshing(true);
              await fetchAllData();
              setIsRefreshing(false);
              showToast('Data refreshed');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-300' : ''}`} />
            <span>Refresh Data</span>
          </button>
          <button
            type="button"
            onClick={handleCopyInstantLink}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Copy /instant link</span>
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-400/80 hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* MOBILE STICKY TOP BAR (< lg)                             */}
      {/* ======================================================== */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#060913]/90 backdrop-blur-xl border-b border-white/[0.08] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500/20 to-amber-500/20 border border-white/[0.12] flex items-center justify-center">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          </div>
          <span className="font-display text-sm font-extrabold text-white tracking-tight">
            T-Spark Admin
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEmergencyError(null);
              setIsEmergencyModalOpen(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-cyan-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
          >
            <Zap className="w-3 h-3 fill-slate-950" />
            <span>+ Slot</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setIsRefreshing(true);
              await fetchAllData();
              setIsRefreshing(false);
              showToast('Data refreshed');
            }}
            title="Refresh Data"
            className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-300 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-cyan-300' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            title="Sign Out"
            className="p-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* MAIN CONTENT SHELL                                       */}
      {/* ======================================================== */}
      <main className="lg:pl-60 relative z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
          {/* TOP 4-CARD EXECUTIVE PULSE STRIP */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* KPI 1: Pending Approvals */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('slots');
                setInterviewStatusTab('pending');
              }}
              className="text-left rounded-2xl bg-[#0B1120]/90 hover:bg-[#0E1629] border border-white/[0.08] hover:border-amber-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider">
                  Pending Approvals
                </span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <strong className="font-display tabular-nums block text-2xl sm:text-3xl font-extrabold text-white mt-2">
                {pendingInterviewsCount}
              </strong>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Awaiting admin review
              </span>
            </button>

            {/* KPI 2: Today's Interviews */}
            <button
              type="button"
              onClick={() => {
                setActiveTab('slots');
                setInterviewStatusTab('approved');
              }}
              className="text-left rounded-2xl bg-[#0B1120]/90 hover:bg-[#0E1629] border border-white/[0.08] hover:border-emerald-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-emerald-300/90 uppercase tracking-wider">
                  Today&apos;s Interviews
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              </div>
              <strong className="font-display tabular-nums block text-2xl sm:text-3xl font-extrabold text-white mt-2">
                {todaysApprovedInterviewsCount}
              </strong>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Approved today (IST)
              </span>
            </button>

            {/* KPI 3: Total Candidates */}
            <button
              type="button"
              onClick={() => setActiveTab('clients')}
              className="text-left rounded-2xl bg-[#0B1120]/90 hover:bg-[#0E1629] border border-white/[0.08] hover:border-cyan-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-cyan-300/90 uppercase tracking-wider">
                  Total Candidates
                </span>
                <Users className="w-4 h-4 text-cyan-400" />
              </div>
              <strong className="font-display tabular-nums block text-2xl sm:text-3xl font-extrabold text-white mt-2">
                {totalCandidatesCount}
              </strong>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Active directory
              </span>
            </button>

            {/* KPI 4: Total Leads */}
            <button
              type="button"
              onClick={() => setActiveTab('leads')}
              className="text-left rounded-2xl bg-[#0B1120]/90 hover:bg-[#0E1629] border border-white/[0.08] hover:border-violet-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] p-4 transition-all hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-violet-300/90 uppercase tracking-wider">
                  Total Leads
                </span>
                <UserPlus className="w-4 h-4 text-violet-400" />
              </div>
              <strong className="font-display tabular-nums block text-2xl sm:text-3xl font-extrabold text-white mt-2">
                {totalLeadsCount}
              </strong>
              <span className="text-[11px] text-slate-400 mt-0.5 block">
                Conversion pipeline
              </span>
            </button>
          </section>

          {/* ======================================================== */}
          {/* SECTION 1: INTERVIEWS                                    */}
          {/* ======================================================== */}
          {activeTab === 'slots' && (
            <section className="bg-[#0B1120]/80 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Unified Single Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                {/* Left: Segmented Filter Tabs (All -> Pending -> Approved -> Declined) */}
                <div className="grid grid-cols-4 gap-1 bg-black/50 border border-white/[0.08] p-1 rounded-xl">
                  {(
                    [
                      { key: 'all', label: 'All', count: slots.length },
                      { key: 'pending', label: 'Pending', count: pendingInterviewsCount },
                      { key: 'approved', label: 'Approved', count: approvedInterviewsCount },
                      { key: 'declined', label: 'Declined', count: declinedInterviewsCount },
                    ] as const
                  ).map(({ key, label, count }) => {
                    const active = interviewStatusTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setInterviewStatusTab(key)}
                        className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          active
                            ? 'bg-white text-slate-950 font-bold shadow-sm'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <span>{label}</span>
                        <span
                          className={`tabular-nums text-[10px] px-1.5 py-0.2 rounded-full ${
                            active ? 'bg-slate-200 text-slate-900' : 'bg-white/[0.06] text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Right: Search Input */}
                <div className="relative md:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={interviewSearch}
                    onChange={(e) => setInterviewSearch(e.target.value)}
                    placeholder="Search company or candidate..."
                    className="w-full bg-black/50 border border-white/[0.08] focus:border-cyan-400/50 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                  />
                  {interviewSearch && (
                    <button
                      type="button"
                      onClick={() => setInterviewSearch('')}
                      aria-label="Clear interview search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Clean Row/Card List */}
              {filteredSlots.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">
                  {normalizedInterviewSearch
                    ? `No interviews match "${interviewSearch.trim()}".`
                    : `No ${interviewStatusTab === 'all' ? '' : interviewStatusTab + ' '}interviews found.`}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredSlots.map((slot) => {
                    const client = clients.find((c) => c.id === slot.client_id) || slot.client;
                    const candName = slot.candidate_name || client?.full_name || 'Candidate';
                    const isEmergency = isEmergencySlot(slot);
                    const isDeclined = isDeclinedStatus(slot);
                    const isApproved = slot.status === 'approved';
                    const isVerified = Boolean(slot.screenshot_verified);
                    const leftBar = isApproved
                      ? 'border-l-2 border-l-emerald-400'
                      : isDeclined
                      ? 'border-l-2 border-l-rose-400'
                      : 'border-l-2 border-l-amber-400';

                    return (
                      <div
                        key={slot.id}
                        className={`rounded-2xl bg-white/[0.025] hover:bg-white/[0.04] border border-white/[0.07] p-3.5 sm:px-4 sm:py-3 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${leftBar}`}
                      >
                        {/* Zone 1: Identity */}
                        <div className="min-w-0 lg:w-[34%]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong className="font-display text-sm font-extrabold text-white tracking-tight truncate">
                              {slot.company_name}
                            </strong>
                            {isEmergency && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded-md">
                                <Zap className="w-2.5 h-2.5 fill-amber-300" />
                                Instant
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5 flex-wrap">
                            <span className="font-medium text-slate-300">{candName}</span>
                            <span className="text-slate-600">•</span>
                            <span className="truncate">{slot.round_type}</span>
                          </div>
                        </div>

                        {/* Zone 2: Schedule */}
                        <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums lg:w-[24%]">
                          <span className="text-slate-300 font-semibold">{slot.scheduled_date}</span>
                          <span className="text-slate-600">•</span>
                          <span className="text-cyan-300 font-bold">{slot.scheduled_time}</span>
                        </div>

                        {/* Zone 3: Controls */}
                        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 lg:flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {/* Verified / Unverified Toggle */}
                            <button
                              type="button"
                              onClick={() => handleToggleVerified(slot.id, !isVerified)}
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                                isVerified
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                              }`}
                            >
                              {isVerified ? (
                                <>
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>Verified</span>
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>Unverified</span>
                                </>
                              )}
                            </button>

                            {/* View Proof or Quiet No proof */}
                            {slot.screenshot_path ? (
                              <button
                                type="button"
                                onClick={() => handleOpenScreenshotLightbox(slot)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                              >
                                <Eye className="w-3 h-3 text-cyan-300" />
                                <span>View Proof</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500 px-1.5">
                                No proof
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isApproved ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'requested')}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 transition-colors cursor-pointer"
                                >
                                  Unapprove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'declined')}
                                  title="Decline"
                                  className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 transition-colors cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : isDeclined ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'approved')}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'requested')}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/[0.06] hover:bg-white/[0.1] text-slate-300 border border-white/[0.1] transition-colors cursor-pointer"
                                >
                                  Move to Pending
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'approved')}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Check className="w-3 h-3 stroke-[3]" />
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSetSlotStatus(slot.id, 'declined')}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 transition-colors cursor-pointer"
                                >
                                  Decline
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenEditSlotModal(slot)}
                              title="Edit Slot"
                              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-slate-400 hover:text-white border border-white/[0.08] transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ======================================================== */}
          {/* SECTION 2: CANDIDATES DIRECTORY                          */}
          {/* ======================================================== */}
          {activeTab === 'clients' && (
            <section className="bg-[#0B1120]/80 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Single Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={candidateSearch}
                    onChange={(e) => setCandidateSearch(e.target.value)}
                    placeholder="Search candidate name or company..."
                    className="w-full bg-black/50 border border-white/[0.08] focus:border-cyan-400/50 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                  />
                  {candidateSearch && (
                    <button
                      type="button"
                      onClick={() => setCandidateSearch('')}
                      aria-label="Clear candidate search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsAddCandidateOpen(true)}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-[0_0_20px_rgba(34,211,238,0.25)] transition-all cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[3]" />
                  <span>Add Candidate</span>
                </button>
              </div>

              {filteredClients.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">
                  {normalizedCandidateSearch
                    ? `No candidates match "${candidateSearch.trim()}".`
                    : 'No enrolled candidates yet. Add a candidate or convert a lead.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredClients.map((c) => {
                    const slotCount = slots.filter((s) => s.client_id === c.id).length;
                    const profilesStatus = c.naukri_status || c.profiles_status || 'in_progress';

                    return (
                      <div
                        key={c.id}
                        className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.04] border border-white/[0.07] p-4 flex flex-col justify-between gap-3 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-indigo-500/20 border border-white/[0.1] flex items-center justify-center text-xs font-display font-extrabold text-cyan-200 shrink-0">
                              {getInitials(c.full_name)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <strong className="font-display text-sm font-extrabold text-white tracking-tight truncate">
                                  {c.full_name}
                                </strong>
                                <span className="tabular-nums text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-slate-300">
                                  {slotCount} {slotCount === 1 ? 'slot' : 'slots'}
                                </span>
                              </div>
                              <span className="block text-xs text-slate-400 truncate mt-0.5">
                                {c.tech_stack}
                              </span>
                              <span className="block font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
                                {c.whatsapp_number}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyPortalLink(c.whatsapp_number)}
                              title="Copy /candidate Portal Link"
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span className="hidden sm:inline">Portal</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDemoteClientId(null);
                                handleOpenEditClientModal(c);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-semibold text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3 text-slate-300" />
                              <span>Edit / Details</span>
                            </button>
                          </div>
                        </div>

                        {/* Subtle Status Strip */}
                        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/[0.06] text-[11px]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`font-semibold ${
                                c.resume_url ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {c.resume_url ? 'Resume: ATS Verified' : 'Resume: Pending'}
                            </span>
                            <span className="text-slate-600">•</span>
                            <span
                              className={`font-semibold ${
                                profilesStatus === 'Optimized' ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              Profile: {profilesStatus === 'Optimized' ? 'Optimized' : 'In Progress'}
                            </span>
                          </div>
                          <a
                            href={`https://wa.me/${c.whatsapp_number.replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 font-semibold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Chat</span>
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ======================================================== */}
          {/* SECTION 3: LEADS CONVERSION PIPELINE                     */}
          {/* ======================================================== */}
          {activeTab === 'leads' && (
            <section className="bg-[#0B1120]/80 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] rounded-3xl p-4 sm:p-5 space-y-4">
              {/* Single Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 md:max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search by name, phone, or technology..."
                    className="w-full bg-black/50 border border-white/[0.08] focus:border-cyan-400/50 rounded-xl pl-9 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                  />
                  {leadSearch && (
                    <button
                      type="button"
                      onClick={() => setLeadSearch('')}
                      aria-label="Clear lead search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Status Filter Pills */}
                <div className="flex items-center bg-black/50 border border-white/[0.08] p-1 rounded-xl gap-1 self-start md:self-auto">
                  {(
                    [
                      { key: 'all', label: 'All', count: leads.length },
                      { key: 'active', label: 'Active', count: activeLeads.length },
                      { key: 'converted', label: 'Converted', count: convertedLeads.length },
                    ] as const
                  ).map(({ key, label, count }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setLeadFilter(key)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg transition-colors cursor-pointer ${
                        leadFilter === key
                          ? 'bg-white text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {label} ({count})
                    </button>
                  ))}
                </div>
              </div>

              {displayedLeads.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-400">
                  {normalizedLeadSearch
                    ? `No leads match "${leadSearch.trim()}".`
                    : 'No leads in this filter.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayedLeads.map((l) => {
                    const digits = (l.whatsapp_number || '').replace(/\D/g, '');
                    const waPhone = digits.length === 10 ? `91${digits}` : digits;
                    const createdLabel = l.created_at
                      ? new Date(l.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })
                      : l.booking_date;
                    const isAbandoned = l.target_ctc_lpa === 'Abandonment Check';

                    return (
                      <div
                        key={l.id}
                        className="rounded-2xl bg-white/[0.025] hover:bg-white/[0.04] border border-white/[0.07] p-3.5 sm:px-4 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <strong className="font-display text-sm font-extrabold text-white tracking-tight truncate">
                              {l.full_name}
                            </strong>
                            <span className="text-[11px] font-semibold text-cyan-200 bg-cyan-500/10 border border-cyan-500/25 px-2 py-0.5 rounded-md truncate max-w-[220px]">
                              {l.tech_stack}
                            </span>
                            {isAbandoned && (
                              <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                Abandoned
                              </span>
                            )}
                            {l.notes && l.notes.includes('Attribution:') && (
                              <span className="text-[10px] font-mono text-violet-300 bg-violet-500/10 border border-violet-500/25 px-1.5 py-0.5 rounded">
                                {l.notes.replace('Attribution:', '').trim()}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2.5 text-xs text-slate-400 font-mono tabular-nums flex-wrap">
                            <span className="text-slate-200">{l.whatsapp_number}</span>
                            <span className="text-slate-600">•</span>
                            <span>{createdLabel}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <a
                            href={`https://wa.me/${waPhone}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-[11px] transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>

                          {l.status === 'Converted' ? (
                            <button
                              type="button"
                              onClick={() => setActiveTab('clients')}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1.5 rounded-lg cursor-pointer"
                            >
                              <span>Enrolled</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleConvertLead(l)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-950 bg-white hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              <span>Convert</span>
                            </button>
                          )}

                          <select
                            value={l.status}
                            onChange={(e) => l.id && handleUpdateLeadStatus(l.id, e.target.value)}
                            className="text-[11px] font-medium bg-black/60 border border-white/[0.1] rounded-lg px-2 py-1.5 text-slate-200"
                          >
                            <option value="Pending Verification">Pending Verification</option>
                            <option value="Called">Called</option>
                            <option value="Diagnostic Scheduled">Diagnostic Scheduled</option>
                            <option value="Converted">Converted</option>
                          </select>

                          {l.id && (
                            confirmDeleteLeadId === l.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleDeleteLead(l.id!);
                                    setConfirmDeleteLeadId(null);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteLeadId(null)}
                                  className="px-2 py-1 rounded-lg bg-white/[0.06] text-slate-300 text-[10px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                title="Delete Lead"
                                onClick={() => setConfirmDeleteLeadId(l.id!)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 bg-white/[0.04] border border-white/[0.08] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      {/* ======================================================== */}
      {/* MOBILE STICKY BOTTOM NAVIGATION BAR (< lg)               */}
      {/* ======================================================== */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#080D1A]/95 backdrop-blur-xl border-t border-white/[0.08] px-3 py-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('slots')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'slots' ? 'bg-white/[0.1] text-white' : 'text-slate-400'
          }`}
        >
          <div className="flex items-center gap-1">
            <Calendar className="w-4 h-4 text-cyan-300" />
            <span className="tabular-nums text-[10px] font-bold">{slots.length}</span>
          </div>
          <span className="mt-0.5">Interviews</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clients')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'clients' ? 'bg-white/[0.1] text-white' : 'text-slate-400'
          }`}
        >
          <div className="flex items-center gap-1">
            <Users className="w-4 h-4 text-emerald-300" />
            <span className="tabular-nums text-[10px] font-bold">{clients.length}</span>
          </div>
          <span className="mt-0.5">Candidates</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('leads')}
          className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
            activeTab === 'leads' ? 'bg-white/[0.1] text-white' : 'text-slate-400'
          }`}
        >
          <div className="flex items-center gap-1">
            <UserPlus className="w-4 h-4 text-violet-300" />
            <span className="tabular-nums text-[10px] font-bold">{leads.length}</span>
          </div>
          <span className="mt-0.5">Leads</span>
        </button>
      </nav>

      {/* ======================================================== */}
      {/* SLIDE-OVER DRAWER: ADD NEW CANDIDATE                     */}
      {/* ======================================================== */}
      {isAddCandidateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
          onClick={() => setIsAddCandidateOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#0B1120] border-l border-white/[0.1] h-full p-6 overflow-y-auto space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h3 className="font-display text-base font-extrabold text-white">
                  Add Candidate
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Enroll a candidate directly into the directory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddCandidateOpen(false)}
                className="p-2 rounded-xl bg-white/[0.05] text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCandidate} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={newCandidateForm.full_name}
                  onChange={(e) =>
                    setNewCandidateForm({ ...newCandidateForm, full_name: e.target.value })
                  }
                  placeholder="Candidate full name"
                  className="w-full bg-black/50 border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  WhatsApp Number *
                </label>
                <input
                  type="tel"
                  required
                  value={newCandidateForm.whatsapp_number}
                  onChange={(e) =>
                    setNewCandidateForm({ ...newCandidateForm, whatsapp_number: e.target.value })
                  }
                  placeholder="10-digit WhatsApp number"
                  className="w-full bg-black/50 border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-xs font-mono text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Technology / Target Role *
                </label>
                <input
                  type="text"
                  required
                  value={newCandidateForm.tech_stack}
                  onChange={(e) =>
                    setNewCandidateForm({ ...newCandidateForm, tech_stack: e.target.value })
                  }
                  placeholder="e.g. Developer · Full Stack"
                  className="w-full bg-black/50 border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-cyan-400/60 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Tier
                </label>
                <select
                  value={newCandidateForm.client_type}
                  onChange={(e) =>
                    setNewCandidateForm({ ...newCandidateForm, client_type: e.target.value })
                  }
                  className="w-full bg-black/50 border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-xs text-white focus:border-cyan-400/60 focus:outline-none"
                >
                  <option value="full_package">Registered Candidate</option>
                  <option value="per_round">Instant / Per-Round</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={isAddingCandidate}
                className="w-full py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-extrabold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isAddingCandidate ? 'Adding...' : 'Add Candidate'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: EDIT NOTE (FOR BOTH LEADS AND CLIENTS)            */}
      {/* ======================================================== */}
      {noteModalTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-sm w-full p-5 border border-zinc-800 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {noteModalTarget.type === 'lead' ? 'Lead Note' : 'Candidate Note'}
                </h3>
                <p className="text-xs text-zinc-400">{noteModalTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setNoteModalTarget(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Operational Notes & Progress
                </label>
                <textarea
                  rows={4}
                  value={noteInputText}
                  onChange={(e) => setNoteInputText(e.target.value)}
                  placeholder="e.g. Cleared L1 on 20 Oct. Target role: Lead DevOps. Strong in K8s."
                  className="w-full bg-black border border-zinc-800 rounded-xl p-3 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setNoteModalTarget(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2 rounded-xl transition-colors"
                >
                  Save Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: RESUME UPLOAD / GOOGLE DRIVE LINK (0 STORAGE USED) */}
      {/* ======================================================== */}
      {editingResumeClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-sm w-full p-5 border border-zinc-800 shadow-2xl space-y-4 text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="text-sm font-extrabold text-white">Upload ATS Verified Resume</h3>
                <p className="text-xs text-zinc-400">
                  {editingResumeClient.full_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingResumeClient(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 bg-black/60 border border-zinc-800 rounded-xl text-xs text-zinc-400 space-y-1">
              <span className="font-bold text-white block">💡 Free Storage Tip:</span>
              <p>
                Paste a Google Drive or OneDrive PDF share link to use <strong>0 bytes of Supabase database quota</strong>, or select a PDF directly below.
              </p>
            </div>

            <form onSubmit={handleSaveResumeUrl} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Google Drive / Cloud Link
                </label>
                <input
                  type="text"
                  value={resumeUrlInput.startsWith('data:') ? 'Local PDF selected (ready to save)' : resumeUrlInput}
                  onChange={(e) => setResumeUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Or Pick Local PDF File
                </label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleUploadResumeFile(file);
                  }}
                  className="w-full text-xs text-zinc-400 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700 cursor-pointer"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingResumeClient(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isProcessingFile}
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors"
                >
                  Save & Sync
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: EMERGENCY / PER-ROUND BOOKING MODAL               */}
      {/* ======================================================== */}
      {isEmergencyModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#111113] rounded-t-3xl sm:rounded-3xl max-w-md w-full p-6 border border-zinc-800 shadow-2xl space-y-4 text-white max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Zap className="w-4 h-4 fill-emerald-400" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    Emergency Slot Booking
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Instant slot reservation • Clash-protected
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEmergencyModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 2 Options: Registered vs Single Round */}
            <div className="flex p-1 bg-black border border-zinc-800 rounded-2xl gap-1">
              <button
                type="button"
                onClick={() => {
                  setEmergencyBookingType('registered');
                  setEmergencyError(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  emergencyBookingType === 'registered'
                    ? 'bg-white text-black shadow-sm font-extrabold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Registered</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmergencyBookingType('single_round');
                  setEmergencyError(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  emergencyBookingType === 'single_round'
                    ? 'bg-amber-400 text-black shadow-sm font-extrabold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>Single Round</span>
              </button>
            </div>

            {emergencyError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-400 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
                <span>{emergencyError}</span>
              </div>
            )}

            <form onSubmit={handleEmergencySubmit} className="space-y-3.5">
              {/* REGISTERED CANDIDATE FLOW (NO FEE ASKED) */}
              {emergencyBookingType === 'registered' ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Select Registered Candidate *
                    </label>
                    <select
                      required
                      value={selectedRegisteredClientId}
                      onChange={(e) => {
                        setSelectedRegisteredClientId(e.target.value);
                        const found = clients.find((c) => c.id === e.target.value);
                        if (found) {
                          setEmergencyForm((prev) => ({
                            ...prev,
                            candidate_name: found.full_name,
                            whatsapp_number: found.whatsapp_number,
                          }));
                        }
                      }}
                      className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                    >
                      <option value="">-- Choose registered candidate --</option>
                      {clients
                        .filter((c) => c.client_type !== 'per_round')
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.whatsapp_number})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-[11px] text-blue-300 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Fee is included (₹0). Instantly approved by Admin.</span>
                  </div>

                  {/* Company & Round Type for Registered */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Company Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={emergencyForm.company_name}
                        onChange={(e) =>
                          setEmergencyForm({ ...emergencyForm, company_name: e.target.value })
                        }
                        placeholder="e.g. Oracle, Swiggy"
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Round Type *
                      </label>
                      <select
                        value={isEmergencyCustomRound ? 'Custom' : emergencyForm.round_type}
                        onChange={(e) => {
                          if (e.target.value === 'Custom') {
                            setIsEmergencyCustomRound(true);
                          } else {
                            setIsEmergencyCustomRound(false);
                            setEmergencyForm({ ...emergencyForm, round_type: e.target.value });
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

                  {/* Custom Round Type Input if selected */}
                  {isEmergencyCustomRound && (
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                        Custom Round Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={emergencyCustomRoundText}
                        onChange={(e) => setEmergencyCustomRoundText(e.target.value)}
                        placeholder="e.g. Director Round, Assignment Review, Live Architecture"
                        className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  )}
                </>
              ) : (
                /* SINGLE ROUND (INSTANT) FLOW */
                <>
                  {/* Candidate Name & WhatsApp */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Candidate Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={emergencyForm.candidate_name}
                        onChange={(e) =>
                          setEmergencyForm({ ...emergencyForm, candidate_name: e.target.value })
                        }
                        placeholder="e.g. Ramesh Varma"
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        WhatsApp Number *
                      </label>
                      <input
                        type="tel"
                        required
                        value={emergencyForm.whatsapp_number}
                        onChange={(e) =>
                          setEmergencyForm({ ...emergencyForm, whatsapp_number: e.target.value })
                        }
                        placeholder="e.g. 9876543210"
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Company & Round Type */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Company Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={emergencyForm.company_name}
                        onChange={(e) =>
                          setEmergencyForm({ ...emergencyForm, company_name: e.target.value })
                        }
                        placeholder="e.g. Oracle, Swiggy"
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Round Type *
                      </label>
                      <select
                        value={isEmergencyCustomRound ? 'Custom' : emergencyForm.round_type}
                        onChange={(e) => {
                          if (e.target.value === 'Custom') {
                            setIsEmergencyCustomRound(true);
                          } else {
                            setIsEmergencyCustomRound(false);
                            setEmergencyForm({ ...emergencyForm, round_type: e.target.value });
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

                  {/* Custom Round Type Input if selected */}
                  {isEmergencyCustomRound && (
                    <div>
                      <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                        Custom Round Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={emergencyCustomRoundText}
                        onChange={(e) => setEmergencyCustomRoundText(e.target.value)}
                        placeholder="e.g. Director Round, Assignment Review, Live Architecture"
                        className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Agreed Round Fee */}
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Agreed Round Fee *
                    </label>
                    <div className="flex gap-2 mb-2">
                      {['₹3,000', '₹4,000', '₹5,000', '₹6,000'].map((fee) => (
                        <button
                          key={fee}
                          type="button"
                          onClick={() => setEmergencyForm({ ...emergencyForm, round_fee: fee })}
                          className={`flex-1 py-1.5 px-2 text-xs font-mono font-bold rounded-xl border text-center transition-colors cursor-pointer ${
                            emergencyForm.round_fee === fee
                              ? 'bg-amber-400/20 text-amber-300 border-amber-400/50'
                              : 'bg-black border-zinc-800 text-zinc-400 hover:text-white'
                          }`}
                        >
                          {fee}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={emergencyForm.round_fee}
                      onChange={(e) =>
                        setEmergencyForm({ ...emergencyForm, round_fee: e.target.value })
                      }
                      placeholder="Custom fee, e.g. ₹4,500"
                      className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                  </div>
                </>
              )}

              {/* Date Selection */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Interview Date *
                </label>
                <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
                  {upcomingDates.map(({ dateStr, label, dayName }) => {
                    const isSelected = dateStr === emergencyForm.scheduled_date;
                    const dayBookingsCount = slots.filter(
                      (s) =>
                        s.scheduled_date === dateStr &&
                        s.status !== 'declined' &&
                        s.status !== 'cancelled'
                    ).length;

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() =>
                          setEmergencyForm({ ...emergencyForm, scheduled_date: dateStr })
                        }
                        className={`flex flex-col items-center py-2 px-3 rounded-xl border text-center shrink-0 transition-all ${
                          isSelected
                            ? 'bg-white text-black border-white shadow-md'
                            : 'bg-black border-zinc-800 text-zinc-400 hover:bg-zinc-900'
                        }`}
                      >
                        <span className="text-[10px] font-mono uppercase">{dayName}</span>
                        <strong className="text-xs font-extrabold mt-0.5">{label}</strong>
                        {dayBookingsCount > 0 && (
                          <span
                            className={`text-[9px] mt-1 px-1 rounded font-mono ${
                              isSelected ? 'bg-zinc-800 text-white' : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {dayBookingsCount} booked
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Manual Date Input */}
                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-zinc-800/80">
                  <span className="text-zinc-400 font-medium">Or enter date manually:</span>
                  <input
                    type="date"
                    min={todayStr || undefined}
                    value={emergencyForm.scheduled_date}
                    onChange={(e) => {
                      if (e.target.value) {
                        setEmergencyForm((prev) => ({ ...prev, scheduled_date: e.target.value }));
                      }
                    }}
                    className="bg-black border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-white font-mono focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Clash-Free Available Time Slot Grid */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-zinc-300">
                    Available Time Slot (IST) *
                  </label>
                  <span className="text-[10px] text-zinc-500 font-mono">
                    Booked slots auto-disabled
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {getTimeSlotsAvailability(emergencyForm.scheduled_date, slots).map(
                    ({ time, isBooked, conflictInfo }) => {
                      const isSelected = emergencyForm.scheduled_time === time;
                      return (
                        <button
                          key={time}
                          type="button"
                          disabled={isBooked}
                          onClick={() =>
                            setEmergencyForm({ ...emergencyForm, scheduled_time: time })
                          }
                          title={isBooked ? `Clashes with ${conflictInfo}` : 'Slot available'}
                          className={`py-2 px-2.5 text-xs font-mono font-bold rounded-xl border text-center transition-all ${
                            isBooked
                              ? 'opacity-35 line-through bg-zinc-950 border-zinc-900 text-zinc-600 cursor-not-allowed'
                              : isSelected
                              ? 'bg-emerald-500 text-black border-emerald-400 shadow-md font-extrabold'
                              : 'bg-black border-zinc-800 text-zinc-300 hover:bg-zinc-900 hover:text-white'
                          }`}
                        >
                          <div>{time}</div>
                          {isBooked && (
                            <span className="text-[9px] text-red-400/80 block no-underline font-normal">
                              Booked
                            </span>
                          )}
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Manual Time Input */}
                <div className="flex items-center justify-between text-[11px] pt-2 border-t border-zinc-800/80 gap-2">
                  <span className="text-zinc-400 font-medium shrink-0">Or enter custom time:</span>
                  <input
                    type="text"
                    value={emergencyForm.scheduled_time}
                    onChange={(e) =>
                      setEmergencyForm((prev) => ({ ...prev, scheduled_time: e.target.value }))
                    }
                    placeholder="e.g. 04:30 PM IST"
                    className="bg-black border border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-white font-mono focus:border-zinc-500 focus:outline-none flex-1 max-w-[180px] text-right placeholder:text-zinc-600"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsEmergencyModalOpen(false)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-3 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEmergency}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs py-3 rounded-xl transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/40 disabled:opacity-50"
                >
                  {isSubmittingEmergency ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Approve & Book Slot</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: ADMIN MASTER EDIT CANDIDATE (OVERRIDE POWER)      */}
      {/* ======================================================== */}
      {editingClientModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-md w-full p-6 border border-zinc-800 shadow-2xl space-y-4 text-white max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-white">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-white">
                    Master Edit Candidate
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    Administrator authority & profile override
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingClientModal(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveClientEdit} className="space-y-3.5">
              {/* Full Name & WhatsApp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Candidate Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editClientForm.full_name}
                    onChange={(e) =>
                      setEditClientForm({ ...editClientForm, full_name: e.target.value })
                    }
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    WhatsApp Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={editClientForm.whatsapp_number}
                    onChange={(e) =>
                      setEditClientForm({ ...editClientForm, whatsapp_number: e.target.value })
                    }
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Primary Role / Tech Stack */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Primary Tech Stack / Track *
                </label>
                <input
                  type="text"
                  required
                  value={editClientForm.tech_stack}
                  onChange={(e) =>
                    setEditClientForm({ ...editClientForm, tech_stack: e.target.value })
                  }
                  placeholder="e.g. Java Full Stack / Spring Boot / React"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {/* CTC & Client Tier */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Current CTC (LPA)
                  </label>
                  <input
                    type="text"
                    value={editClientForm.current_ctc_lpa}
                    onChange={(e) =>
                      setEditClientForm({ ...editClientForm, current_ctc_lpa: e.target.value })
                    }
                    placeholder="e.g. 14.5"
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:border-zinc-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Client Tier *
                  </label>
                  <select
                    value={editClientForm.client_type}
                    onChange={(e) =>
                      setEditClientForm({ ...editClientForm, client_type: e.target.value })
                    }
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                  >
                    <option value="full_package">Registered Candidate</option>
                    <option value="per_round">Instant Emergency</option>
                  </select>
                </div>
              </div>

              {/* Milestone & Profiles Status - Only for Registered Candidates */}
              {editClientForm.client_type !== 'per_round' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Fee Status Milestone
                    </label>
                    <select
                      value={editClientForm.fee_status}
                      onChange={(e) =>
                        setEditClientForm({ ...editClientForm, fee_status: e.target.value })
                      }
                      className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                    >
                      <option value="registration_paid_20k">Registration Paid</option>
                      <option value="offer_locked">Offer Stage Locked</option>
                      <option value="final_12_percent_paid">Final 12% Settled</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Job Profiles Status
                    </label>
                    <select
                      value={editClientForm.naukri_status}
                      onChange={(e) =>
                        setEditClientForm({ ...editClientForm, naukri_status: e.target.value })
                      }
                      className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                    >
                      <option value="in_progress">In Progress</option>
                      <option value="Optimized">Optimized</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Operational Notes */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Operational Notes
                </label>
                <textarea
                  rows={3}
                  value={editClientForm.notes}
                  onChange={(e) =>
                    setEditClientForm({ ...editClientForm, notes: e.target.value })
                  }
                  placeholder="e.g. Target companies: Wells Fargo, Oracle, Swiggy. Focus on System Design."
                  className="w-full bg-black border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingClientModal(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingClientEdit}
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors"
                >
                  {isSavingClientEdit ? 'Saving Master...' : 'Save Master Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: EDIT INTERVIEW SLOT (ADMIN MASTER POWER)          */}
      {/* ======================================================== */}
      {editingSlotModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#121214] rounded-3xl max-w-md w-full p-6 border border-zinc-800 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto text-white">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div>
                <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4 text-emerald-400" />
                  <span>Edit Interview Slot</span>
                </h3>
                <p className="text-xs text-zinc-400">
                  Candidate: {editingSlotModal.client?.full_name || editingSlotModal.candidate_name || 'Candidate'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlotModal(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editSlotError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-400 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editSlotError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSlotEdit} className="space-y-3.5">
              {/* Candidate Info Pill */}
              <div className="bg-black/60 border border-zinc-800 rounded-xl p-2.5 text-xs flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-[10px] uppercase font-bold text-zinc-500">Candidate</span>
                  <p className="font-extrabold text-white">
                    {editingSlotModal.client?.full_name || editingSlotModal.candidate_name || 'Candidate'}
                  </p>
                </div>
                {editingSlotModal.client?.whatsapp_number && (
                  <span className="font-mono text-zinc-400 text-[11px]">
                    {editingSlotModal.client.whatsapp_number}
                  </span>
                )}
              </div>

              {/* Company Name */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Company Name *
                </label>
                <input
                  type="text"
                  required
                  value={editSlotForm.company_name}
                  onChange={(e) =>
                    setEditSlotForm({ ...editSlotForm, company_name: e.target.value })
                  }
                  placeholder="e.g. Swiggy, Google, Microsoft"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {/* Round Type */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Interview Round *
                </label>
                <select
                  value={isEditSlotCustomRound ? 'Custom' : editSlotForm.round_type}
                  onChange={(e) => {
                    if (e.target.value === 'Custom') {
                      setIsEditSlotCustomRound(true);
                    } else {
                      setIsEditSlotCustomRound(false);
                      setEditSlotForm({ ...editSlotForm, round_type: e.target.value });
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

              {isEditSlotCustomRound && (
                <div>
                  <label className="block text-[11px] font-bold text-emerald-400 mb-1">
                    Custom Round Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editSlotCustomRoundText}
                    onChange={(e) => setEditSlotCustomRoundText(e.target.value)}
                    placeholder="e.g. Architecture Deep-Dive, Live Debugging"
                    className="w-full bg-black border border-emerald-500/50 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              {/* Date & Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Scheduled Date (IST) *
                  </label>
                  <input
                    type="date"
                    required
                    value={editSlotForm.scheduled_date}
                    onChange={(e) =>
                      setEditSlotForm({ ...editSlotForm, scheduled_date: e.target.value })
                    }
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:border-zinc-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Scheduled Time (IST) *
                  </label>
                  <input
                    type="text"
                    required
                    value={editSlotForm.scheduled_time}
                    onChange={(e) =>
                      setEditSlotForm({ ...editSlotForm, scheduled_time: e.target.value })
                    }
                    placeholder="02:30 PM IST"
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Status & Round Fee */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Status *
                  </label>
                  <select
                    value={editSlotForm.status}
                    onChange={(e) =>
                      setEditSlotForm({
                        ...editSlotForm,
                        status: e.target.value as DatabaseInterviewSlot['status'],
                      })
                    }
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:border-zinc-500 focus:outline-none"
                  >
                    <option value="requested">Requested</option>
                    <option value="approved">Approved</option>
                    <option value="rescheduled">Rescheduled</option>
                    <option value="declined">Declined</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Round Fee
                  </label>
                  <input
                    type="text"
                    value={editSlotForm.round_fee}
                    onChange={(e) =>
                      setEditSlotForm({ ...editSlotForm, round_fee: e.target.value })
                    }
                    placeholder="e.g. Emergency Round or ₹3,000"
                    className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white focus:border-zinc-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Meeting Link */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Google Meet / Zoom Link
                </label>
                <input
                  type="url"
                  value={editSlotForm.meeting_link}
                  onChange={(e) =>
                    setEditSlotForm({ ...editSlotForm, meeting_link: e.target.value })
                  }
                  placeholder="https://meet.google.com/xyz-abc-def"
                  className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {/* Notes / JD */}
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  JD / Key Topics / Mentor Notes
                </label>
                <textarea
                  rows={2}
                  value={editSlotForm.jd_text}
                  onChange={(e) =>
                    setEditSlotForm({ ...editSlotForm, jd_text: e.target.value })
                  }
                  placeholder="e.g. Distributed caching, Redis, Kafka, System Design"
                  className="w-full bg-black border border-zinc-800 rounded-xl p-2.5 text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    if (editingSlotModal) {
                      handleDeleteSlot(editingSlotModal.id);
                      setEditingSlotModal(null);
                    }
                  }}
                  className="bg-red-500/10 hover:bg-red-500/20 text-red-400 font-bold text-xs py-2.5 px-3 rounded-xl transition-colors border border-red-500/30 flex items-center justify-center gap-1 cursor-pointer"
                  title="Delete this interview slot"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSlotModal(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSlotEdit || !editSlotForm.company_name.trim()}
                  className="flex-1 bg-white hover:bg-zinc-200 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSavingSlotEdit ? 'Saving...' : 'Save Slot Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 24-HOUR PROOF INSPECTION MODAL (CONSERVE CLOUD STORAGE)  */}
      {/* ======================================================== */}
      {viewingProofSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-[#111113] border border-zinc-800 rounded-3xl p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-white">
                    Interview Invite Verification
                  </h2>
                  <p className="text-[10px] text-zinc-400">
                    Retained for 24 hours · Auto-purged from cloud to save storage
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofSlot(null)}
                className="p-1.5 text-zinc-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Slot details */}
              <div className="bg-black/60 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Company & Round:</span>
                  <strong className="text-white font-bold">
                    {viewingProofSlot.slot.company_name} · {viewingProofSlot.slot.round_type}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Schedule:</span>
                  <span className="text-zinc-200 font-mono">
                    {viewingProofSlot.slot.scheduled_date} at {viewingProofSlot.slot.scheduled_time}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-400">Authenticity Score:</span>
                  <span className="text-emerald-400 font-bold font-mono">
                    {viewingProofSlot.proof.confidence || 95}% Genuine Match
                  </span>
                </div>
                {viewingProofSlot.proof.expiresAt && (
                  <div className="flex items-center justify-between pt-1 border-t border-zinc-800/60 text-[11px]">
                    <span className="text-amber-400">24-Hr Auto Purge:</span>
                    <span className="text-zinc-400 font-mono">
                      Expires {new Date(viewingProofSlot.proof.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({new Date(viewingProofSlot.proof.expiresAt).toLocaleDateString()})
                    </span>
                  </div>
                )}
              </div>

              {/* OCR Verification Signals */}
              {viewingProofSlot.proof.signals && viewingProofSlot.proof.signals.length > 0 && (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                    Detected Verification Signals
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {viewingProofSlot.proof.signals.map((sig: string, idx: number) => (
                      <span
                        key={idx}
                        className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-md font-semibold"
                      >
                        ✓ {sig}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Screenshot Image Preview */}
              {viewingProofSlot.proof.screenshotPreviewUrl ? (
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                    Recruiter Invite Screenshot Proof
                  </label>
                  <div className="border border-zinc-800 rounded-xl overflow-hidden bg-black p-1 max-h-72 overflow-y-auto">
                    <img
                      src={viewingProofSlot.proof.screenshotPreviewUrl}
                      alt="Interview Invite Screenshot"
                      className="w-full object-contain rounded-lg"
                    />
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl text-center text-xs text-zinc-400">
                  Screenshot has expired after 24 hours and was automatically purged to save cloud storage.
                </div>
              )}

              {/* Meeting link if extracted */}
              {viewingProofSlot.proof.meetingLink && (
                <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs flex items-center justify-between">
                  <span className="text-emerald-300">Extracted Video Call Link:</span>
                  <a
                    href={viewingProofSlot.proof.meetingLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-white font-mono underline font-bold hover:text-emerald-300 truncate max-w-xs"
                  >
                    {viewingProofSlot.proof.meetingLink}
                  </a>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setViewingProofSlot(null)}
                  className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs py-2.5 rounded-xl transition-colors border border-zinc-800 cursor-pointer"
                >
                  Close
                </button>
                {viewingProofSlot.slot.status !== 'approved' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleSetSlotStatus(viewingProofSlot.slot.id, 'approved');
                      setViewingProofSlot(null);
                    }}
                    className="flex-1 bg-emerald-400 hover:bg-emerald-300 text-black font-extrabold text-xs py-2.5 rounded-xl transition-colors cursor-pointer"
                  >
                    ✓ Approve Verified Slot
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ======================================================== */}
      {/* UPGRADED SCREENSHOT LIGHTBOX MODAL (WITH QUICK ACTIONS)  */}
      {/* ======================================================== */}
      {lightboxSlot && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
          onClick={() => setLightboxSlot(null)}
        >
          <div
            className="bg-[#0B1120] border border-white/[0.12] rounded-3xl p-4 sm:p-6 max-w-3xl w-full shadow-2xl space-y-4 max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h2 className="font-display text-sm sm:text-base font-extrabold text-white tracking-tight">
                  {lightboxSlot.company_name} · {lightboxSlot.round_type}
                </h2>
                <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                  {lightboxSlot.candidate_name ||
                    clients.find((c) => c.id === lightboxSlot.client_id)?.full_name ||
                    lightboxSlot.client?.full_name ||
                    'Candidate'}{' '}
                  • {lightboxSlot.scheduled_date} at {lightboxSlot.scheduled_time}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxSlot(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl bg-white/[0.05] border border-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Image Frame */}
            <div className="flex-1 overflow-auto flex items-center justify-center bg-black rounded-2xl border border-white/[0.08] p-2 min-h-[240px] relative">
              {isLoadingLightbox && (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-12">
                  <RefreshCw className="w-4 h-4 animate-spin text-cyan-300" />
                  <span>Loading screenshot from private storage...</span>
                </div>
              )}
              {lightboxUrl && (
                <img
                  src={lightboxUrl}
                  alt="Interview screenshot proof"
                  onLoad={() => setIsLoadingLightbox(false)}
                  onError={() => {
                    setIsLoadingLightbox(false);
                    showToast('Could not load screenshot.');
                  }}
                  className={`max-w-full max-h-[62vh] object-contain rounded-xl ${isLoadingLightbox ? 'hidden' : 'block'}`}
                />
              )}
            </div>

            {/* Quick Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() =>
                  handleToggleVerified(lightboxSlot.id, !Boolean(lightboxSlot.screenshot_verified))
                }
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                  lightboxSlot.screenshot_verified
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25'
                }`}
              >
                {lightboxSlot.screenshot_verified ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Verified (Click to Unverify)</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Unverified (Click to Verify)</span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-2 flex-wrap">
                {lightboxSlot.status === 'approved' ? (
                  <button
                    type="button"
                    onClick={() => handleSetSlotStatus(lightboxSlot.id, 'requested')}
                    className="px-3.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Unapprove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      await handleSetSlotStatus(lightboxSlot.id, 'approved');
                    }}
                    className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs rounded-xl cursor-pointer inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Approve</span>
                  </button>
                )}

                {lightboxSlot.status !== 'declined' && lightboxSlot.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleSetSlotStatus(lightboxSlot.id, 'declined')}
                    className="px-3.5 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-bold text-xs rounded-xl cursor-pointer"
                  >
                    Decline
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLightboxSlot(null)}
                  className="px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.1] text-slate-200 font-semibold text-xs rounded-xl border border-white/[0.1] cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
