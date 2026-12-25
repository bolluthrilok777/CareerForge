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

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No screenshot file provided' },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      console.error('❌ /api/upload-screenshot: Supabase admin client not configured');
      return NextResponse.json(
        { success: false, error: 'Supabase admin client not configured (missing service role key)' },
        { status: 500 }
      );
    }

    await ensureBucketExists(supabaseAdmin);

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || 'image/jpeg';
    const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';
    const storagePath = `slots/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadErr) {
      console.error('❌ /api/upload-screenshot Storage upload failed:', uploadErr.message);
      return NextResponse.json(
        { success: false, error: uploadErr.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      screenshot_path: storagePath,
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
