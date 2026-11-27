// WhatsApp Business Cloud API (official Meta integration). Only active when
// WHATSAPP_TOKEN, WHATSAPP_PHONE_ID and WHATSAPP_TEMPLATE are all set.
// Business-initiated messages must use a pre-approved template whose body has
// two variables: {{1}} = subject, {{2}} = message.
function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_TEMPLATE);
}

async function sendWhatsApp({ to, subject, message }) {
  const digits = String(to).replace(/\D/g, '');
  if (digits.length < 10) throw new Error('Invalid phone number');
  const res = await fetch(`https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: digits,
      type: 'template',
      template: {
        name: process.env.WHATSAPP_TEMPLATE,
        language: { code: process.env.WHATSAPP_LANG || 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: String(subject).slice(0, 100) },
              { type: 'text', text: String(message).slice(0, 500) },
            ],
          },
        ],
      },
    }),
  });
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}`);
}

module.exports = { sendWhatsApp, whatsappConfigured };
