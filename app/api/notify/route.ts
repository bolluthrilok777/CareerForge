import { NextResponse } from 'next/server';

interface ChannelResult {
  ok: boolean;
  skipped?: boolean;
  messageId?: string | number;
  status?: number;
  error?: unknown;
}

async function sendWhatsAppAlert(messageText: string, eventType: string): Promise<ChannelResult> {
  const token = process.env.META_WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.META_PHONE_NUMBER_ID?.trim();
  const adminPhoneNumber = process.env.ADMIN_PHONE_NUMBER?.trim().replace(/\D/g, '');

  if (!token || !phoneNumberId || !adminPhoneNumber) {
    console.warn('⚠️ Meta WhatsApp Cloud API configuration is incomplete:', {
      hasToken: Boolean(token),
      hasPhoneNumberId: Boolean(phoneNumberId),
      hasAdminPhoneNumber: Boolean(adminPhoneNumber),
    });
    return { ok: false, skipped: true, error: 'Meta WhatsApp credentials incomplete' };
  }

  const endpoint = `https://graph.facebook.com/v20.0/${phoneNumberId}/messages`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: adminPhoneNumber,
      type: 'text',
      text: {
        preview_url: false,
        body: messageText,
      },
    }),
  });

  const rawText = await res.text();
  let responseData: Record<string, unknown> = {};
  try {
    responseData = rawText ? JSON.parse(rawText) : {};
  } catch {
    responseData = { raw: rawText };
  }

  if (!res.ok) {
    console.error('❌ Meta WhatsApp Cloud API error:', {
      type: eventType,
      httpStatus: res.status,
      phoneNumberId,
      adminPhoneNumber,
      error: responseData,
    });
    return { ok: false, status: res.status, error: responseData };
  }

  const messages = Array.isArray(responseData?.messages) ? responseData.messages : [];
  const messageId = (messages[0] as { id?: string } | undefined)?.id;

  if (!messageId) {
    console.error('❌ Meta WhatsApp Cloud API returned 200 without message ID:', {
      type: eventType,
      responseData,
    });
    return { ok: false, status: res.status, error: 'Missing message ID in Meta response' };
  }

  return { ok: true, status: res.status, messageId };
}

async function sendTelegramAlert(messageText: string, eventType: string): Promise<ChannelResult> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!botToken || !chatId) {
    console.warn('⚠️ Telegram Bot configuration is incomplete:', {
      hasBotToken: Boolean(botToken),
      hasChatId: Boolean(chatId),
    });
    return { ok: false, skipped: true, error: 'Telegram credentials incomplete' };
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text: messageText,
      disable_web_page_preview: true,
    }),
  });

  const rawText = await res.text();
  let responseData: Record<string, unknown> = {};
  try {
    responseData = rawText ? JSON.parse(rawText) : {};
  } catch {
    responseData = { raw: rawText };
  }

  if (!res.ok || responseData?.ok !== true) {
    console.error('❌ Telegram Bot API error:', {
      type: eventType,
      httpStatus: res.status,
      chatId,
      error: responseData,
    });
    return { ok: false, status: res.status, error: responseData };
  }

  const resultObj = responseData?.result as { message_id?: number } | undefined;
  return { ok: true, status: res.status, messageId: resultObj?.message_id };
}

export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => ({}));
    const { type, data = {} } = payload;
    const eventType = type || 'general';

    // Build message text based on alert type
    let messageText = '';

    if (type === 'new_lead') {
      const rawPhone = String(data.whatsapp_number || '').replace(/\D/g, '');
      const cleanPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
      const targetLpa = data.target_ctc_lpa || data.target_ctc || 'Not specified';
      const targetStr = String(targetLpa).toLowerCase().includes('lpa')
        ? targetLpa
        : `${targetLpa} LPA`;

      messageText = `⚡ *NEW STRATEGY CALL BOOKED!*
*Name:* ${data.full_name || 'Candidate'}
*Stack:* ${data.tech_stack || 'General Engineering'}
*Target:* ${targetStr}
*Slot:* ${data.booking_date || 'Date TBD'} at ${data.booking_time || 'Time TBD'}
*Chat:* https://wa.me/${cleanPhone}`;
    } else if (type === 'emergency_booking') {
      const rawFee = String(data.round_fee || '3,000').replace(/^₹\s*/, '').trim();
      const candName = data.name || data.candidate_name || data.full_name || 'Candidate';
      const candPhone = data.phone || data.whatsapp_number || 'N/A';
      const company = data.company_name || 'Urgent Interview';
      const round = data.round_type || 'Technical Round';
      const date = data.date || data.scheduled_date || 'Today';
      const time = data.time || data.scheduled_time || 'Immediate';

      messageText = `🚨 *EMERGENCY PER-ROUND BOOKED!*
*Candidate:* ${candName} (${candPhone})
*Company:* ${company} - ${round}
*Fee:* ₹${rawFee}
*Slot:* ${date} at ${time}
👉 Check Admin: /admin`;
    } else if (type === 'client_slot_request') {
      const clientName = data.client_name || data.candidate_name || data.name || 'Enrolled Candidate';
      const company = data.company_name || 'Interview';
      const round = data.round_type || 'Interview Round';
      const date = data.date || data.scheduled_date || 'TBD';
      const time = data.time || data.scheduled_time || 'TBD';

      messageText = `🎯 *CLIENT INTERVIEW REQUEST!*
*Client:* ${clientName}
*Company:* ${company} - ${round}
*Slot:* ${date} at ${time}`;
    } else if (type === 'client_slot_rescheduled') {
      const clientName = data.client_name || data.candidate_name || data.name || 'Enrolled Candidate';
      const company = data.company_name || 'Interview';
      const round = data.round_type || 'Interview Round';
      const date = data.date || data.scheduled_date || 'TBD';
      const time = data.time || data.scheduled_time || 'TBD';

      messageText = `🔄 *INTERVIEW SLOT RESCHEDULED!*
*Candidate:* ${clientName}
*Company:* ${company} - ${round}
*New Slot:* ${date} at ${time}
*Status:* Pending Admin Approval
👉 Review in Admin Center: /admin`;
    } else if (data.message || data.body || payload.message || payload.body) {
      messageText = data.message || data.body || payload.message || payload.body;
    } else {
      messageText = `🔔 *CAREERFORGE ALERT*\nNew operational event received (${eventType}).`;
    }

    const [whatsappSettled, telegramSettled] = await Promise.allSettled([
      sendWhatsAppAlert(messageText, eventType),
      sendTelegramAlert(messageText, eventType),
    ]);

    const whatsapp: ChannelResult =
      whatsappSettled.status === 'fulfilled'
        ? whatsappSettled.value
        : {
            ok: false,
            error:
              whatsappSettled.reason instanceof Error
                ? whatsappSettled.reason.message
                : String(whatsappSettled.reason),
          };

    const telegram: ChannelResult =
      telegramSettled.status === 'fulfilled'
        ? telegramSettled.value
        : {
            ok: false,
            error:
              telegramSettled.reason instanceof Error
                ? telegramSettled.reason.message
                : String(telegramSettled.reason),
          };

    if (!whatsapp.ok && !whatsapp.skipped) {
      console.error('❌ WhatsApp dispatch failed:', whatsapp.error);
    }
    if (!telegram.ok && !telegram.skipped) {
      console.error('❌ Telegram dispatch failed:', telegram.error);
    }

    const anySucceeded = whatsapp.ok || telegram.ok;

    return NextResponse.json(
      {
        success: anySucceeded,
        messageId: whatsapp.messageId ?? telegram.messageId,
        channels: {
          whatsapp,
          telegram,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    // Non-blocking catch to protect frontend user flow
    console.error('❌ Error dispatching notification (non-blocking):', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown notification error',
      },
      { status: 200 }
    );
  }
}

// Optional health check / debug endpoint
export async function GET() {
  const hasToken = Boolean(process.env.META_WHATSAPP_TOKEN?.trim());
  const phoneNumberId = process.env.META_PHONE_NUMBER_ID?.trim() || 'Not set';
  const adminPhoneNumber = process.env.ADMIN_PHONE_NUMBER?.trim() || 'Not set';
  const hasTelegramToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const hasTelegramChatId = Boolean(process.env.TELEGRAM_CHAT_ID?.trim());

  return NextResponse.json({
    status: 'online',
    service: 'CareerForge Notification Service (WhatsApp + Telegram)',
    whatsappConfigured: hasToken && phoneNumberId !== 'Not set' && adminPhoneNumber !== 'Not set',
    telegramConfigured: hasTelegramToken && hasTelegramChatId,
    phone_number_id: phoneNumberId,
    admin_phone_number: adminPhoneNumber,
  });
}
