# Combined slice 1, employers and projects (1.4 and 1.5): build sheet

From PLAN.md section 16 (Phase 1's slice 1.4: company and individual, verification documents, team invites, notification preferences; and what P2 left of 1.5: the project's end date and the team's reads), SUPER_PROMPT 5.3 (employer setup), section 4.1's `organizations`, `org_cards`, `org_members`, `org_invites`, `documents` and `notification_prefs`, section 8's access, section 11's notices, and the owner's answers of 3 Dec 2026 (docs/DECISIONS.md: the slices combined, and this slice's retention, upload switch and maps).

An employer sets up their account as a company or as an individual:
- **A company:** its profile (logo, name, industry, size, registered address, website, description, the kinds of projects it runs), its verification documents (the business registration certificate, the TIN certificate and the director's or authorised signatory's Ghana Card or passport, plus insurance or licences if it has them), and its team: people invited by phone or email with a role.
- **An individual:** a display name, their town and a short note, and their own ID and selfie, as a worker shows them.

Kraphtsmen's team checks the documents in 1.3's verification queue. Once the required ones are approved, the employer's card shows the verified tick that workers see. Each person chooses which notices reach them, and how. A project gains its end date, and each member of the team reads what their role allows.

## Where combined slice 1 differs from the plan's slices, and why

- **Setup ends before the first job.** SUPER_PROMPT 5.3's steps 5 (first project and first job) and 6 (review and publish, with the "eligible workers" preview) need jobs and matching, which come with combined slice 2. Setup here runs to the team step (companies) or the verification step (individuals), then opens Projects, where the first project is made as in P2.
- **No map pins yet** (the owner's answer of 3 Dec 2026). A company's registered address is text with its town from `places`, and a project's approximate point stays its town's, as in P2; the exact spot still comes from the on-site pin (P3). The map joins when the owner adds a Google Maps key.
- **Retention follows the workers' rules** (the owner's answer of 3 Dec 2026): the director's ID and the registration and TIN images are deleted 90 days after the admin's decision, and the employer keeps the verified tick; insurance and licences stay until they expire.
- **One switch for every document** (the owner's answer of 3 Dec 2026): on the hosted projects, a company's documents wait for `id_uploads_open`, as IDs do, because they include the director's ID.
- **An individual employer shows the same documents as a worker.** Their Ghana Card or passport (Decision 2) and selfie are the person's own rows (`owner_profile_id`), so someone who both hires and works is checked once.
- **Verification follows from the documents.** An organisation is `approved` once its required documents are: a company's registration certificate, TIN certificate and director's ID; an individual's ID and selfie, the same rule as a worker's "ID verified". It's `pending` while they wait, and `rejected` while a required one was not accepted and hasn't been replaced. As for a worker, an approved document stands while its replacement waits or if the replacement isn't accepted, so a verified employer keeps the tick when they send a newer document. A trigger keeps it, as `refresh_worker` keeps a worker's card, so nothing waits for a second admin step.
- **Notification preferences cover today's notices.** A person turns each non-critical notice on or off for push and for email. Sign-in codes and security notices can't be turned off. Quiet hours, the inbox screen and the digests come with combined slice 3 (1.10).

## Steps, in order

1. **Organisations and teams in the database** (section 4.1; section 8).
   - `organizations` gains the profile: `logo_path`, `industry`, `size`, `address_text`, `place_id`, `website`, `description`, `project_types[]`, `registration_number` and `tin` (business numbers only, SUPER_PROMPT 7.5). An individual's display name, town and note use `name`, `place_id` and `description`.
   - `org_cards`: the public employer card (name, logo, type, verified tick, area), trigger-maintained, readable by any signed-in user.
   - Commands: `set_up_organization` (type and name, for an employer without one; P2's projects already make an individual organisation on the first project, which setup then completes), `update_organization` (owner and admin).
   - `org_members` by role (section 8, and TODOS.md "Team rows by role"): the owner, admin and hiring manager read their organisation's rows; a site supervisor reads their own. An individual organisation holds one owner and at most one site supervisor (Open Question 1).
   - `org_invites`: by phone or email, with a role; `invite_member`, `withdraw_invite`, `resend_invite` (owner and admin), `my_org_invites()` (matched by the invitee's verified phone or email), `accept_org_invite`, `decline_org_invite`. One pending invite per phone or email in an organisation.
   - Documents: `documents` already takes `org_id` and the business types (1.3), and gains `uploaded_by`. The business documents (registration, TIN, insurance, licence) are read by the uploader, the organisation's owner and admins, and platform admins; the director's ID by the uploader and platform admins only. `review_document()` keeps its signature; a company's decisions tell its owner, its admins and whoever added the document while they're still on the team.
   - Verification: a trigger sets `organizations.verification_status` and `verified_at` from the required documents, as above.
   - `notification_prefs` (`profile_id`, `type`, `channel`, `enabled`), each person's own.
   - Projects: `end_date` (on or after `start_date`). Section 8's reads by role: every active member reads their organisation's projects; the owner, admin and hiring manager edit them. The new arguments come as `create_project_v2` (the end date, and the organisation a team member makes it in) and `update_project_v2` (the end date, with no default, so leaving it out can't clear it); `create_project` and `update_project` stay as they were for the app already in the field (PLAN.md rule 7), and its edits leave the end date alone.
   - Tests: pgTAP for each policy and role (a site supervisor, a hiring manager, someone outside the organisation), each command's refusals, the invite's matching and expiry, the verification trigger's states and the card.
2. **Storage: the public `logos` bucket** (section 4.1's buckets). Object names are random UUIDs under the organisation's folder, so a logo can only be found through its card; the owner and admins upload; JPEG or PNG, at most 1 MB; a replaced logo is deleted by the nightly cleanup.
3. **Jobs** (section 6): `org_invites_expire`, daily at 02:30: pending invites past `expires_at` end, and a non-user's phone number or email is deleted 30 days after an invite ends (Decision 4). `documents_retention` covers the business documents under the owner's answer.
4. **Notices** (section 11):
   - Invited to join a team: push and inbox for a user (and an email when the invite went to their address); an SMS with the install link for a non-user invited by phone; an email for one invited by email. The install link is the optional `INSTALL_URL` secret of `notify-dispatch`; without it, the text says to install the app.
   - The employer's verification decided: approved, or a document not accepted with its reason.
   - A notice leaves out each channel its recipient turned off for its type: `private.notify` queues it with that channel at `none`, and the inbox keeps it. Critical notices and admin alerts go whatever was chosen. Each person keeps at most 200 choices.
5. **The app.**
   - **Employer setup** (`onboarding/employer/[step]`): company or individual, then the profile, then verification, then (companies) the team and notification preferences. Each step saves and can be finished later from Account.
   - **Account** (the employer's tab): the profile, the documents with their statuses, the team (invite, resend, withdraw; each member's role), notification preferences, and the existing settings.
   - **An invite waiting**: after sign-in, a person with a pending invite sees it once, with the organisation's card and the role, and accepts or declines.
   - **The employer card** component (name, logo, verified tick, area), for job detail and offers later.
   - **Projects**: the end date on the project form; a site supervisor sees their organisation's projects.
   - Every screen has its loading, empty, error and offline states, and its state pages for `/qa` and `/design-review`.
6. **The admin's verification queue**: an organisation's documents show under its name and type, with what each person may see (a director's ID stays personal).
7. **The privacy notice's draft**: team invites (the invitee's phone number or email, deleted 30 days after the invite ends), the company's details and documents, and the retention above.
8. **Checks:** `/review`; `/qa` on the Expo web build at 390×844; `/design-review` on every new screen; `/cso` before it merges, because it changes data access (RLS), storage and invites. Each slice's migrations go to kraphtsmen-dev before the merge.

## What only the owner can do

- **Nothing new before the merge.** The upload switch still waits for the data-protection steps.
- **Later:** a Google Maps Android key for map pins.

## Acceptance

- **A company:** with uploads open (locally), an employer sets up a company with its profile and logo and uploads its registration, TIN and director's ID. The admin approves them, and the card shows the verified tick; a rejected document shows its reason and can be replaced.
- **An individual:** an employer sets up as an individual and verifies with a Ghana Card or passport and a selfie, the same documents a worker shows.
- **A team:** the owner invites a hiring manager by phone and a site supervisor by email. Each signs in, sees the invite and accepts; the hiring manager edits projects, and the site supervisor reads the projects and only their own team row. An invite expires after its time, and a non-user's contact details go 30 days later.
- **Preferences:** turning a notice off for push stops it reaching the phone, and sign-in codes can't be turned off.
- **Projects:** a project takes an end date on or after its start.
- **Checks:** pgTAP, unit and RNTL tests pass in CI; `/review`, `/qa`, `/design-review` and `/cso` are done.
