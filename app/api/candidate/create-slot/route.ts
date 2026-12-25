import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const {
      client_id,
      candidate_name,
      company_name,
      round_type,
      scheduled_date,
      scheduled_time,
      jd_text,
      status,
      round_fee,
      screenshot_path,
      screenshot_verified,
    } = body;

    if (!client_id || !company_name || !scheduled_date || !scheduled_time) {
      return NextResponse.json(
        { success: false, error: 'Missing required slot fields (client_id, company_name, scheduled_date, scheduled_time).' },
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

    const insertPayload: Record<string, unknown> = {
      client_id,
      company_name: String(company_name).trim(),
      round_type: String(round_type || 'Technical Coding L1').trim(),
      scheduled_date,
      scheduled_time,
      jd_text: jd_text || null,
      status: status || 'requested',
      round_fee: round_fee ?? '0',
      screenshot_path: screenshot_path ? String(screenshot_path).trim() : null,
      screenshot_verified: Boolean(screenshot_verified),
    };

    if (candidate_name) {
      insertPayload.candidate_name = String(candidate_name).trim();
    }

    const { data, error } = await supabaseAdmin
      .from('interview_slots')
      .insert([insertPayload])
      .select('*, client:clients(*)')
      .single();

    if (error || !data) {
      console.error('❌ /api/candidate/create-slot insert error:', error?.message);
      return NextResponse.json(
        { success: false, error: error?.message || 'Failed to save interview slot' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, slot: data });
  } catch (err) {
    console.error('❌ Error in /api/candidate/create-slot:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to create slot',
      },
      { status: 500 }
    );
  }
}
