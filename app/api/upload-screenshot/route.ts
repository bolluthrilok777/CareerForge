import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const webhookUrl = process.env.GOOGLE_DRIVE_WEBHOOK_URL?.trim();
    const secret = process.env.GOOGLE_DRIVE_SECRET?.trim();

    if (!webhookUrl || !secret) {
      console.error('❌ /api/upload-screenshot: GOOGLE_DRIVE_WEBHOOK_URL or GOOGLE_DRIVE_SECRET is missing');
      return NextResponse.json(
        {
          success: false,
          error: 'Google Drive storage is not configured (missing GOOGLE_DRIVE_WEBHOOK_URL or GOOGLE_DRIVE_SECRET).',
        },
        { status: 500 }
      );
    }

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
    const base64 = Buffer.from(arrayBuffer).toString('base64');
    const mimeType = file.type || 'image/jpeg';
    const filename =
      customFilename ||
      file.name ||
      `${new Date().toISOString().slice(0, 10)}_interview_screenshot.jpg`;

    const res = await fetch(`${webhookUrl}?secret=${encodeURIComponent(secret)}`, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret,
        filename,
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
      console.error('❌ /api/upload-screenshot: Non-JSON Drive webhook response:', res.status, rawText.slice(0, 300));
      return NextResponse.json(
        { success: false, error: `Invalid response from Drive webhook (HTTP ${res.status})` },
        { status: 502 }
      );
    }

    const fileId = (json.fileId || json.id) as string | undefined;
    if (!res.ok || json.success === false || !fileId) {
      console.error('❌ /api/upload-screenshot: Drive upload failed:', res.status, json);
      return NextResponse.json(
        {
          success: false,
          error: (json.error as string) || `Drive upload failed (HTTP ${res.status})`,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      screenshot_path: `drive:${fileId}`,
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
