// What the client's project screen shows (PLAN.md, section 14). Times are ISO strings and are
// shown in Ghana time; amounts are whole pesewas.

export type TradeKey =
  | 'mason'
  | 'foreman'
  | 'labourer'
  | 'steelBender'
  | 'plumber'
  | 'electrician'
  | 'carpenter'
  | 'painter'
  | 'tiler'
  | 'surveyor'
  | 'welder';

/** What a crew member is paid for: a milestone, or a week of work. */
export type ItemRef = { kind: 'milestone'; number: number } | { kind: 'week'; endsOn: string };

/** The slab's fact and action, from the first row of section 14's order table that applies. */
export type SlabState =
  // `itemId` is the payment item the slab's action opens.
  | { kind: 'item-waiting'; itemId: string; name: string; days: number; item: ItemRef }
  | { kind: 'record-payment'; itemId: string; name: string; item: ItemRef }
  // Section 14's row 3 (P3): what the site lead proposed waits for the client.
  | { kind: 'pin-proposed'; name: string | null }
  | { kind: 'spot-proposed'; spotId: string; spot: string; name: string | null }
  | { kind: 'up-to-date'; onSite: number }
  | { kind: 'waiting-for-crew' };

export type OnSitePerson = {
  id: string;
  name: string;
  trade: TradeKey;
  /** The site lead, named beside their trade (P3). */
  siteLead?: boolean;
  status:
    // The distance and accuracy show where a check-in gives them.
    | { kind: 'in'; since: string; metres?: number; accuracy?: number }
    | { kind: 'checked-out'; at: string; metres?: number; accuracy?: number }
    // A held check-in says only that it's being checked, never why (PLAN.md, section 14).
    | { kind: 'being-checked' }
    | { kind: 'not-in-yet' }
    | { kind: 'not-scheduled' };
  /** Marks a check-in carries without a hold: far from the site (before the pin), outside working hours (SR-24, SR-25). */
  marks?: ('far-from-site' | 'outside-hours')[];
};

/** A spot's photo for the day: its latest one not held, else its latest one being checked (DS-10). */
export type SpotPhoto = {
  spotId: string;
  spotName: string;
  /** The photo's own id and its file, for the image; the demo's stand-ins have none. */
  photoId?: string;
  path?: string | null;
  takenAt: string;
  by: string;
  checkInAt: string;
  metres?: number;
  accuracy?: number;
  /**
   * The pin the check-in's place is measured from (DS-9): confirmed, proposed, placed by hand, or
   * none yet; `pinMovedOn` when the pin moved after the check-in.
   */
  pin?: 'confirmed' | 'proposed' | 'by-hand' | 'none';
  pinMovedOn?: string;
  status?: 'sending' | 'being-checked' | 'doesnt-count';
};

/** A live spot with no photo on the day shown (section 14: "No photo of this spot"). */
export type MissingSpot = { spotId: string; spotName: string };

/**
 * The day the screen shows (DS-8): today, or the last working day until today's working hours
 * start, with when work starts once it's today and nobody is in yet.
 */
export type DayShown = { kind: 'today'; startsAt?: string } | { kind: 'last-working-day'; date: string };

export type WaitingWeek = { id: string; name: string; endsOn: string; counted: number; held: number };

export type DayRow =
  | { date: string; kind: 'photographed'; photographed: number; total: number }
  | { date: string; kind: 'no-check-in' }
  | { date: string; kind: 'held' };

export type Issue = { id: string; title: string; by: string; at: string };

/** One payment item (a milestone, or a week of work) and what has been paid against it; `id` is the item's own. */
export type PaymentRecord = { id: string; contractId: string; name: string; item: ItemRef; agreed: number; recorded: number; confirmed: number };

export type ProjectOverview = {
  name: string;
  /** The viewer's own time zone, such as America/Detroit. */
  viewerZone: string;
  now: string;
  /** Money is paid outside the app (pilot mode). */
  pilot: boolean;
  slab: SlabState;
  onSite: OnSitePerson[];
  photos: SpotPhoto[];
  /** Live spots with no photo on the day shown. */
  missing?: MissingSpot[];
  /** The day the screen shows; today when absent. */
  day?: DayShown;
  waiting: WaitingWeek[];
  days: DayRow[];
  issues: Issue[];
  payments: PaymentRecord[];
};

export type ClientProjectView =
  | { status: 'loading'; name: string }
  | { status: 'error'; name: string }
  /** `offlineSince` is when the saved copy was taken, while the phone has no signal. */
  | { status: 'ready'; project: ProjectOverview; offlineSince?: string };
