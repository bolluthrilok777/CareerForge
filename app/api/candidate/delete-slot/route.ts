import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    const candidateId = typeof body?.candidateId === 'string' ? body.candidateId.trim() : '';

    if (!slotId || !candidateId) {
      return NextResponse.json(
        { success: false, error: 'Missing slotId or candidateId' },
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

    const { data: slot, error: fetchErr } = await supabaseAdmin
      .from('interview_slots')
      .select('id, client_id, status')
      .eq('id', slotId)
      .single();

    if (fetchErr || !slot) {
      return NextResponse.json(
        { success: false, error: 'Interview slot not found' },
        { status: 404 }
      );
    }

    if (slot.client_id !== candidateId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: slot does not belong to candidate' },
        { status: 403 }
      );
    }

    if (slot.status === 'approved') {
      return NextResponse.json(
        { success: false, error: 'Cannot delete an interview slot already approved by Admin' },
        { status: 403 }
      );
    }

    const { error: deleteErr } = await supabaseAdmin
      .from('interview_slots')
      .delete()
      .eq('id', slotId)
      .eq('client_id', candidateId);

    if (deleteErr) {
      console.error('❌ /api/candidate/delete-slot delete error:', deleteErr.message);
      return NextResponse.json(
        { success: false, error: deleteErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, deletedId: slotId });
  } catch (err) {
    console.error('❌ Error in /api/candidate/delete-slot:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to delete slot',
      },
      { status: 500 }
    );
  }
}
