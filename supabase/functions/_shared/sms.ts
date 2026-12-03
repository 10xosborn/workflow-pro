// SMS providers, for sign-in codes (send-sms) and critical notices (notify-dispatch) alike (PLAN.md
// section 7, OPEN-4): Arkesel first. Hubtel, the planned fallback, joins this list once Kraphtsmen
// has a Hubtel account. Each caller sets how long a call may take: send-sms answers Auth in time
// whatever the provider does, and lets a slow text finish after (send-sms/handler.ts).
export type SendResult = { ok: true; messageId?: string } | { ok: false; reason: string };

export type SmsProvider = {
  name: string;
  /** `to` is E.164, with its plus sign. */
  send: (to: string, text: string) => Promise<SendResult>;
};

export const providerTimeoutMs = 2500;

export type ArkeselOptions = {
  apiKey: string;
  /** The registered sender ID, at most 11 characters. */
  senderId: string;
  /** Arkesel's sandbox logs the message without sending or charging it: for dev. */
  sandbox: boolean;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

// Arkesel's SMS API v2 (developers.arkesel.com): the key in the `api-key` header, numbers as
// digits without the plus, and `status: "success"` with an id per recipient when it accepts.
export function arkesel({ apiKey, senderId, sandbox, fetch: send = fetch, timeoutMs = providerTimeoutMs }: ArkeselOptions): SmsProvider {
  return {
    name: 'arkesel',
    async send(to, text) {
      try {
        const response = await send('https://sms.arkesel.com/api/v2/sms/send', {
          method: 'POST',
          headers: { 'api-key': apiKey, 'content-type': 'application/json' },
          body: JSON.stringify({ sender: senderId, message: text, recipients: [to.replace(/^\+/, '')], ...(sandbox ? { sandbox: true } : {}) }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        const body = await response.json().catch(() => null);
        if (response.ok && body?.status === 'success') {
          const data = body.data;
          const messageId = Array.isArray(data) ? data.find((item: { id?: unknown }) => typeof item?.id === 'string')?.id : data?.id;
          return { ok: true, messageId: typeof messageId === 'string' ? messageId : undefined };
        }
        return { ok: false, reason: `http_${response.status}` };
      } catch (error) {
        return { ok: false, reason: error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network' };
      }
    },
  };
}
