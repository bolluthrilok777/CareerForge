import { NextResponse } from 'next/server';

interface ScanResult {
  company_name: string | null;
  date: string | null;
  time: string | null;
  round_type: string | null;
  detected: boolean;
}

async function scanWithGemini(base64Data: string, mimeType: string): Promise<ScanResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `Extract interview schedule details from this screenshot (phone screenshot, WhatsApp chat, SMS, Gmail/Outlook email, or calendar invite).
Return ONLY valid JSON matching this exact schema:
{
  "company_name": string | null,
  "date": string | null,
  "time": string | null,
  "round_type": string | null,
  "detected": boolean
}
Rules:
- "date" MUST be formatted as "YYYY-MM-DD" if found (infer current/upcoming year if omitted), otherwise null.
- "time" MUST be formatted as 24-hour "HH:mm" (e.g., "14:30" for 2:30 PM) if found, otherwise null.
- "round_type" should be concise (e.g., "Technical Coding L1", "System Design", "HR / Manager Round", "Bar Raiser"), or null if unclear.
- Set "detected" to true ONLY if at least 2 of (company_name, date, time) are clearly present or this is clearly an interview schedule/invite.`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: mimeType || 'image/jpeg',
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
          thinkingConfig: {
            thinkingBudget: 0,
          },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn('⚠️ Gemini Vision API non-OK response:', res.status, errText.slice(0, 300));
      return null;
    }

    const json = await res.json().catch(() => null);
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') return null;

    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as Partial<ScanResult>;

    const validDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
        ? parsed.date.trim()
        : null;
    const validTime =
      typeof parsed.time === 'string' && /^\d{2}:\d{2}$/.test(parsed.time.trim())
        ? parsed.time.trim()
        : null;

    const companyName =
      typeof parsed.company_name === 'string' && parsed.company_name.trim()
        ? parsed.company_name.trim()
        : null;
    const roundType =
      typeof parsed.round_type === 'string' && parsed.round_type.trim()
        ? parsed.round_type.trim()
        : null;

    const hasEnough = Boolean(parsed.detected) && Boolean(companyName || validDate || validTime);

    return {
      company_name: companyName,
      date: validDate,
      time: validTime,
      round_type: roundType,
      detected: hasEnough,
    };
  } finally {
    clearTimeout(timeoutId);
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

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || 'image/jpeg';

    let scanResult: ScanResult | null = null;
    let scanner: 'gemini' | 'fallback' = 'fallback';

    try {
      scanResult = await scanWithGemini(buffer.toString('base64'), mimeType);
      if (scanResult) scanner = 'gemini';
    } catch (geminiErr) {
      console.warn('⚠️ Gemini Vision scan failed or timed out:', geminiErr);
    }

    if (!scanResult) {
      scanResult = {
        company_name: null,
        date: null,
        time: null,
        round_type: null,
        detected: false,
      };
    }

    return NextResponse.json({
      success: true,
      scanner,
      ...scanResult,
    });
  } catch (err) {
    console.error('❌ Error in /api/scan-screenshot:', err);
    return NextResponse.json({
      success: true,
      scanner: 'fallback',
      company_name: null,
      date: null,
      time: null,
      round_type: null,
      detected: false,
    });
  }
}
