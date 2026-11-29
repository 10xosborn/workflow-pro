// Push notices through Expo's push service (PLAN.md sections 7 and 11). Android delivery needs the
// app's Firebase credentials in EAS, which wait for the app ID; until then a send can come back
// with an error, which the dispatcher records like any other failure.
export type PushMessage = { title: string; body: string; data?: Record<string, string> };

export type PushResult = { ok: true; sent: number; unregistered: string[] } | { ok: false; reason: string; unregistered: string[] };

export type PushSender = (tokens: string[], message: PushMessage) => Promise<PushResult>;

export type ExpoPushOptions = {
  /** Expo's access token, when the project has enhanced push security on. */
  accessToken?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

// One ticket per token. A token Expo calls DeviceNotRegistered is returned so the dispatcher can
// drop it (section 7); the receipts check, about 15 minutes later, arrives with the push slice.
export function expoPush({ accessToken, fetch: send = fetch, timeoutMs = 5000 }: ExpoPushOptions = {}): PushSender {
  return async (tokens, message) => {
    try {
      const response = await send('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(tokens.map((to) => ({ to, title: message.title, body: message.body, data: message.data ?? {}, sound: 'default' }))),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = (await response.json().catch(() => null)) as { data?: { status?: string; details?: { error?: string } }[] } | null;
      if (!response.ok || !Array.isArray(body?.data)) return { ok: false, reason: `http_${response.status}`, unregistered: [] };
      const tickets = body.data;
      const unregistered = tokens.filter((_, index) => tickets[index]?.details?.error === 'DeviceNotRegistered');
      const sent = tickets.filter((ticket) => ticket?.status === 'ok').length;
      return sent > 0 ? { ok: true, sent, unregistered } : { ok: false, reason: 'no_ticket_ok', unregistered };
    } catch (error) {
      return { ok: false, reason: error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network', unregistered: [] };
    }
  };
}
