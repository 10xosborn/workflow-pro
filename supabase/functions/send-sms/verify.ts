import { Webhook } from 'npm:standardwebhooks@1.0.0';

import type { HookPayload } from './handler.ts';

// Checks the Standard Webhooks signature Auth puts on each hook call against each current secret.
// `secrets` is one or more `v1,whsec_...` joined by `|`, so a secret can be rotated without a gap.
export function makeVerifier(secrets: string): (payload: string, headers: Record<string, string>) => HookPayload {
  const hooks = secrets
    .split('|')
    .map((secret) => secret.trim().replace(/^v1,whsec_/, ''))
    .filter((secret) => secret !== '')
    .map((secret) => new Webhook(secret));
  return (payload, headers) => {
    for (const hook of hooks) {
      try {
        return hook.verify(payload, headers) as HookPayload;
      } catch {
        // Try the next secret.
      }
    }
    throw new Error('signature_invalid');
  };
}
