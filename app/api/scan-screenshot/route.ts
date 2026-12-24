import { NextResponse } from 'next/server';
import Tesseract from 'tesseract.js';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

const BUCKET_NAME = 'interview-screenshots';

interface ScanResult {
  company_name: string | null;
  date: string | null;
  time: string | null;
  round_type: string | null;
  detected: boolean;
}

const KNOWN_COMPANIES = [
  'Google', 'Amazon', 'Microsoft', 'Swiggy', 'Zomato', 'PhonePe', 'Paytm',
  'Uber', 'Ola', 'Flipkart', 'Walmart', 'Wells Fargo', 'JPMorgan', 'Morgan Stanley',
  'Goldman Sachs', 'Oracle', 'Salesforce', 'Adobe', 'Atlassian', 'Infosys',
  'TCS', 'Wipro', 'Cognizant', 'Accenture', 'Capgemini', 'HCL', 'Tech Mahindra',
  'Zoho', 'Freshworks', 'Razorpay', 'CRED', 'Zepto', 'Blinkit', 'Groww',
  'Zerodha', 'CoinSwitch', 'Postman', 'InMobi', 'ShareChat', 'Meesho',
  'EPAM', 'Thoughtworks', 'Target', 'Intuit', 'Cisco', 'Qualcomm', 'Intel',
  'NVIDIA', 'AMD', 'ServiceNow', 'Palo Alto Networks', 'CrowdStrike', 'Stripe',
];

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

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
}

function parseOcrFallback(text: string): ScanResult {
  const lower = text.toLowerCase();

  let companyName: string | null = null;
  for (const company of KNOWN_COMPANIES) {
    if (new RegExp(`\\b${company}\\b`, 'i').test(text)) {
      companyName = company;
      break;
    }
  }

  // Date: YYYY-MM-DD or DD MMM YYYY
  let date: string | null = null;
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    date = isoMatch[1];
  } else {
    const monthNames: Record<string, string> = {
      jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
      jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
    };
    const textDate = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s*,?\s*(20\d{2}))?\b/i);
    if (textDate) {
      const day = textDate[1].padStart(2, '0');
      const mon = monthNames[textDate[2].slice(0, 3).toLowerCase()];
      const yr = textDate[3] || String(new Date().getFullYear());
      if (mon) date = `${yr}-${mon}-${day}`;
    }
  }

  // Time: HH:MM AM/PM -> 24h HH:mm
  let time: string | null = null;
  const timeMatch = text.match(/\b(\d{1,2}):(\d{2})\s*(AM|PM)\b/i);
  if (timeMatch) {
    let hrs = parseInt(timeMatch[1], 10);
    const mins = timeMatch[2];
    const mer = timeMatch[3].toUpperCase();
    if (mer === 'PM' && hrs < 12) hrs += 12;
    if (mer === 'AM' && hrs === 12) hrs = 0;
    time = `${String(hrs).padStart(2, '0')}:${mins}`;
  }

  let roundType: string | null = null;
  if (/system\s*design/i.test(lower)) roundType = 'System Design';
  else if (/bar\s*raiser|manager|hr/i.test(lower)) roundType = 'HR / Manager Round';
  else if (/coding|technical|dsa|l1|l2/i.test(lower)) roundType = 'Technical Coding L1';

  const hasInterviewCue =
    /(interview|invitation|scheduled|meet\.google|zoom\.us|teams\.microsoft|coderpad|hackerrank)/i.test(lower);
  const detected = Boolean(hasInterviewCue && (companyName || date || time));

  return {
    company_name: companyName,
    date,
    time,
    round_type: roundType,
    detected,
  };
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
    const ext = mimeType.includes('webp') ? 'webp' : mimeType.includes('png') ? 'png' : 'jpg';

    // 1. Upload compressed screenshot to Supabase Storage (interview-screenshots)
    let screenshotPath: string | null = null;
    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      const storagePath = `slots/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error: uploadErr } = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, buffer, {
          contentType: mimeType,
          upsert: false,
        });

      if (uploadErr) {
        console.error('❌ Supabase Storage upload failed:', uploadErr.message);
      } else {
        screenshotPath = storagePath;
      }
    }

    // 2. Scan with Gemini Vision first, fallback cleanly to Tesseract OCR
    let scanResult: ScanResult | null = null;
    let scanner: 'gemini' | 'ocr' | 'fallback' = 'fallback';

    try {
      scanResult = await scanWithGemini(buffer.toString('base64'), mimeType);
      if (scanResult) scanner = 'gemini';
    } catch (geminiErr) {
      console.warn('⚠️ Gemini Vision scan failed, falling back to OCR:', geminiErr);
    }

    if (!scanResult) {
      try {
        const ocr = await Tesseract.recognize(buffer, 'eng');
        scanResult = parseOcrFallback(ocr.data.text || '');
        scanner = 'ocr';
      } catch (ocrErr) {
        console.warn('⚠️ OCR fallback failed:', ocrErr);
        scanResult = {
          company_name: null,
          date: null,
          time: null,
          round_type: null,
          detected: false,
        };
      }
    }

    return NextResponse.json({
      success: true,
      screenshot_path: screenshotPath,
      scanner,
      ...scanResult,
    });
  } catch (err) {
    console.error('❌ Error in /api/scan-screenshot:', err);
    return NextResponse.json({
      success: true,
      screenshot_path: null,
      scanner: 'fallback',
      company_name: null,
      date: null,
      time: null,
      round_type: null,
      detected: false,
    });
  }
}
