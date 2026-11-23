import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import type { CrewStatus } from "@workflow-pro/shared";

import {
  clientName,
  crewCount,
  crewLine,
  crewStatusIcon,
  crewTallies,
  crewTally,
  daysText,
  projectFact,
  readCrewForm,
  readEndContractForm,
  tradeName,
  type CrewRecord,
  type CrewTally,
} from "./crew.ts";
import { messages } from "./messages.ts";

const ids = { id: "60000000-0000-4000-8000-000000000001", projectId: "40000000-0000-4000-8000-000000000001", tradeId: "70000000-0000-4000-8000-000000000001" };

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const one of Array.isArray(value) ? value : [value]) data.append(name, one);
  return data;
}

const filled = {
  id: ids.id,
  projectId: ids.projectId,
  name: "  Kofi Mensah ",
  phone: "024 123 4567",
  tradeId: ids.tradeId,
  payBasis: "weekly",
  amount: "450",
  days: ["mon", "tue", "wed", "thu", "fri", "sat"],
  hoursStart: "07:00",
  hoursEnd: "16:00",
  startDate: "2026-11-23",
};

describe("the add-a-crew-member form", () => {
  it("reads the terms as the invite command takes them", () => {
    const read = readCrewForm(form(filled));
    assert.equal(read.ok, true);
    assert.deepEqual(read.ok && read.value, {
      id: ids.id,
      projectId: ids.projectId,
      name: "Kofi Mensah",
      phoneE164: "+233241234567",
      tradeId: ids.tradeId,
      payBasis: "weekly",
      pesewas: 45000,
      workingDays: 63,
      hoursStart: "07:00",
      hoursEnd: "16:00",
      startDate: "2026-11-23",
    });
  });

  it("reads a day rate with pesewas, and days that don't run on", () => {
    const read = readCrewForm(form({ ...filled, payBasis: "daily", amount: "70.50", days: ["fri", "mon", "wed"] }));
    assert.equal(read.ok && read.value.pesewas, 7050);
    assert.equal(read.ok && read.value.payBasis, "daily");
    assert.equal(read.ok && read.value.workingDays, 1 + 4 + 16);
  });

  it("names every problem at once, and keeps what was typed", () => {
    const read = readCrewForm(form({ id: ids.id, projectId: ids.projectId, name: "  ", phone: "0301234567", amount: "0", hoursStart: "16:00", hoursEnd: "07:00" }));
    assert.equal(read.ok, false);
    assert.deepEqual(!read.ok && read.problems, ["name", "phone", "trade", "amount", "days", "hours", "startDate"]);
    assert.equal(read.values.phone, "0301234567");
    assert.equal(read.values.hoursStart, "16:00");
  });

  it("holds the database's limits: 100 characters, two decimals, a real date, a day that ends after it starts", () => {
    const problems = (patch: Record<string, string | string[]>) => {
      const read = readCrewForm(form({ ...filled, ...patch }));
      return read.ok ? [] : read.problems;
    };
    assert.deepEqual(problems({ name: "x".repeat(101) }), ["name"]);
    assert.deepEqual(problems({ name: "x".repeat(100) }), []);
    assert.deepEqual(problems({ amount: "70.505" }), ["amount"]);
    assert.deepEqual(problems({ amount: "-70" }), ["amount"]);
    assert.deepEqual(problems({ startDate: "2026-02-30" }), ["startDate"]);
    assert.deepEqual(problems({ hoursEnd: "07:00" }), ["hours"]);
    assert.deepEqual(problems({ days: ["someday"] }), ["days"]);
  });

  it("refuses a name with a control character, as invite_crew_member does", () => {
    const problems = (name: string) => {
      const read = readCrewForm(form({ ...filled, name }));
      return read.ok ? [] : read.problems;
    };
    assert.deepEqual(problems("Kofi\tMensah"), ["name"]);
    assert.deepEqual(problems("Kofi\u0007Mensah"), ["name"]);
    assert.deepEqual(problems("Kofi\u007fMensah"), ["name"]);
    // Spaces and tabs round the name are trimmed before it's sent, so they never reach the database.
    assert.deepEqual(problems("\tKofi Mensah\t"), []);
    assert.deepEqual(problems("Kwabena Ɔwusu-Ansah"), []);
  });

  it("refuses a form whose ids were changed, without blaming a field", () => {
    const read = readCrewForm(form({ ...filled, id: "not-an-id" }));
    assert.equal(read.ok, false);
    assert.deepEqual(!read.ok && read.problems, []);
  });
});

describe("the end-this-contract form", () => {
  const contractId = "80000000-0000-4000-8000-000000000001";

  it("reads the outcome and the reason as end_contract takes them", () => {
    const read = readEndContractForm(form({ contractId, outcome: "terminated", reason: "  The client paused the build.  " }));
    assert.deepEqual(read.ok && read.value, { contractId, outcome: "terminated", reason: "The client paused the build." });
    const done = readEndContractForm(form({ contractId, outcome: "completed", reason: "The roof is on." }));
    assert.equal(done.ok && done.value.outcome, "completed");
  });

  it("names every problem at once, and keeps what was typed", () => {
    const read = readEndContractForm(form({ contractId, reason: "   " }));
    assert.equal(read.ok, false);
    assert.deepEqual(!read.ok && read.problems, ["outcome", "reason"]);
    assert.deepEqual(read.values, { outcome: "", reason: "   " });
    const kept = readEndContractForm(form({ contractId, outcome: "completed", reason: "x".repeat(501) }));
    assert.deepEqual(kept.values, { outcome: "completed", reason: "x".repeat(501) });
  });

  it("holds the database's limits: finished or ended early, and a reason of up to 500 characters", () => {
    const problems = (patch: Record<string, string>) => {
      const read = readEndContractForm(form({ contractId, outcome: "completed", reason: "The roof is on.", ...patch }));
      return read.ok ? [] : read.problems;
    };
    assert.deepEqual(problems({ outcome: "voided" }), ["outcome"]);
    assert.deepEqual(problems({ outcome: "active" }), ["outcome"]);
    assert.deepEqual(problems({ reason: "x".repeat(501) }), ["reason"]);
    assert.deepEqual(problems({ reason: "x".repeat(500) }), []);
    // Counted by character, as char_length counts: 500 letters that each take two UTF-16 units.
    assert.deepEqual(problems({ reason: "\u{20000}".repeat(500) }), []);
    assert.deepEqual(problems({ reason: "\u{20000}".repeat(501) }), ["reason"]);
  });

  it("refuses a form whose contract id was changed, without blaming a field", () => {
    const read = readEndContractForm(form({ contractId: "contract-1", outcome: "completed", reason: "The roof is on." }));
    assert.equal(read.ok, false);
    assert.deepEqual(!read.ok && read.problems, []);
  });
});

const record: CrewRecord = {
  id: "invite-1",
  name_given: "Kofi Mensah",
  phone_e164: "+233241234567",
  status: "sent",
  pay_basis: "weekly",
  daily_rate_pesewas: null,
  weekly_wage_pesewas: 45000,
  working_days: 63,
  hours_start: "07:00:00",
  hours_end: "16:00:00",
  start_date: "2026-11-23",
  sent_at: "2026-11-19T09:00:00Z",
  expires_at: "2026-12-03T09:00:00Z",
  created_at: "2026-11-19T09:00:00Z",
  decline_reason: null,
  trade: { glyph_key: "mason" },
};

describe("a crew record in the panel", () => {
  it("shows a waiting invite with when it runs out, and holds Resend for an hour after sending", () => {
    const line = crewLine(record, new Date("2026-11-19T09:30:00Z"));
    assert.deepEqual(line, {
      id: "invite-1",
      name: "Kofi Mensah",
      phone: "024 123 4567",
      trade: "Mason",
      pay: "GHS 450 a week",
      when: "Mon to Sat, 07:00 to 16:00",
      starts: "Mon 23 Nov",
      status: "invited",
      detail: "Runs out Thu 3 Dec",
      live: true,
      resendAfter: "10:00",
      activeContractId: null,
    });
    assert.equal(crewLine(record, new Date("2026-11-19T10:00:00Z")).resendAfter, null);
  });

  it("shows the note of someone who said something's not right, and nothing to do for an answered invite", () => {
    const line = crewLine({ ...record, status: "declined", decline_reason: "We agreed GHS 500 a week." }, new Date("2026-11-20T09:00:00Z"));
    assert.equal(line.status, "something_wrong");
    assert.equal(line.detail, 'Their note: "We agreed GHS 500 a week."');
    assert.equal(line.live, false);
    assert.equal(line.resendAfter, null);
    assert.equal(line.activeContractId, null);
  });

  it("counts a waiting invite past its 14 days as ran out, and keeps a cleared record without name or number", () => {
    const line = crewLine({ ...record, name_given: null, phone_e164: null }, new Date("2026-12-04T09:00:00Z"));
    assert.equal(line.status, "ran_out");
    assert.equal(line.live, false);
    assert.equal(line.name, null);
    assert.equal(line.phone, null);
  });

  it("writes a day rate as a day", () => {
    assert.equal(crewLine({ ...record, pay_basis: "daily", daily_rate_pesewas: 7000, weekly_wage_pesewas: null }, new Date()).pay, "GHS 70 a day");
  });

  it("offers to end the contract of someone who has joined", () => {
    const line = crewLine({ ...record, status: "confirmed" }, new Date("2026-11-20T09:00:00Z"), { id: "contract-1", status: "active", end_reason: null });
    assert.equal(line.status, "joined");
    assert.equal(line.activeContractId, "contract-1");
    assert.equal(line.detail, null);
    assert.equal(line.live, false);
    // Without its contract read, a confirmed record still shows as joined, with nothing to end.
    const unread = crewLine({ ...record, status: "confirmed" }, new Date("2026-11-20T09:00:00Z"));
    assert.equal(unread.status, "joined");
    assert.equal(unread.activeContractId, null);
  });

  it("shows an ended contract with how it ended and why, and nothing left to end", () => {
    const at = new Date("2026-12-20T09:00:00Z");
    const finished = crewLine({ ...record, status: "confirmed" }, at, { id: "contract-1", status: "completed", end_reason: "The roof is on." });
    assert.equal(finished.status, "ended");
    assert.equal(finished.detail, 'Work finished: "The roof is on."');
    assert.equal(finished.activeContractId, null);
    assert.equal(finished.live, false);
    const early = crewLine({ ...record, status: "confirmed" }, at, { id: "contract-1", status: "terminated", end_reason: "The client paused the build." });
    assert.equal(early.status, "ended");
    assert.equal(early.detail, 'Ended early: "The client paused the build."');
    assert.equal(crewLine({ ...record, status: "confirmed" }, at, { id: "contract-1", status: "terminated", end_reason: null }).detail, "Ended early");
  });
});

/** One record per person, each with their own number, recorded a minute apart. */
const crewOf = (...statuses: CrewStatus[]): CrewTally[] =>
  statuses.map((status, index) => ({ status, phone_e164: `+23324123450${index}`, created_at: `2026-11-19T09:0${index}:00Z` }));

describe("the project's facts", () => {
  it("sum up the crew as the client's app does", () => {
    assert.equal(projectFact(false, []), "Not marked as paid outside the app");
    assert.equal(projectFact(true, crewOf("withdrawn", "ran_out")), "Paid outside the app · no crew recorded yet");
    assert.equal(projectFact(true, crewOf("invited", "something_wrong")), "Crew invited · waiting for them to join");
    assert.equal(projectFact(true, crewOf("joined", "invited", "withdrawn")), "1 of 2 have joined");
    assert.equal(projectFact(true, crewOf("joined", "ran_out")), "The whole crew has joined");
    assert.equal(crewCount([]), "None yet");
    assert.equal(crewCount(crewOf("joined", "invited", "ran_out")), "1 of 2 joined");
  });

  it("count people, not records: a number recorded again counts once, by its latest record", () => {
    const kofi = "+233241234567";
    // Kofi said something wasn't right and was recorded again; Ama waits. The later record comes first here.
    const again: CrewTally[] = [
      { status: "joined", phone_e164: kofi, created_at: "2026-11-19T11:00:00Z" },
      { status: "something_wrong", phone_e164: kofi, created_at: "2026-11-19T09:00:00Z" },
      { status: "invited", phone_e164: "+233201234567", created_at: "2026-11-19T12:00:00Z" },
    ];
    assert.equal(projectFact(true, again), "1 of 2 have joined");
    assert.equal(crewCount(again), "1 of 2 joined");
    // Recorded again and not answered yet: still one person, waiting.
    const waiting: CrewTally[] = [
      { status: "something_wrong", phone_e164: kofi, created_at: "2026-11-19T09:00:00.000001Z" },
      { status: "invited", phone_e164: kofi, created_at: "2026-11-19T09:00:01Z" },
    ];
    assert.equal(crewCount(waiting), "0 of 1 joined");
  });

  it("count each cleared record on its own, since it has no number to match", () => {
    const cleared: CrewTally[] = [
      { status: "something_wrong", phone_e164: null, created_at: "2026-11-19T09:00:00Z" },
      { status: "joined", phone_e164: null, created_at: "2026-11-19T10:00:00Z" },
    ];
    assert.equal(projectFact(true, cleared), "1 of 2 have joined");
    assert.equal(crewCount(cleared), "1 of 2 joined");
  });

  it("leave ended contracts out of the crew in play, and say when every contract has ended", () => {
    assert.equal(projectFact(true, crewOf("ended", "joined")), "The whole crew has joined");
    assert.equal(projectFact(true, crewOf("ended", "joined", "invited")), "1 of 2 have joined");
    assert.equal(projectFact(true, crewOf("ended", "withdrawn")), "Every crew contract has ended");
    assert.equal(crewCount(crewOf("ended", "joined")), "1 of 1 joined");
    assert.equal(crewCount(crewOf("ended", "ran_out")), "Contracts ended");
    // Someone whose contract ended and who was recorded again counts by the new record.
    const back: CrewTally[] = [
      { status: "ended", phone_e164: "+233241234567", created_at: "2026-11-19T09:00:00Z" },
      { status: "invited", phone_e164: "+233241234567", created_at: "2026-12-01T09:00:00Z" },
    ];
    assert.equal(projectFact(true, back), "Crew invited · waiting for them to join");
  });

  it("read each record's status with its contract's", () => {
    const at = new Date("2026-11-20T09:00:00Z");
    const confirmed = { status: "confirmed", expires_at: "2026-12-03T09:00:00Z", phone_e164: "+233241234567", created_at: "2026-11-19T09:00:00Z" };
    assert.deepEqual(crewTally(confirmed, at, "active"), { status: "joined", phone_e164: "+233241234567", created_at: "2026-11-19T09:00:00Z" });
    assert.equal(crewTally(confirmed, at, "completed").status, "ended");
    assert.equal(crewTally(confirmed, at).status, "joined");
    assert.equal(crewTally({ ...confirmed, status: "sent", expires_at: "2026-11-20T08:00:00Z" }, at).status, "ran_out");
  });

  it("match each record to the contract it started, by crew_invite_id", () => {
    const at = new Date("2026-11-20T09:00:00Z");
    const confirmed = { status: "confirmed", expires_at: "2026-12-03T09:00:00Z" };
    const records = [
      { ...confirmed, id: "invite-1", phone_e164: "+233241234567", created_at: "2026-11-19T09:00:00Z" },
      { ...confirmed, id: "invite-2", phone_e164: "+233201234567", created_at: "2026-11-19T10:00:00Z" },
    ];
    const contracts = [
      { crew_invite_id: "invite-2", status: "terminated" },
      { crew_invite_id: "invite-1", status: "active" },
      { crew_invite_id: null, status: "completed" },
    ];
    const tallies = crewTallies(records, contracts, at);
    assert.deepEqual(
      tallies.map((tally) => tally.status),
      ["joined", "ended"],
    );
    assert.equal(projectFact(true, tallies), "The whole crew has joined");
    assert.equal(crewCount(tallies), "1 of 1 joined");
  });

  it("name the client as their crew knows them", () => {
    const member = (full_name: string | null, created_at: string, role = "owner", status = "active") => ({ role, status, created_at, profile: { full_name } });
    assert.equal(clientName(null), null);
    assert.equal(clientName({ name: "Mensah Builders", org_members: [member("Akosua Mensah", "2026-11-19T09:00:00Z")] }), "Mensah Builders");
    assert.equal(
      clientName({
        name: null,
        org_members: [member("Ama Owusu", "2026-11-19T10:00:00Z"), member("Akosua Mensah", "2026-11-19T09:00:00Z"), member("Yaw Boateng", "2026-11-19T08:00:00Z", "owner", "removed")],
      }),
      "Akosua Mensah",
    );
    assert.equal(clientName({ name: null, org_members: [member(null, "2026-11-19T09:00:00Z")] }), null);
  });

  it("write the working days as a run or one by one", () => {
    assert.equal(daysText(63), "Mon to Sat");
    assert.equal(daysText(1 + 4 + 16), "Mon, Wed, Fri");
  });
});

describe("the crew statuses", () => {
  it("each pair a word with an icon (DESIGN.md: colour is never the only signal)", () => {
    const statuses: CrewStatus[] = ["invited", "joined", "ended", "something_wrong", "withdrawn", "ran_out"];
    for (const status of statuses) {
      assert.ok(messages.project.crew.status[status], `no word for ${status}`);
      assert.ok(crewStatusIcon[status], `no icon for ${status}`);
    }
    assert.equal(messages.project.crew.status.ended, "Contract ended");
    assert.deepEqual(crewStatusIcon, {
      invited: "hourglass",
      joined: "check-circle",
      ended: "x-circle",
      something_wrong: "warning-circle",
      withdrawn: "x-circle",
      ran_out: "hourglass",
    });
  });
});

describe("the invite text", () => {
  const text = messages.project.invite.text;

  it("names the client, the work and the project, and says to sign in with the number it was sent to", () => {
    assert.equal(
      text({ client: "Akosua Mensah", trade: "Mason", project: "House at Kasoa", area: "Kasoa, Central", link: null }),
      "Akosua Mensah added you to their crew on Kraphtsmen: Mason, House at Kasoa, Kasoa, Central. To check your terms and confirm them, install Kraphtsmen and sign in with this number.",
    );
  });

  it("ends with the install link once there is one, and manages without a name or an area", () => {
    assert.equal(
      text({ client: null, trade: "Labourer", project: "House at Kasoa", area: null, link: "https://example.org/install" }),
      "Your client added you to their crew on Kraphtsmen: Labourer, House at Kasoa. To check your terms and confirm them, install Kraphtsmen and sign in with this number. https://example.org/install",
    );
  });
});

describe("the trade names", () => {
  it("are the app's, word for word, for every trade the app knows", () => {
    const app = JSON.parse(readFileSync(new URL("../../mobile/src/i18n/en-GB.json", import.meta.url), "utf8")) as Record<string, string>;
    const appTrades = Object.entries(app).filter(([key]) => key.startsWith("trade."));
    assert.ok(appTrades.length > 0);
    for (const [key, name] of appTrades) assert.equal(tradeName(key.slice("trade.".length)), name, key);
    assert.equal(Object.keys(messages.trades).length, appTrades.length);
  });
});
