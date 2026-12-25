import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const BUCKET_NAME = 'interview-screenshots';

async function ensureBucketExists(supabaseAdmin: NonNullable<ReturnType<typeof getSupabaseAdmin>>) {
  const { data: existing, error: getErr } = await supabaseAdmin.storage.getBucket(BUCKET_NAME);
  if (existing && !getErr) return;

  const { error: createErr } = await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
    public: false,
  });

  if (createErr && !/already exists/i.test(createErr.message)) {
    throw new Error(`Failed to create bucket "${BUCKET_NAME}": ${createErr.message}`);
  }
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const customFilename = (formData.get('filename') as string | null)?.trim();

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No screenshot file provided' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const base64 = buffer.toString('base64');
    const mimeType = file.type || 'image/jpeg';
    const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';
    const filename =
      customFilename ||
      file.name ||
      `${new Date().toISOString().slice(0, 10)}_interview_screenshot.${ext}`;

    // 1. Try Google Drive Webhook first
    const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL?.trim();
    const secret = process.env.GOOGLE_DRIVE_SECRET?.trim();
    let driveErrorMsg: string | null = null;

    if (webhookUrl && secret) {
      try {
        const res = await fetch(webhookUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            secret,
            filename,
            fileName: filename,
            name: filename,
            mimeType,
            base64,
            data: base64,
          }),
        });

        const rawText = await res.text();
        let json: Record<string, unknown> = {};
        try {
          json = rawText ? JSON.parse(rawText) : {};
        } catch {
          driveErrorMsg = `Drive returned non-JSON (HTTP ${res.status}): ${rawText.slice(0, 120)}`;
        }

        const fileId = (json.fileId || json.id) as string | undefined;
        if (!driveErrorMsg && res.ok && json.success !== false && fileId) {
          return NextResponse.json({
            success: true,
            screenshot_path: `drive:${fileId}`,
            storage: 'google_drive',
          });
        }

        if (!driveErrorMsg) {
          driveErrorMsg = `Drive HTTP ${res.status}: ${JSON.stringify(json)}`;
        }
      } catch (driveErr) {
        driveErrorMsg =
          driveErr instanceof Error ? driveErr.message : 'Google Drive webhook request failed';
      }
    } else {
      driveErrorMsg = 'GOOGLE_DRIVE_WEBHOOK_URL or GOOGLE_DRIVE_SECRET not configured';
    }

    console.warn('⚠️ Google Drive upload failed, falling back to Supabase Storage:', driveErrorMsg);

    // 2. Zero-blocking Safety Fallback: Upload to private Supabase Storage bucket
    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      console.error('❌ Supabase fallback unavailable (missing service role key)');
      return NextResponse.json(
        {
          success: false,
          error: `Drive failed (${driveErrorMsg}) and Supabase fallback is not configured.`,
        },
        { status: 500 }
      );
    }

    await ensureBucketExists(supabaseAdmin);
    const storagePath = `slots/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadErr) {
      console.error('❌ Supabase Storage fallback failed:', uploadErr.message);
      return NextResponse.json(
        {
          success: false,
          error: `Drive failed (${driveErrorMsg}); Supabase fallback failed (${uploadErr.message})`,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      screenshot_path: `supabase:${storagePath}`,
      storage: 'supabase_fallback',
      driveError: driveErrorMsg,
    });
  } catch (err) {
    console.error('❌ Error in /api/upload-screenshot:', err);
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Screenshot upload failed',
      },
      { status: 500 }
    );
  }
}
