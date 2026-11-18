// Email through Resend (PLAN.md sections 7 and 11): receipts, the digest and admin alerts. The
// sending address needs a verified domain, which waits for the domain purchase; until then Resend
// sends only from its test address, to the account's own email.
export type EmailMessage = { to: string; subject: string; text: string };

export type EmailResult = { ok: true; id?: string } | { ok: false; reason: string };

export type EmailSender = (message: EmailMessage, idempotencyKey: string) => Promise<EmailResult>;

export type ResendOptions = {
  apiKey: string;
  /** Such as "WorkFlow Pro <alerts@example.com>". */
  from: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

// Resend's idempotency key makes a retry after a lost answer send nothing new.
export function resendEmail({ apiKey, from, fetch: send = fetch, timeoutMs = 5000 }: ResendOptions): EmailSender {
  return async (message, idempotencyKey) => {
    try {
      const response = await send('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
        body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const body = (await response.json().catch(() => null)) as { id?: unknown } | null;
      if (response.ok) return { ok: true, id: typeof body?.id === 'string' ? body.id : undefined };
      return { ok: false, reason: `http_${response.status}` };
    } catch (error) {
      return { ok: false, reason: error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network' };
    }
  };
}
