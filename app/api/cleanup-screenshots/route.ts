import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const BUCKET_NAME = 'interview-screenshots';

async function runCleanup() {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return NextResponse.json(
      { success: false, error: 'Supabase admin client not configured' },
      { status: 500 }
    );
  }

  const nowIso = new Date().toISOString();

  const { data: expiredRows, error: queryErr } = await supabaseAdmin
    .from('interview_slots')
    .select('id, screenshot_path')
    .not('screenshot_path', 'is', null)
    .lt('screenshot_expires_at', nowIso);

  if (queryErr) {
    console.error('❌ Cleanup query error:', queryErr.message);
    return NextResponse.json({ success: false, error: queryErr.message }, { status: 500 });
  }

  if (!expiredRows || expiredRows.length === 0) {
    return NextResponse.json({ success: true, deletedCount: 0 });
  }

  const pathsToDelete = expiredRows
    .map((row) => row.screenshot_path)
    .filter((p): p is string => Boolean(p));

  if (pathsToDelete.length > 0) {
    const { error: storageErr } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .remove(pathsToDelete);

    if (storageErr) {
      console.error('❌ Storage cleanup error:', storageErr.message);
    }
  }

  const idsToClear = expiredRows.map((row) => row.id);
  const { error: updateErr } = await supabaseAdmin
    .from('interview_slots')
    .update({ screenshot_path: null })
    .in('id', idsToClear);

  if (updateErr) {
    console.error('❌ DB screenshot_path clear error:', updateErr.message);
    return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    deletedCount: pathsToDelete.length,
    clearedRowIds: idsToClear.length,
  });
}

export async function GET() {
  try {
    return await runCleanup();
  } catch (err) {
    console.error('❌ Error in GET /api/cleanup-screenshots:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Cleanup failed' },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    return await runCleanup();
  } catch (err) {
    console.error('❌ Error in POST /api/cleanup-screenshots:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Cleanup failed' },
      { status: 500 }
    );
  }
}
