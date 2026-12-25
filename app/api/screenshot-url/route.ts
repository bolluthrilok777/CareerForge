import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const BUCKET_NAME = 'interview-screenshots';

export async function GET(request: NextRequest) {
  try {
    const path = request.nextUrl.searchParams.get('path')?.trim();

    if (!path) {
      return NextResponse.json({ success: false, error: 'Missing path parameter' }, { status: 400 });
    }

    // 1. Google Drive private storage (drive:<fileId>)
    if (path.startsWith('drive:')) {
      const fileId = path.slice('drive:'.length).trim();
      const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL?.trim();
      const secret = process.env.GOOGLE_DRIVE_SECRET?.trim();

      if (!webhookUrl || !secret || !fileId) {
        return NextResponse.json(
          { success: false, error: 'Google Drive storage not configured or invalid fileId' },
          { status: 500 }
        );
      }

      const fetchUrl = `${webhookUrl}?secret=${encodeURIComponent(secret)}&fileId=${encodeURIComponent(fileId)}`;
      const driveRes = await fetch(fetchUrl, { method: 'GET', redirect: 'follow' });
      const contentType = driveRes.headers.get('content-type') || '';

      if (!driveRes.ok) {
        const errText = await driveRes.text().catch(() => '');
        console.error('❌ Drive fetch error:', driveRes.status, errText.slice(0, 300));
        return NextResponse.json(
          { success: false, error: `Drive fetch failed (HTTP ${driveRes.status})` },
          { status: 502 }
        );
      }

      if (contentType.startsWith('image/')) {
        const bytes = await driveRes.arrayBuffer();
        return new NextResponse(bytes, {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Cache-Control': 'private, max-age=3600',
          },
        });
      }

      const rawText = await driveRes.text();
      let json: Record<string, unknown> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        console.error('❌ Non-JSON Drive fetch response:', rawText.slice(0, 300));
        return NextResponse.json({ success: false, error: 'Invalid Drive response' }, { status: 502 });
      }

      const base64Str = (json.base64 || json.data) as string | undefined;
      if (!base64Str || json.success === false) {
        return NextResponse.json(
          { success: false, error: (json.error as string) || 'Image data missing from Drive' },
          { status: 404 }
        );
      }

      const cleanBase64 = base64Str.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const imgBuffer = Buffer.from(cleanBase64, 'base64');
      const imgMime = (json.mimeType as string) || 'image/jpeg';

      return new NextResponse(imgBuffer, {
        status: 200,
        headers: {
          'Content-Type': imgMime,
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    // 2. Supabase Storage path (supports both "supabase:<path>" and legacy plain "<path>")
    const storagePath = path.startsWith('supabase:') ? path.slice('supabase:'.length).trim() : path;
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json(
        { success: false, error: 'Supabase admin client not configured' },
        { status: 500 }
      );
    }

    const { data, error } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUrl(storagePath, 3600);

    if (error || !data?.signedUrl) {
      console.error('❌ Failed to generate signed screenshot URL:', error?.message);
      return NextResponse.json(
        { success: false, error: error?.message || 'Could not generate signed URL' },
        { status: 404 }
      );
    }

    return NextResponse.redirect(data.signedUrl);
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
