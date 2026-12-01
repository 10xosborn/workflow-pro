// The hosted dev project's settings come from supabase/config.toml (PLAN.md, section 2: the hosted
// dev project), minus what only makes sense for the local stack. `npm run dev:config` previews and
// applies the result (scripts/dev-config.mjs). The CLI pushes only the settings a file declares, so
// the hosted project keeps its own value for anything taken out here.
export const devChanges = {
  drop: [
    // The Send SMS hook is set on the dashboard, where Supabase makes its secret, and send-sms reads
    // the same secret (SEND_SMS_HOOK_SECRETS). The local section points at this PC, with its own secret.
    'auth.hook.send_sms',
    // Placeholder Twilio values that keep the local CLI's phone sign-in on (config.toml says why).
    // The hosted project needs no provider: Auth sends through the hook.
    'auth.sms.twilio',
    // The hosted pooler's sizes follow the project's compute.
    'db.pooler',
    // Vector buckets are a Pro-plan feature the app doesn't use.
    'storage.vector',
  ],
  // Settings with a hosted value of their own, as TOML.
  set: {
    // The app's website. Emails carry codes, not links, so nothing is sent there.
    'auth.site_url': '"https://kraphtsmen.com"',
    // Sign-in codes are typed into the app, so no address needs allowing for redirects.
    'auth.additional_redirect_urls': '[]',
    // The app offers a new code after 60 seconds (resendSeconds, use-code-entry.ts). Locally, 1s
    // lets the tests resend at once.
    'auth.email.max_frequency': '"60s"',
    // Emails an hour across the project, once Resend sends them. The local value is the CLI's default.
    'auth.rate_limit.email_sent': '30',
  },
};

// Returns config.toml's text with each `drop` section (and its subsections) taken out and each `set`
// key's value replaced. Throws when a `set` key is no longer in the file, so a renamed setting can't
// reach the hosted project with its local value.
export function hostedConfig(toml, { drop, set }) {
  const lines = [];
  const replaced = new Set();
  let section = '';
  let dropping = false;
  for (const line of toml.split(/\r?\n/)) {
    const header = /^\s*\[([^[\]]+)\]\s*(#.*)?$/.exec(line);
    if (header) {
      section = header[1].trim();
      dropping = drop.some((name) => section === name || section.startsWith(`${name}.`));
    }
    if (dropping) continue;
    const entry = /^(\s*)([\w-]+)(\s*=\s*)/.exec(line);
    const key = entry && `${section}.${entry[2]}`;
    if (key && Object.hasOwn(set, key)) {
      lines.push(`${entry[1]}${entry[2]}${entry[3]}${set[key]}`);
      replaced.add(key);
    } else {
      lines.push(line);
    }
  }
  const missing = Object.keys(set).filter((key) => !replaced.has(key));
  if (missing.length > 0) throw new Error(`supabase/config.toml no longer sets ${missing.join(', ')}`);
  return lines.join('\n');
}
