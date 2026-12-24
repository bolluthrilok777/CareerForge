/**
 * Client-side non-blocking trigger for Meta WhatsApp Cloud API notifications
 */
export function triggerWhatsAppAlert(
  type: 'new_lead' | 'emergency_booking' | 'client_slot_request' | 'client_slot_rescheduled',
  data: Record<string, unknown>
) {
  try {
    void fetch('/api/notify', {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ type, data }),
    })
      .then(async (res) => {
        const resData = await res.json().catch(() => null);
        if (!res.ok || !resData?.success) {
          console.error('WhatsApp alert failed:', {
            type,
            status: res.status,
            response: resData,
          });
        }
      })
      .catch((err) => {
        console.error('WhatsApp alert request failed:', { type, error: err });
      });
  } catch (err) {
    console.error('WhatsApp alert trigger failed:', { type, error: err });
  }
}
