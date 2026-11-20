// What each notice says, in en-GB (PLAN.md section 11; CLAUDE.md: every string in one place, so
// Twi can follow). Push text names no person or amount, so a lock screen shows only lines like
// "Work submitted. Open to review." Each notice type adds its lines here with the slice that sends
// it; a type with no lines for a channel fails on that channel, so a missing line is noticed.
export type Notice = { type: string; payload: Record<string, unknown> };

export type Lines = {
  push?: (notice: Notice) => { title: string; body: string };
  sms?: (notice: Notice) => string;
  email?: (notice: Notice, links: { adminPanel?: string }) => { subject: string; text: string };
};

export const messages: Record<string, Lines> = {
  // The admin added someone who has an account to a pilot project (P2): they open the app to check
  // and confirm the terms.
  'crew.invited': {
    push: () => ({ title: 'New work to confirm', body: 'You were added to a project. Open WorkFlow Pro to check the terms and confirm them.' }),
  },
  // A crew member confirmed their terms (P2): the client's hiring roles.
  'crew.joined': {
    push: () => ({ title: 'Crew update', body: 'A crew member confirmed their work. Open your project to see who.' }),
  },
  // WorkFlow Pro's admin ended a pilot contract (the P2 review's end_contract): the worker.
  'contract.ended': {
    push: () => ({ title: 'Work update', body: 'One of your contracts has ended. Open WorkFlow Pro to see which.' }),
  },
  // A job, function or trigger filed an ops issue (section 11): admins, by email, at once.
  'admin.ops_issue': {
    email: (_notice, links) => ({
      subject: 'WorkFlow Pro: an ops issue needs a look',
      text: [
        'A job, function or trigger filed an ops issue: something went wrong without stopping the app.',
        links.adminPanel ? `Open the admin panel to see it: ${links.adminPanel}` : 'Open the admin panel to see it.',
        'This email holds no names, numbers or places; the panel shows the details.',
      ].join('\n\n'),
    }),
  },
};
