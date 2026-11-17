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
  | { kind: 'up-to-date'; onSite: number }
  | { kind: 'waiting-for-crew' };

export type OnSitePerson = {
  id: string;
  name: string;
  trade: TradeKey;
  status:
    | { kind: 'in'; since: string; metres: number; accuracy: number }
    | { kind: 'checked-out'; at: string; metres: number; accuracy: number }
    // A held check-in says only that it's being checked, never why (PLAN.md, section 14).
    | { kind: 'being-checked' }
    | { kind: 'not-in-yet' };
};

/** A spot's latest photo that isn't held. */
export type SpotPhoto = {
  spotId: string;
  spotName: string;
  takenAt: string;
  by: string;
  checkInAt: string;
  metres: number;
  accuracy: number;
  status?: 'sending' | 'being-checked';
};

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
