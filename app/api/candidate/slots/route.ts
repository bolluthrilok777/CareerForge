import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export async function GET(request: NextRequest) {
  try {
    const clientId = request.nextUrl.searchParams.get('clientId')?.trim();

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Supabase admin client not configured' },
        { status: 500 }
      );
    }

    const { data: slotsData, error: slotsErr } = await supabaseAdmin
      .from('interview_slots')
      .select('*, client:clients(id, full_name, tech_stack)')
      .order('created_at', { ascending: false });

    if (slotsErr) {
      console.error('❌ /api/candidate/slots error:', slotsErr.message);
      return NextResponse.json({ success: false, error: slotsErr.message }, { status: 500 });
    }

    let clientData = null;
    if (clientId) {
      const { data: cData } = await supabaseAdmin
        .from('clients')
        .select('*')
        .eq('id', clientId)
        .single();
      clientData = cData || null;
    }

    return NextResponse.json(
      {
        success: true,
        slots: slotsData || [],
        client: clientData,
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      }
    );
  } catch (err: unknown) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'digest' in err &&
      typeof (err as { digest?: unknown }).digest === 'string' &&
      (err as { digest: string }).digest.startsWith('NEXT_')
    ) {
      throw err;
    }
    console.error('❌ Error in /api/candidate/slots:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load slots' },
      { status: 500 }
    );
  }
}
