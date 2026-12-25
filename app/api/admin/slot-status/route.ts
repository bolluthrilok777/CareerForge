import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const ALLOWED_STATUSES = new Set(['requested', 'approved', 'rescheduled', 'cancelled']);

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    const rawStatus = typeof body?.status === 'string' ? body.status.trim() : '';
    const dbStatus = rawStatus === 'declined' ? 'cancelled' : rawStatus;

    if (!slotId || !ALLOWED_STATUSES.has(dbStatus)) {
      return NextResponse.json(
        { success: false, error: 'Invalid slotId or status' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Supabase admin client not configured' },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from('interview_slots')
      .update({ status: dbStatus })
      .eq('id', slotId)
      .select('*, client:clients(*)')
      .single();

    if (error) {
      console.error('❌ /api/admin/slot-status error:', error.message);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, slot: data, status: dbStatus });
  } catch (err) {
    console.error('❌ Error in /api/admin/slot-status:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to update status',
      },
      { status: 500 }
    );
  }
}
