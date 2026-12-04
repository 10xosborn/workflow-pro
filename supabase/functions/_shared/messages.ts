// What each notice says, in en-GB (PLAN.md section 11; CLAUDE.md: every string in one place, so
// Twi can follow). Push text names no person or amount, so a lock screen shows only lines like
// "Work submitted. Open to review." Each notice type adds its lines here with the slice that sends
// it; a type with no lines for a channel fails on that channel, so a missing line is noticed.
export type Notice = { type: string; payload: Record<string, unknown> };

// Links a line may carry: the admin panel (admins' emails) and the app's install page (texts and
// emails to someone without an account yet). Each is set by its secret, and a line without it says
// where to go in words.
export type Links = { adminPanel?: string; install?: string };

export type Lines = {
  push?: (notice: Notice) => { title: string; body: string };
  sms?: (notice: Notice, links: Links) => string;
  email?: (notice: Notice, links: Links) => { subject: string; text: string };
};

// A company's document (combined slice 1) carries its organisation; a person's own doesn't.
const forCompany = (notice: Notice) => typeof notice.payload.org_id === 'string';

export const messages: Record<string, Lines> = {
  // The admin added someone who has an account to a pilot project (P2): they open the app to check
  // and confirm the terms.
  'crew.invited': {
    push: () => ({ title: 'New work to confirm', body: 'You were added to a project. Open Kraphtsmen to check the terms and confirm them.' }),
  },
  // A crew member confirmed their terms (P2): the client's hiring roles.
  'crew.joined': {
    push: () => ({ title: 'Crew update', body: 'A crew member confirmed their work. Open your project to see who.' }),
  },
  // Kraphtsmen's admin ended a pilot contract (the P2 review's end_contract): the worker.
  'contract.ended': {
    push: () => ({ title: 'Work update', body: 'One of your contracts has ended. Open Kraphtsmen to see which.' }),
  },
  // The client made a crew member the site lead, or no longer (P3; section 11): that worker.
  'site_lead.assigned': {
    push: () => ({ title: 'Site update', body: "You're now the site lead on a project. Open Kraphtsmen to place the site pin." }),
  },
  'site_lead.removed': {
    push: () => ({ title: 'Site update', body: "You're no longer the site lead on a project. Open Kraphtsmen to see which." }),
  },
  // The site lead proposed the site pin, or the client moved it (P3; section 11): the client's
  // owners and admins, and the workers on the project.
  'site_pin.proposed': {
    push: () => ({ title: 'Site update', body: 'A site pin was proposed. Open Kraphtsmen to check it.' }),
  },
  'site_pin.moved': {
    push: () => ({ title: 'Site update', body: 'The site pin was moved. Open Kraphtsmen to see where.' }),
  },
  // The client confirmed or rejected the proposed pin (P3; section 11): the site lead.
  'site_pin.confirmed': {
    push: () => ({ title: 'Site update', body: 'The site pin was confirmed. Check-ins are now measured from it.' }),
  },
  'site_pin.rejected': {
    push: () => ({ title: 'Site update', body: 'The site pin was turned down. Open Kraphtsmen to see why and try again.' }),
  },
  // A check-in or photo was held for review (P3; section 11): the worker who took it. Which one, and
  // why, shows in the app.
  'capture.held': {
    push: () => ({ title: 'Waiting for review', body: 'A check-in or photo will be checked before it counts. Open Kraphtsmen to see which.' }),
  },
  // Kraphtsmen's admin decided a held check-in or photo, after the decision's 10-second undo (P3;
  // section 11): the worker who took it. The result, and why for a rejection, shows in the app.
  'review.decided': {
    push: () => ({ title: 'Review update', body: 'A check-in or photo was reviewed. Open Kraphtsmen to see the result.' }),
  },
  // The site lead's reference photo for a new spot or a re-base is uploaded (P3; section 11): the
  // client's owners and admins, who approve it.
  'photo_spot.proposed': {
    push: () => ({ title: 'Site update', body: 'A photo spot is waiting for you. Open Kraphtsmen to check it.' }),
  },
  // A spot went live, was re-based or was retired (P3; sections 5.10 and 11): the client's owners and
  // admins, and the project's workers.
  'photo_spot.live': {
    push: () => ({ title: 'Site update', body: 'A new photo spot is ready. Open Kraphtsmen to see it.' }),
  },
  'photo_spot.rebased': {
    push: () => ({ title: 'Site update', body: 'A photo spot has a new reference photo. Open Kraphtsmen to see it.' }),
  },
  'photo_spot.retired': {
    push: () => ({ title: 'Site update', body: 'A photo spot is no longer in use. Open Kraphtsmen to see which.' }),
  },
  // The client turned down a spot or its new reference photo (P3; section 5.10): the site lead.
  'photo_spot.rejected': {
    push: () => ({ title: 'Site update', body: 'A photo spot was turned down. Open Kraphtsmen to see why.' }),
  },
  // A crew member withdrew location or photo consent (P3; section 11): the client's owners and admins.
  'consent.withdrawn': {
    push: () => ({ title: 'Crew update', body: 'A crew member changed what they share. Open your project to see who.' }),
  },
  // A job, function or trigger filed an ops issue (section 11): admins, by email, at once.
  'admin.ops_issue': {
    email: (_notice, links) => ({
      subject: 'Kraphtsmen: an ops issue needs a look',
      text: [
        'A job, function or trigger filed an ops issue: something went wrong without stopping the app.',
        links.adminPanel ? `Open the admin panel to see it: ${links.adminPanel}` : 'Open the admin panel to see it.',
        'This email holds no names, numbers or places; the panel shows the details.',
      ].join('\n\n'),
    }),
  },
  // Captures wait in the review queue (P3; section 11; ENG-21): admins, by email, at most one in each
  // 15-minute window, with how many items opened in it.
  'admin.review_waiting': {
    email: (notice, links) => {
      const count = typeof notice.payload.count === 'number' && notice.payload.count > 1 ? notice.payload.count : 1;
      return {
        subject: 'Kraphtsmen: captures are waiting for review',
        text: [
          count === 1 ? 'A check-in or photo is waiting for review.' : `${count} check-ins or photos are waiting for review.`,
          links.adminPanel ? `Open the review queue: ${links.adminPanel.replace(/\/$/, '')}/review` : 'Open the admin panel to review them.',
          'This email holds no names, numbers or places; the panel shows the details.',
        ].join('\n\n'),
      };
    },
  },
  // A project's first crew member started with no site lead and no site pin (P3; SR-61): the
  // client's owners and admins.
  'project.site_lead_needed': {
    push: () => ({ title: 'Site update', body: 'Your crew has started. Name a site lead so the site pin can be placed.' }),
  },
  // Kraphtsmen's team checked a document (slice 1.3; section 11): its owner, by push and the inbox. A
  // company's document (combined slice 1) tells its owner, its admins and whoever added it, so it
  // says whose it is. A person's own may be a worker's or an employer's, so it names no badge.
  'document.approved': {
    push: (notice) =>
      forCompany(notice)
        ? { title: 'Document checked', body: "One of your company's documents was approved. Open Kraphtsmen to see it." }
        : { title: 'Document checked', body: 'A document you added was approved. Open Kraphtsmen to see it.' },
  },
  'document.rejected': {
    push: (notice) =>
      forCompany(notice)
        ? { title: 'Document checked', body: "One of your company's documents wasn't accepted. Open Kraphtsmen to see why and add it again." }
        : { title: 'Document checked', body: "A document you added wasn't accepted. Open Kraphtsmen to see why and add it again." },
  },
  // A certificate passed its expiry date (slice 1.3's documents_expire): its owner. A company's
  // insurance or licence (combined slice 1): its owner, its admins and whoever added it.
  'document.expired': {
    push: (notice) =>
      forCompany(notice)
        ? {
            title: 'Document expired',
            body: `Your company's ${notice.payload.type === 'licence' ? 'licence' : 'insurance'} has expired. Open Kraphtsmen to add the new one.`,
          }
        : { title: 'Certificate expired', body: 'One of your certificates has expired. Open Kraphtsmen to add the new one.' },
  },
  // The employer's required documents are all approved (combined slice 1): a company's owner and
  // admins, or the individual employer.
  'org.verified': {
    push: () => ({ title: 'Verified', body: 'Kraphtsmen checked your documents, and your employer card now shows the verified tick.' }),
  },
  // Someone with an account was invited to an employer's team (combined slice 1): them, by push, and
  // by email too when the invite went to their email address. Who invited them shows in the app.
  'org_invite.received': {
    push: () => ({ title: 'Team invite', body: "You were invited to join an employer's team. Open Kraphtsmen to answer." }),
    email: () => ({
      subject: "Kraphtsmen: you were invited to join an employer's team",
      text: [
        "You were invited to join an employer's team on Kraphtsmen.",
        'Open the app to accept or decline the invite.',
        'This email holds no names or numbers; the app shows who invited you.',
      ].join('\n\n'),
    }),
  },
  // Someone without an account was invited (combined slice 1): the invite's number by text, or its
  // address by email. They answer once they install the app and sign in with that number or address.
  'org_invite.contact': {
    sms: (_notice, links) =>
      links.install
        ? `Kraphtsmen: you were invited to join an employer's team. Install the app and sign in with this number to answer: ${links.install}`
        : "Kraphtsmen: you were invited to join an employer's team. Install the Kraphtsmen app and sign in with this number to answer.",
    email: (_notice, links) => ({
      subject: "Kraphtsmen: you were invited to join an employer's team",
      text: [
        "You were invited to join an employer's team on Kraphtsmen.",
        links.install
          ? `Install the app and sign in with this email address to answer: ${links.install}`
          : 'Install the Kraphtsmen app and sign in with this email address to answer.',
        "If you weren't expecting this, you can ignore this email: the invite runs out by itself.",
      ].join('\n\n'),
    }),
  },
  // The person invited accepted (combined slice 1): whoever invited them.
  'org_invite.accepted': {
    push: () => ({ title: 'Team update', body: 'Someone accepted your team invite. Open Kraphtsmen to see who.' }),
  },
  // A company's owner deleted their account and the admin who joined first took over, or Kraphtsmen's
  // team made a member the owner when one asked (3 Dec 2026): the new owner. The app shows which.
  'org.made_owner': {
    push: (notice) =>
      notice.payload.reason === 'assigned'
        ? { title: "You're now the owner", body: "Kraphtsmen's team made you the owner of a company's account, as asked. Open Kraphtsmen to see which." }
        : { title: "You're now the owner", body: "A company's owner deleted their account, so you run it now. Open Kraphtsmen to see which." },
  },
  // Documents wait for verification (slice 1.3; section 11): admins, by email, at most one in each
  // 15-minute window, with how many arrived in it, as captures waiting for review are told.
  'admin.document_waiting': {
    email: (notice, links) => {
      const count = typeof notice.payload.count === 'number' && notice.payload.count > 1 ? notice.payload.count : 1;
      return {
        subject: 'Kraphtsmen: documents are waiting to be verified',
        text: [
          count === 1 ? 'A document is waiting to be verified.' : `${count} documents are waiting to be verified.`,
          links.adminPanel ? `Open the verification queue: ${links.adminPanel.replace(/\/$/, '')}/verification` : 'Open the admin panel to verify them.',
          'This email holds no names, numbers or documents; the panel shows the details.',
        ].join('\n\n'),
      };
    },
  },
};
