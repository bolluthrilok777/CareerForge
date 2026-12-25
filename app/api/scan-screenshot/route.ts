import { NextResponse } from 'next/server';

interface GeminiRawExtraction {
  company_name?: string | null;
  role?: string | null;
  date?: string | null;
  time?: string | null;
  round_type?: string | null;
  is_interview_invite?: boolean;
}

interface ScanResponse {
  success: boolean;
  scanner: 'gemini' | 'fallback';
  reason: string;
  company_name: string | null;
  role: string | null;
  date: string | null;
  time: string | null;
  round_type: string | null;
  is_interview_invite: boolean;
  detected: boolean;
}

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

async function scanWithGemini(base64Data: string, mimeType: string): Promise<ScanResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('❌ /api/scan-screenshot: GEMINI_API_KEY is missing');
    return {
      success: true,
      scanner: 'fallback',
      reason: 'missing_api_key',
      company_name: null,
      role: null,
      date: null,
      time: null,
      round_type: null,
      is_interview_invite: false,
      detected: false,
    };
  }

  const cleanBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const prompt = `Extract interview schedule details from this screenshot (Gmail, Google Calendar, Outlook, WhatsApp, SMS, Intervue, Teams, or Zoom invite).
Return ONLY strict JSON with these exact keys:
{
  "company_name": string | null,
  "role": string | null,
  "date": string | null,
  "time": string | null,
  "round_type": string | null,
  "is_interview_invite": boolean
}
Rules:
- "company_name": Hiring company name (e.g. "Altimetrik", "Swiggy", "Google"), or null if not visible.
- "role": Job title/role if visible (e.g. "Angular Developer", "SDE-2"), or null.
- "date": Start date formatted strictly as "YYYY-MM-DD" (e.g. "2026-06-18"), or null.
- "time": Start time formatted strictly as 24-hour "HH:mm" (e.g. "16:00" for 4pm / 4:00 PM), or null.
- "round_type": Concise round name if mentioned (e.g. "Technical Coding L1", "System Design", "HR / Manager Round"), or null if not mentioned.
- "is_interview_invite": true if this image shows an interview schedule, recruiter invite, calendar event, or meeting link for an interview (even if the date is in the past), else false.`;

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
                  data: cleanBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`❌ Gemini Vision HTTP ${res.status}:`, errText.slice(0, 400));
      return {
        success: true,
        scanner: 'fallback',
        reason: `gemini_http_${res.status}`,
        company_name: null,
        role: null,
        date: null,
        time: null,
        round_type: null,
        is_interview_invite: false,
        detected: false,
      };
    }

    const json = await res.json().catch(() => null);
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText || typeof rawText !== 'string') {
      console.error('❌ Gemini returned empty candidate text:', JSON.stringify(json).slice(0, 300));
      return {
        success: true,
        scanner: 'fallback',
        reason: 'empty_gemini_response',
        company_name: null,
        role: null,
        date: null,
        time: null,
        round_type: null,
        is_interview_invite: false,
        detected: false,
      };
    }

    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    let parsed: GeminiRawExtraction;
    try {
      parsed = JSON.parse(cleaned) as GeminiRawExtraction;
    } catch (parseErr) {
      console.error('❌ Gemini JSON parse error:', parseErr, 'raw:', cleaned.slice(0, 200));
      return {
        success: true,
        scanner: 'fallback',
        reason: 'invalid_json_response',
        company_name: null,
        role: null,
        date: null,
        time: null,
        round_type: null,
        is_interview_invite: false,
        detected: false,
      };
    }

    const companyName =
      typeof parsed.company_name === 'string' && parsed.company_name.trim()
        ? parsed.company_name.trim()
        : null;
    const role =
      typeof parsed.role === 'string' && parsed.role.trim()
        ? parsed.role.trim()
        : null;
    const validDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
        ? parsed.date.trim()
        : null;
    const validTime =
      typeof parsed.time === 'string' && /^\d{2}:\d{2}$/.test(parsed.time.trim())
        ? parsed.time.trim()
        : null;
    const roundType =
      typeof parsed.round_type === 'string' && parsed.round_type.trim()
        ? parsed.round_type.trim()
        : null;
    const isInterviewInvite = Boolean(parsed.is_interview_invite);

    const extractedCoreCount = [companyName, validDate, validTime].filter(Boolean).length;
    const detected = isInterviewInvite && extractedCoreCount >= 2;

    return {
      success: true,
      scanner: 'gemini',
      reason: detected
        ? 'ok'
        : isInterviewInvite
        ? 'insufficient_fields_extracted'
        : 'not_interview_screenshot',
      company_name: companyName,
      role,
      date: validDate,
      time: validTime,
      round_type: roundType,
      is_interview_invite: isInterviewInvite,
      detected,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.error('❌ Gemini Vision request error:', err);
    return {
      success: true,
      scanner: 'fallback',
      reason: isAbort ? 'gemini_timeout' : 'gemini_network_error',
      company_name: null,
      role: null,
      date: null,
      time: null,
      round_type: null,
      is_interview_invite: false,
      detected: false,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get('content-type') || '';
    let base64Data = '';
    let mimeType = 'image/jpeg';

    if (contentType.includes('application/json')) {
      const body = await request.json().catch(() => ({}));
      const rawImage = typeof body?.image === 'string' ? body.image : '';
      const dataUrlMatch = rawImage.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1];
        base64Data = dataUrlMatch[2];
      } else {
        base64Data = rawImage;
        if (typeof body?.mimeType === 'string' && body.mimeType) mimeType = body.mimeType;
      }
    } else {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) {
        return NextResponse.json(
          { success: false, reason: 'missing_file', error: 'No screenshot file provided' },
          { status: 400 }
        );
      }
      const arrayBuffer = await file.arrayBuffer();
      base64Data = Buffer.from(arrayBuffer).toString('base64');
      mimeType = file.type || 'image/jpeg';
    }

    if (!base64Data) {
      return NextResponse.json(
        { success: false, reason: 'empty_image', error: 'Empty screenshot payload' },
        { status: 400 }
      );
    }

    const result = await scanWithGemini(base64Data, mimeType);
    return NextResponse.json(result);
  } catch (err) {
    console.error('❌ Error in /api/scan-screenshot:', err);
    return NextResponse.json({
      success: true,
      scanner: 'fallback',
      reason: 'unexpected_server_error',
      company_name: null,
      role: null,
      date: null,
      time: null,
      round_type: null,
      is_interview_invite: false,
      detected: false,
    });
  }
}
