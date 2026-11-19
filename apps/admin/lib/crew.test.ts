import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { clientName, crewCount, crewLine, daysText, projectFact, readCrewForm, tradeName, type CrewRecord } from "./crew.ts";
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

  it("refuses a form whose ids were changed, without blaming a field", () => {
    const read = readCrewForm(form({ ...filled, id: "not-an-id" }));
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
    });
    assert.equal(crewLine(record, new Date("2026-11-19T10:00:00Z")).resendAfter, null);
  });

  it("shows the note of someone who said something's not right, and nothing to do for an answered invite", () => {
    const line = crewLine({ ...record, status: "declined", decline_reason: "We agreed GHS 500 a week." }, new Date("2026-11-20T09:00:00Z"));
    assert.equal(line.status, "something_wrong");
    assert.equal(line.detail, 'Their note: "We agreed GHS 500 a week."');
    assert.equal(line.live, false);
    assert.equal(line.resendAfter, null);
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
});

describe("the project's facts", () => {
  it("sum up the crew as the client's app does", () => {
    assert.equal(projectFact(false, []), "Not marked for the pilot");
    assert.equal(projectFact(true, ["withdrawn", "ran_out"]), "Marked for the pilot · no crew recorded yet");
    assert.equal(projectFact(true, ["invited", "something_wrong"]), "Crew invited · nobody has joined yet");
    assert.equal(projectFact(true, ["joined", "invited", "withdrawn"]), "1 of 2 have joined");
    assert.equal(projectFact(true, ["joined", "ran_out"]), "The whole crew has joined");
    assert.equal(crewCount([]), "None yet");
    assert.equal(crewCount(["joined", "invited", "ran_out"]), "1 of 2 joined");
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

describe("the invite text", () => {
  const text = messages.project.invite.text;

  it("names the client, the work and the project, and says to sign in with the number it was sent to", () => {
    assert.equal(
      text({ client: "Akosua Mensah", trade: "Mason", project: "House at Kasoa", area: "Kasoa, Central", link: null }),
      "Akosua Mensah added you to their crew on WorkFlow Pro: Mason, House at Kasoa, Kasoa, Central. To check your terms and confirm them, install WorkFlow Pro and sign in with this number.",
    );
  });

  it("ends with the install link once there is one, and manages without a name or an area", () => {
    assert.equal(
      text({ client: null, trade: "Labourer", project: "House at Kasoa", area: null, link: "https://example.org/install" }),
      "Your client added you to their crew on WorkFlow Pro: Labourer, House at Kasoa. To check your terms and confirm them, install WorkFlow Pro and sign in with this number. https://example.org/install",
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
