import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const slotId = typeof body?.slotId === 'string' ? body.slotId.trim() : '';
    const verified = Boolean(body?.verified);

    if (!slotId) {
      return NextResponse.json(
        { success: false, error: 'Missing slotId' },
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
      .update({ screenshot_verified: verified })
      .eq('id', slotId)
      .select('id, screenshot_verified')
      .single();

    if (error) {
      console.error('❌ /api/admin/toggle-verified error:', error.message);
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      slotId: data?.id || slotId,
      screenshot_verified: data?.screenshot_verified ?? verified,
    });
  } catch (err) {
    console.error('❌ Error in /api/admin/toggle-verified:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to toggle verification',
      },
      { status: 500 }
    );
  }
}
