-- The site record's tables (P3 build sheet, step 1; PLAN.md sections 3, 4.3, 4.5, 5.9 and 5.10):
-- the site pin and the site lead on projects, the pin's history, check-ins, capture flags, photo
-- spots and their reference photos, photos, and the review items a held capture opens. Each state
-- machine has its enum and a `*_transitions` table its commands read (section 3), mirrored in
-- packages/shared/src/transitions.ts. Access comes in step 2: every table starts with RLS on and no
-- grant, so nothing reads or writes them through the Data API until then.

-- The states (sections 4.3, 4.5 and 5.10).
create type public.site_pin_status as enum ('none', 'proposed', 'confirmed');
create type public.pin_method as enum ('gps', 'map', 'ghanapost');
create type public.check_out_kind as enum ('manual', 'auto_end_of_hours', 'auto_12h');
-- A capture's review, on check-ins and photos alike: held when a rule flags it, then decided in the
-- admin's queue, which can reopen a decision (sections 5.9 and 9.2; the owner's answer P3-3).
create type public.capture_review_status as enum ('none', 'held', 'accepted', 'kept_flagged', 'rejected');
create type public.photo_spot_status as enum ('proposed', 'live', 'rejected', 'retired');
create type public.spot_reference_status as enum ('proposed', 'approved', 'rejected');
create type public.review_item_status as enum ('open', 'accepted', 'kept_flagged', 'rejected');
create type public.capture_subject as enum ('check_in', 'photo');
-- A photo row is begun before its file uploads and completed once the file is checked (section 9.3;
-- ENG-11). An ADDITION: the plan's `photos` has no column for it.
create type public.photo_upload_status as enum ('pending', 'complete');

-- The site pin and the site lead (section 4.3; SR-17), changed only through their own commands
-- (step 2). A new project's geofence and accuracy limit come from `settings`; marking a project for
-- the pilot gives it the pilot geofence (step 2), and P2's pilot projects get it here. The pin's
-- accuracy is the median of its fixes, or its method's accuracy when placed by hand.
alter table public.projects
  add column site_point extensions.geography(Point, 4326),
  add column site_pin_status public.site_pin_status not null default 'none',
  add column site_pin_accuracy_m numeric(6, 1),
  add column pin_version integer not null default 0,
  add column geofence_m integer not null default ((private.setting('geofence_m_default'))::integer),
  add column accuracy_threshold_m integer not null default ((private.setting('accuracy_threshold_m'))::integer),
  add column site_lead_contract_id uuid references public.contracts (id),
  add constraint projects_site_pin_check check (
    (site_pin_status = 'none') = (site_point is null) and (site_point is null) = (site_pin_accuracy_m is null)
  ),
  add constraint projects_site_pin_accuracy_check check (site_pin_accuracy_m is null or site_pin_accuracy_m >= 0),
  add constraint projects_pin_version_check check (pin_version >= 0),
  add constraint projects_geofence_check check (geofence_m between 20 and 2000),
  add constraint projects_accuracy_threshold_check check (accuracy_threshold_m between 5 and 500);
create index projects_site_point_idx on public.projects using gist (site_point);
create index projects_site_lead_contract_id_idx on public.projects (site_lead_contract_id);
update public.projects set geofence_m = (private.setting('geofence_m_pilot'))::integer where is_pilot;

-- Each proposal, confirmation, rejection and move of the pin (section 4.3). A GPS capture that
-- couldn't reach 10 m is kept too, with no new point, so place_pin_by_hand can see it failed
-- (section 5.10).
create table public.site_pin_changes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  pin_version integer not null check (pin_version >= 0),
  old_point extensions.geography(Point, 4326),
  new_point extensions.geography(Point, 4326),
  accuracy_m numeric(6, 1) check (accuracy_m is null or accuracy_m >= 0),
  fix_count smallint check (fix_count is null or fix_count >= 0),
  method public.pin_method not null,
  proposed_by uuid references public.profiles (id),
  confirmed_by uuid references public.profiles (id),
  rejected_by uuid references public.profiles (id),
  reason text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 500 and reason !~ '[[:cntrl:]]')),
  created_at timestamptz not null default now(),
  constraint site_pin_changes_decided_check check (confirmed_by is null or rejected_by is null)
);
create index site_pin_changes_project_version_idx on public.site_pin_changes (project_id, pin_version);
create index site_pin_changes_proposed_by_idx on public.site_pin_changes (proposed_by);
create index site_pin_changes_confirmed_by_idx on public.site_pin_changes (confirmed_by);
create index site_pin_changes_rejected_by_idx on public.site_pin_changes (rejected_by);

-- A check-in and its check-out (sections 4.5, 5.10 and 9.2). The id is the client's, and
-- `payload_hash` (an ADDITION) covers what is fixed at capture, so a retry after a lost response
-- is a replay and a different payload under the same id is refused (section 3). A check-in that
-- passes counts; one that doesn't is held, then decided, so `passed` and `review_status` agree.
-- The distance to the approximate point and the marks sit in `capture_flags`, which workers never
-- read (ENG-2).
create table public.check_ins (
  id uuid primary key,
  contract_id uuid not null references public.contracts (id),
  worker_id uuid not null references public.profiles (id),
  project_id uuid not null references public.projects (id),
  device_at timestamptz not null,
  received_at timestamptz not null default now(),
  fix_at timestamptz,
  point extensions.geography(Point, 4326),
  accuracy_m numeric(7, 1) check (accuracy_m is null or accuracy_m >= 0),
  mocked boolean,
  distance_m numeric(9, 1) check (distance_m is null or distance_m >= 0),
  pin_version integer check (pin_version is null or pin_version >= 0),
  uptime_ms_capture bigint check (uptime_ms_capture is null or uptime_ms_capture >= 0),
  uptime_ms_upload bigint check (uptime_ms_upload is null or uptime_ms_upload >= 0),
  device_at_upload timestamptz,
  anchor_server_at timestamptz,
  anchor_device_at timestamptz,
  anchor_uptime_ms bigint check (anchor_uptime_ms is null or anchor_uptime_ms >= 0),
  out_device_at timestamptz,
  out_received_at timestamptz,
  out_kind public.check_out_kind,
  photo_window_ends_at timestamptz not null,
  ghana_date date not null,
  passed boolean not null,
  review_status public.capture_review_status not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint check_ins_out_check check (
    (out_kind is null) = (out_received_at is null) and (out_kind is null) = (out_device_at is null)
  ),
  constraint check_ins_anchor_check check (
    (anchor_server_at is null) = (anchor_device_at is null) and (anchor_server_at is null) = (anchor_uptime_ms is null)
  ),
  constraint check_ins_location_check check ((point is null) = (accuracy_m is null)),
  constraint check_ins_passed_check check (passed = (review_status = 'none'))
);
create index check_ins_contract_date_idx on public.check_ins (contract_id, ghana_date);
create index check_ins_project_date_idx on public.check_ins (project_id, ghana_date);
create index check_ins_worker_id_idx on public.check_ins (worker_id);
-- A contract has at most one open check-in (section 5.10; CEO-19).
create unique index check_ins_one_open_idx on public.check_ins (contract_id) where out_kind is null;
create index check_ins_held_idx on public.check_ins (project_id, device_at) where review_status = 'held';

-- A capture's flags, its clock skew when it was sent online, and its distance to the project's
-- approximate point (an ADDITION, section 9.2): the project's organisation and the admin read them,
-- never the worker, so a tamper hold stays generic (section 3; ENG-2). Written only by
-- record_check_in and complete_photo.
create table public.capture_flags (
  subject public.capture_subject not null,
  subject_id uuid not null,
  flags text[] not null default '{}' check (array_to_string(flags, ',') ~ '^([a-z][a-z_]*(,[a-z][a-z_]*)*)?$'),
  clock_skew_s integer,
  approx_distance_m numeric(9, 1) check (approx_distance_m is null or approx_distance_m >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (subject, subject_id)
);

-- The project's photo spots (section 4.5; SR-74): proposed by the site lead on site, then made live
-- or rejected by the client, and later retired. `reason` (an ADDITION) keeps why a spot was
-- rejected or retired, for the site lead's screen. Two spots in play can't share a name.
create table public.photo_spots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60 and name !~ '[[:cntrl:]]'),
  status public.photo_spot_status not null default 'proposed',
  current_reference_id uuid,
  proposed_by uuid not null references public.profiles (id),
  approved_by uuid references public.profiles (id),
  reason text check (reason is null or (reason = btrim(reason) and char_length(reason) between 1 and 500 and reason !~ '[[:cntrl:]]')),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_spots_approved_check check (status not in ('live', 'retired') or approved_by is not null),
  constraint photo_spots_rejected_check check (status <> 'rejected' or reason is not null)
);
create index photo_spots_project_sort_idx on public.photo_spots (project_id, sort);
create index photo_spots_proposed_by_idx on public.photo_spots (proposed_by);
create index photo_spots_approved_by_idx on public.photo_spots (approved_by);
create index photo_spots_current_reference_id_idx on public.photo_spots (current_reference_id);
create unique index photo_spots_name_in_play_idx on public.photo_spots (project_id, lower(name)) where status in ('proposed', 'live');

-- Photos (sections 4.5 and 9.3): a crew member's photo of a live spot, or the site lead's reference
-- photo of a spot (`is_reference`, an ADDITION; reference photos sit under the project's path, so
-- every worker on the project can see them: section 8). The id is the client's, and the payload
-- hash makes a retry a replay (section 3). A row is begun with the file's size, hash and size in
-- pixels, and completed once Storage holds a matching file (ENG-11). P4 adds the payment items
-- `payment_item_id` points at, and its foreign key.
create table public.photos (
  id uuid primary key,
  check_in_id uuid not null references public.check_ins (id),
  contract_id uuid not null references public.contracts (id),
  project_id uuid not null references public.projects (id),
  spot_id uuid references public.photo_spots (id),
  is_reference boolean not null default false,
  storage_path text not null unique,
  bytes integer not null check (bytes between 1 and 1048576),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  width smallint not null check (width between 1 and 4096),
  height smallint not null check (height between 1 and 4096),
  device_at timestamptz not null,
  received_at timestamptz not null default now(),
  uptime_ms_capture bigint check (uptime_ms_capture is null or uptime_ms_capture >= 0),
  uptime_ms_upload bigint check (uptime_ms_upload is null or uptime_ms_upload >= 0),
  device_at_upload timestamptz,
  anchor_server_at timestamptz,
  anchor_device_at timestamptz,
  anchor_uptime_ms bigint check (anchor_uptime_ms is null or anchor_uptime_ms >= 0),
  caption text check (caption is null or (caption = btrim(caption) and char_length(caption) between 1 and 200 and caption !~ '[[:cntrl:]]')),
  payment_item_id uuid,
  ghana_date date not null,
  review_status public.capture_review_status not null default 'none',
  upload_status public.photo_upload_status not null default 'pending',
  completed_at timestamptz,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The file's place in the site-photos bucket: <contract>/<photo>.jpg for a crew photo, and
  -- projects/<project>/spots/<spot>/<photo>.jpg for a reference photo (section 8).
  constraint photos_storage_path_check check (
    (not is_reference and storage_path = contract_id::text || '/' || id::text || '.jpg')
    or (is_reference and spot_id is not null
        and storage_path = 'projects/' || project_id::text || '/spots/' || spot_id::text || '/' || id::text || '.jpg')
  ),
  constraint photos_upload_check check ((upload_status = 'complete') = (completed_at is not null)),
  constraint photos_anchor_check check (
    (anchor_server_at is null) = (anchor_device_at is null) and (anchor_server_at is null) = (anchor_uptime_ms is null)
  )
);
create index photos_spot_device_idx on public.photos (spot_id, device_at);
create index photos_contract_date_idx on public.photos (contract_id, ghana_date);
create index photos_check_in_id_idx on public.photos (check_in_id);
create index photos_project_id_idx on public.photos (project_id);
create index photos_pending_idx on public.photos (created_at) where upload_status = 'pending';

-- A spot's reference photos (section 4.5): the one approved and current (no `valid_to`) is what the
-- camera overlays; re-basing approves a new one and closes the old one's `valid_to`.
create table public.photo_spot_references (
  id uuid primary key default gen_random_uuid(),
  spot_id uuid not null references public.photo_spots (id),
  photo_id uuid not null references public.photos (id),
  status public.spot_reference_status not null default 'proposed',
  valid_from timestamptz,
  valid_to timestamptz,
  approved_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint photo_spot_references_photo_id_key unique (photo_id),
  constraint photo_spot_references_approved_check check (
    (status = 'approved') = (valid_from is not null) and (status = 'approved') = (approved_by is not null)
  ),
  constraint photo_spot_references_valid_check check (valid_to is null or (status = 'approved' and valid_to > valid_from))
);
create index photo_spot_references_spot_valid_idx on public.photo_spot_references (spot_id, valid_from);
create index photo_spot_references_approved_by_idx on public.photo_spot_references (approved_by);
create unique index photo_spot_references_one_current_idx on public.photo_spot_references (spot_id)
  where status = 'approved' and valid_to is null;
alter table public.photo_spots
  add constraint photo_spots_current_reference_id_fkey foreign key (current_reference_id) references public.photo_spot_references (id);

-- One review item per held check-in, whose photos ride along, and one per photo flagged on its own
-- (section 4.5; R3-10; SR-38). `version` (an ADDITION) rises with each change, so a grouped
-- decision can send the versions it showed and refuse when any changed (`stretch_changed`,
-- section 5.9).
create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  subject public.capture_subject not null,
  check_in_id uuid references public.check_ins (id),
  photo_id uuid references public.photos (id),
  contract_id uuid not null references public.contracts (id),
  project_id uuid not null references public.projects (id),
  reasons text[] not null check (cardinality(reasons) > 0 and array_to_string(reasons, ',') ~ '^[a-z][a-z_]*(,[a-z][a-z_]*)*$'),
  status public.review_item_status not null default 'open',
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or (decision_note = btrim(decision_note) and char_length(decision_note) between 1 and 500)),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint review_items_subject_check check (
    (subject = 'check_in') = (check_in_id is not null) and (subject = 'photo') = (photo_id is not null)
  ),
  constraint review_items_decided_check check (
    (status = 'open') = (decided_at is null) and (decided_at is null) = (decided_by is null)
  )
);
-- One item per subject. The other subject's column is null, and nulls don't collide in a unique
-- index, so plain unique indexes hold the rule and index both foreign keys.
create unique index review_items_check_in_id_key on public.review_items (check_in_id);
create unique index review_items_photo_id_key on public.review_items (photo_id);
create index review_items_status_created_idx on public.review_items (status, created_at);
create index review_items_contract_id_idx on public.review_items (contract_id);
create index review_items_project_id_idx on public.review_items (project_id);
create index review_items_decided_by_idx on public.review_items (decided_by);

create trigger check_ins_set_updated_at before update on public.check_ins
  for each row execute function private.set_updated_at();
create trigger capture_flags_set_updated_at before update on public.capture_flags
  for each row execute function private.set_updated_at();
create trigger photo_spots_set_updated_at before update on public.photo_spots
  for each row execute function private.set_updated_at();
create trigger photos_set_updated_at before update on public.photos
  for each row execute function private.set_updated_at();
create trigger photo_spot_references_set_updated_at before update on public.photo_spot_references
  for each row execute function private.set_updated_at();
create trigger review_items_set_updated_at before update on public.review_items
  for each row execute function private.set_updated_at();

-- The allowed moves of each machine (section 3), with the command that makes each and who may run
-- it: the project's site lead, the organisation's owner or admin ("org approver", section 5), the
-- platform admin, or the system's own jobs. A capture enters its first review state when it's
-- recorded, which isn't a move. packages/shared/src/transitions.ts mirrors these rows, and
-- scripts/lib/transitions-mirror.test.mjs keeps the two equal.
create table public.site_pin_transitions (
  from_state public.site_pin_status not null,
  to_state public.site_pin_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('site_lead', 'org_approver', 'admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.site_pin_transitions (from_state, to_state, command, actor) values
  ('none', 'proposed', 'propose_site_pin', 'site_lead'),
  ('none', 'confirmed', 'place_pin_by_hand', 'org_approver'),
  ('proposed', 'confirmed', 'confirm_site_pin', 'org_approver'),
  ('proposed', 'none', 'reject_site_pin', 'org_approver'),
  ('confirmed', 'confirmed', 'move_site_pin', 'org_approver');

create table public.photo_spot_transitions (
  from_state public.photo_spot_status not null,
  to_state public.photo_spot_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('site_lead', 'org_approver', 'admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.photo_spot_transitions (from_state, to_state, command, actor) values
  ('proposed', 'live', 'approve_photo_spot', 'org_approver'),
  ('proposed', 'rejected', 'reject_photo_spot', 'org_approver'),
  ('live', 'retired', 'retire_photo_spot', 'org_approver');

create table public.spot_reference_transitions (
  from_state public.spot_reference_status not null,
  to_state public.spot_reference_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('site_lead', 'org_approver', 'admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.spot_reference_transitions (from_state, to_state, command, actor) values
  ('proposed', 'approved', 'approve_spot_reference', 'org_approver'),
  ('proposed', 'rejected', 'reject_spot_reference', 'org_approver');

create table public.review_item_transitions (
  from_state public.review_item_status not null,
  to_state public.review_item_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('site_lead', 'org_approver', 'admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.review_item_transitions (from_state, to_state, command, actor) values
  ('open', 'accepted', 'decide_review_item', 'admin'),
  ('open', 'kept_flagged', 'decide_review_item', 'admin'),
  ('open', 'rejected', 'decide_review_item', 'admin'),
  ('accepted', 'open', 'reopen_review_item', 'admin'),
  ('kept_flagged', 'open', 'reopen_review_item', 'admin'),
  ('rejected', 'open', 'reopen_review_item', 'admin');

create table public.capture_review_transitions (
  from_state public.capture_review_status not null,
  to_state public.capture_review_status not null,
  command text not null check (command ~ '^[a-z][a-z_]*$'),
  actor text not null check (actor in ('site_lead', 'org_approver', 'admin', 'system')),
  primary key (from_state, to_state, command)
);
insert into public.capture_review_transitions (from_state, to_state, command, actor) values
  ('held', 'accepted', 'decide_review_item', 'admin'),
  ('held', 'kept_flagged', 'decide_review_item', 'admin'),
  ('held', 'rejected', 'decide_review_item', 'admin'),
  ('accepted', 'held', 'reopen_review_item', 'admin'),
  ('kept_flagged', 'held', 'reopen_review_item', 'admin'),
  ('rejected', 'held', 'reopen_review_item', 'admin');

-- RLS on every table, with no policy and no grant until step 2's access rules.
alter table public.site_pin_changes enable row level security;
alter table public.check_ins enable row level security;
alter table public.capture_flags enable row level security;
alter table public.photo_spots enable row level security;
alter table public.photos enable row level security;
alter table public.photo_spot_references enable row level security;
alter table public.review_items enable row level security;
alter table public.site_pin_transitions enable row level security;
alter table public.photo_spot_transitions enable row level security;
alter table public.spot_reference_transitions enable row level security;
alter table public.review_item_transitions enable row level security;
alter table public.capture_review_transitions enable row level security;
