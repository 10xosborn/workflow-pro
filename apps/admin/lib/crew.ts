// The admin panel's pilot pages (P2 build sheet, step 5): the add-a-crew-member and end-a-contract
// forms read as the database checks them (invite_crew_member, end_contract and the crew_invites
// checks), and crew records, counts, days, pay and invite texts in the panel's words. Plain
// functions, so node:test checks them without Next.js.
import {
  crewStatus,
  dayParts,
  formatGhanaDay,
  formatGhanaPhone,
  formatGhanaTime,
  formatGhs,
  hasControl,
  minutesOf,
  parseCedis,
  parseGhanaPhone,
  weekdays,
  workingDaysFrom,
  workingDaysMask,
  type CrewStatus,
} from "@workflow-pro/shared";

import { messages } from "./messages.ts";

type TradeKey = keyof typeof messages.trades;

/** A trade's name in the panel's words; a trade the panel doesn't know yet shows its key. */
export function tradeName(glyphKey: string | null | undefined): string {
  if (!glyphKey) return "";
  return Object.hasOwn(messages.trades, glyphKey) ? messages.trades[glyphKey as TradeKey] : glyphKey;
}

/** "Mon to Sat", or "Mon, Wed, Fri" when the days don't run on. */
export function daysText(mask: number): string {
  const parts = dayParts(workingDaysFrom(mask));
  return parts.kind === "range"
    ? messages.dayRange(messages.weekdays[parts.from], messages.weekdays[parts.to])
    : parts.days.map((day) => messages.weekdays[day]).join(", ");
}

/** "07:00", from a time as Postgres writes it ("07:00:00"). */
export const hhmm = (time: string) => time.slice(0, 5);

export function payText(basis: string, dailyPesewas: number | null, weeklyPesewas: number | null): string {
  return basis === "weekly"
    ? messages.project.crew.payWeekly(formatGhs(weeklyPesewas ?? 0))
    : messages.project.crew.payDaily(formatGhs(dailyPesewas ?? 0));
}

export const areaText = (place: { name: string; region: string } | null) => (place ? `${place.name}, ${place.region}` : null);

export type ClientOrg = {
  name: string | null;
  org_members: { role: string; status: string; created_at: string; profile: { full_name: string | null } | null }[];
} | null;

/** The client as their crew knows them: the company's name, or the first active owner's own (as my_crew_invites() names them). */
export function clientName(org: ClientOrg): string | null {
  if (!org) return null;
  if (org.name) return org.name;
  const owners = org.org_members.filter((member) => member.role === "owner" && member.status === "active");
  owners.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return owners[0]?.profile?.full_name ?? null;
}

export type CrewRecord = {
  id: string;
  name_given: string | null;
  phone_e164: string | null;
  status: string;
  pay_basis: string;
  daily_rate_pesewas: number | null;
  weekly_wage_pesewas: number | null;
  working_days: number;
  hours_start: string;
  hours_end: string;
  start_date: string;
  sent_at: string;
  expires_at: string;
  created_at: string;
  decline_reason: string | null;
  trade: { glyph_key: string } | null;
};

/** The contract a confirmed record started (its crew_invite_id), as the project page reads it. */
export type CrewContract = { id: string; status: string; end_reason: string | null };

/** DESIGN.md's status chips pair the word with one of these icons, the same ones the client's app shows. */
export type StatusIconName = "hourglass" | "check-circle" | "x-circle" | "warning-circle";

export const crewStatusIcon = {
  invited: "hourglass",
  joined: "check-circle",
  ended: "x-circle",
  something_wrong: "warning-circle",
  withdrawn: "x-circle",
  ran_out: "hourglass",
} as const satisfies Record<CrewStatus, StatusIconName>;

export type CrewLine = {
  id: string;
  /** Null once cleared: 30 days after an invite to someone without an account ends, or when an account is deleted. */
  name: string | null;
  phone: string | null;
  trade: string;
  pay: string;
  when: string;
  starts: string;
  status: CrewStatus;
  /**
   * Under the status: when a waiting invite runs out, the note of someone who said something's not
   * right, or how an ended contract ended and why.
   */
  detail: string | null;
  /** Waiting for an answer: it can be resent, withdrawn and sent by WhatsApp. */
  live: boolean;
  /** While a resend would be refused (once an hour at most), when it can go, in Ghana time. */
  resendAfter: string | null;
  /** The contract "End this contract" ends: set only while the person's contract is active. */
  activeContractId: string | null;
};

const hourMs = 60 * 60 * 1000;

/** How an ended contract ended, and the admin's reason when there is one. */
function endedDetail(contract: CrewContract): string | null {
  const words = messages.project.crew.ended;
  const reason = contract.end_reason;
  if (contract.status === "completed") return reason ? words.completedBecause(reason) : words.completed;
  if (contract.status === "terminated") return reason ? words.terminatedBecause(reason) : words.terminated;
  return null;
}

/** One crew record in the panel's words. `contract` is the one the record started, when it has one. */
export function crewLine(record: CrewRecord, now: Date, contract: CrewContract | null = null): CrewLine {
  const status = crewStatus(record.status, record.expires_at, now, contract?.status);
  const live = status === "invited";
  const resendAt = new Date(new Date(record.sent_at).getTime() + hourMs);
  let detail: string | null = null;
  if (live) detail = messages.project.crew.runsOut(formatGhanaDay(new Date(record.expires_at)));
  else if (status === "something_wrong" && record.decline_reason) detail = messages.project.crew.note(record.decline_reason);
  else if (status === "ended" && contract) detail = endedDetail(contract);
  return {
    id: record.id,
    name: record.name_given,
    phone: record.phone_e164 ? formatGhanaPhone(record.phone_e164) : null,
    trade: tradeName(record.trade?.glyph_key),
    pay: payText(record.pay_basis, record.daily_rate_pesewas, record.weekly_wage_pesewas),
    when: messages.project.crew.when(daysText(record.working_days), hhmm(record.hours_start), hhmm(record.hours_end)),
    starts: formatGhanaDay(new Date(`${record.start_date}T12:00:00Z`)),
    status,
    detail,
    live,
    resendAfter: live && resendAt.getTime() > now.getTime() ? formatGhanaTime(resendAt) : null,
    activeContractId: status === "joined" && contract?.status === "active" ? contract.id : null,
  };
}

/** What counting a project's crew reads from each record: where it stands, and the number and moment it was recorded with. */
export type CrewTally = { status: CrewStatus; phone_e164: string | null; created_at: string };

/** A record as the counts read it, its status read with its contract's (when it has one). */
export function crewTally(
  record: { status: string; expires_at: string; phone_e164: string | null; created_at: string },
  now: Date,
  contractStatus?: string | null,
): CrewTally {
  return { status: crewStatus(record.status, record.expires_at, now, contractStatus), phone_e164: record.phone_e164, created_at: record.created_at };
}

/** A project's records as the counts read them, each with the status of the contract it started (matched by crew_invite_id). */
export function crewTallies(
  records: { id: string; status: string; expires_at: string; phone_e164: string | null; created_at: string }[],
  contracts: { crew_invite_id: string | null; status: string }[],
  now: Date,
): CrewTally[] {
  const contractStatus = new Map(contracts.map((contract) => [contract.crew_invite_id, contract.status]));
  return records.map((record) => crewTally(record, now, contractStatus.get(record.id)));
}

/**
 * People, not records: a record whose number was recorded again later on the project (someone
 * re-recorded after saying something wasn't right, say) gives way to the later one, as
 * project_crew() marks it superseded. A cleared record has no number to match, so it stands alone.
 */
function people(records: CrewTally[]): CrewTally[] {
  return records.filter(
    (record) =>
      record.phone_e164 === null ||
      !records.some((later) => later.phone_e164 === record.phone_e164 && Date.parse(later.created_at) > Date.parse(record.created_at)),
  );
}

/** Still in play: waiting, joined, or with a note about their terms. Withdrawn, run out and ended don't count. */
const inPlay = (record: CrewTally) => record.status === "invited" || record.status === "joined" || record.status === "something_wrong";

/** The sticky bar's fact on a project page, as the client's app counts the crew (setupFact). */
export function projectFact(isPilot: boolean, records: CrewTally[]): string {
  if (!isPilot) return messages.project.fact.notPilot;
  const crew = people(records);
  const live = crew.filter(inPlay);
  if (live.length === 0) return crew.some((record) => record.status === "ended") ? messages.project.fact.ended : messages.project.fact.noCrew;
  const joined = live.filter((record) => record.status === "joined").length;
  if (joined === 0) return messages.project.fact.waiting;
  if (joined === live.length) return messages.project.fact.allJoined;
  return messages.project.fact.joined(joined, live.length);
}

/** The projects list's crew column: who has joined of the crew still in play. */
export function crewCount(records: CrewTally[]): string {
  const crew = people(records);
  const live = crew.filter(inPlay);
  if (live.length === 0) return crew.some((record) => record.status === "ended") ? messages.projects.crewEnded : messages.projects.crewNone;
  return messages.projects.crewJoined(live.filter((record) => record.status === "joined").length, live.length);
}

export type CrewField = "name" | "phone" | "trade" | "amount" | "days" | "hours" | "startDate";

/** What was typed, kept so a refused form shows it again. */
export type CrewFormValues = {
  name: string;
  phone: string;
  tradeId: string;
  payBasis: "daily" | "weekly";
  amount: string;
  days: string[];
  hoursStart: string;
  hoursEnd: string;
  startDate: string;
};

export type CrewInviteInput = {
  id: string;
  projectId: string;
  name: string;
  phoneE164: string;
  tradeId: string;
  payBasis: "daily" | "weekly";
  pesewas: number;
  workingDays: number;
  hoursStart: string;
  hoursEnd: string;
  startDate: string;
};

/** FormData, or anything else that answers the same two questions. */
export type FormFields = { get(name: string): unknown; getAll(name: string): unknown[] };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

/**
 * Reads the add-a-crew-member form with the database's rules, so the admin hears about every field
 * at once, in words, instead of a refusal per try (or a raw check violation for the days and hours,
 * which the command leaves to the table's checks). `problems` empty with `ok: false` means the form
 * itself was tampered with (its ids), not anything the admin typed.
 */
export function readCrewForm(form: FormFields): { ok: true; value: CrewInviteInput; values: CrewFormValues } | { ok: false; problems: CrewField[]; values: CrewFormValues } {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const values: CrewFormValues = {
    name: text("name"),
    phone: text("phone"),
    tradeId: text("tradeId"),
    payBasis: text("payBasis") === "weekly" ? "weekly" : "daily",
    amount: text("amount"),
    days: form.getAll("days").filter((day): day is string => typeof day === "string"),
    hoursStart: text("hoursStart"),
    hoursEnd: text("hoursEnd"),
    startDate: text("startDate"),
  };

  const problems: CrewField[] = [];
  const name = values.name.trim();
  // Counted by character, as Postgres's char_length counts them; no control characters, as the
  // command and the table refuse them.
  if (name === "" || Array.from(name).length > 100 || hasControl(name)) problems.push("name");
  const phone = parseGhanaPhone(values.phone);
  if (!phone.ok) problems.push("phone");
  if (!uuidPattern.test(values.tradeId)) problems.push("trade");
  const pesewas = parseCedis(values.amount);
  if (pesewas === null || pesewas <= 0) problems.push("amount");
  const days = weekdays.filter((day) => values.days.includes(day));
  if (days.length === 0) problems.push("days");
  const hoursRead = timePattern.test(values.hoursStart) && timePattern.test(values.hoursEnd);
  if (!hoursRead || minutesOf(values.hoursStart) >= minutesOf(values.hoursEnd)) problems.push("hours");
  if (!isDate(values.startDate)) problems.push("startDate");

  const id = text("id");
  const projectId = text("projectId");
  if (problems.length > 0 || !phone.ok || pesewas === null || !uuidPattern.test(id) || !uuidPattern.test(projectId)) {
    return { ok: false, problems, values };
  }
  return {
    ok: true,
    values,
    value: {
      id,
      projectId,
      name,
      phoneE164: phone.e164,
      tradeId: values.tradeId,
      payBasis: values.payBasis,
      pesewas,
      workingDays: workingDaysMask(days),
      hoursStart: values.hoursStart,
      hoursEnd: values.hoursEnd,
      startDate: values.startDate,
    },
  };
}

export type EndContractField = "outcome" | "reason";

/** How a pilot contract ends: the work is finished, or it ended early. */
export type ContractOutcome = "completed" | "terminated";

/** What was typed, kept so a refused form shows it again. */
export type EndContractValues = { outcome: ContractOutcome | ""; reason: string };

export type EndContractInput = { contractId: string; outcome: ContractOutcome; reason: string };

/** end_contract's limit on the reason, counted by character. */
export const endReasonMax = 500;

/**
 * Reads the end-this-contract form with end_contract's rules (an outcome of completed or
 * terminated, and a reason of 1 to 500 characters), naming every problem at once. `problems` empty
 * with `ok: false` means the contract's id was tampered with, not anything the admin chose.
 */
export function readEndContractForm(form: FormFields): { ok: true; value: EndContractInput; values: EndContractValues } | { ok: false; problems: EndContractField[]; values: EndContractValues } {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const chosen = text("outcome");
  const outcome: ContractOutcome | null = chosen === "completed" || chosen === "terminated" ? chosen : null;
  const values: EndContractValues = { outcome: outcome ?? "", reason: text("reason") };

  const problems: EndContractField[] = [];
  if (outcome === null) problems.push("outcome");
  const reason = values.reason.trim();
  if (reason === "" || Array.from(reason).length > endReasonMax) problems.push("reason");

  const contractId = text("contractId");
  if (problems.length > 0 || outcome === null || !uuidPattern.test(contractId)) return { ok: false, problems, values };
  return { ok: true, values, value: { contractId, outcome, reason } };
}

export const isUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);
