import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const BUCKET_NAME = 'interview-screenshots';

export async function GET(request: NextRequest) {
  try {
    const path = request.nextUrl.searchParams.get('path')?.trim();

    if (!path) {
      return NextResponse.json({ success: false, error: 'Missing path parameter' }, { status: 400 });
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Supabase admin client not configured' },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(path, 3600);

    if (error || !data?.signedUrl) {
      console.error('❌ Failed to generate signed screenshot URL:', error?.message);
      return NextResponse.json(
        { success: false, error: error?.message || 'Could not generate signed URL' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, url: data.signedUrl });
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
    console.error('❌ Error in /api/screenshot-url:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
