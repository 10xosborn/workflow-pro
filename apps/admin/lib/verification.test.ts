import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  companyHistoryOf,
  companyRejectCodes,
  comparisonOf,
  decisionOf,
  enteredFor,
  historyOf,
  moreWaiting,
  pathsOf,
  type CompanyDocument,
  type PersonDocument,
  type WaitingCompanyDocument,
  type WaitingDocument,
} from "./verification.ts";

const waiting = (overrides: Partial<WaitingDocument>): WaitingDocument => ({
  id: "card",
  version: 1,
  type: "ghana_card",
  label: null,
  front_path: "kofi/front.jpg",
  back_path: "kofi/back.jpg",
  expires_on: null,
  created_at: "2026-12-01T09:00:00Z",
  owner_profile_id: "kofi",
  owner: { full_name: "Kofi Mensah" },
  ...overrides,
});

const theirs = (overrides: Partial<PersonDocument>): PersonDocument => ({
  id: "doc",
  type: "selfie",
  label: null,
  status: "pending",
  reject_code: null,
  front_path: "kofi/selfie.jpg",
  files_deleted_at: null,
  created_at: "2026-12-01T09:05:00Z",
  reviewed_at: null,
  owner_profile_id: "kofi",
  ...overrides,
});

describe("the verification queue", () => {
  it("puts an ID beside the person's newest selfie still kept, and a selfie beside their ID", () => {
    const old = theirs({ id: "old", status: "rejected", created_at: "2026-11-01T09:00:00Z" });
    const selfie = theirs({ id: "selfie" });
    const gone = theirs({ id: "gone", status: "approved", front_path: null, created_at: "2026-12-02T09:00:00Z" });
    assert.equal(comparisonOf(waiting({}), [old, selfie, gone])?.id, "selfie");
    const card = theirs({ id: "card", type: "ghana_card", front_path: "kofi/front.jpg" });
    assert.equal(comparisonOf(waiting({ id: "selfie", type: "selfie", back_path: null }), [card, selfie])?.id, "card");
    assert.equal(comparisonOf(waiting({ id: "cert", type: "nvti_cert", back_path: null }), [selfie, card]), null);
  });

  it("shows the person's earlier decisions, newest first, without the waiting ones", () => {
    const first = theirs({ id: "first", status: "rejected", created_at: "2026-11-01T09:00:00Z" });
    const second = theirs({ id: "second", type: "nvti_cert", status: "approved", created_at: "2026-11-20T09:00:00Z" });
    assert.deepEqual(historyOf(waiting({}), [first, theirs({ id: "waiting" }), second]).map((d) => d.id), ["second", "first"]);
  });

  it("signs every photo once", () => {
    const selfie = theirs({ id: "selfie" });
    assert.deepEqual(pathsOf([waiting({}), waiting({ id: "other", front_path: "kofi/front.jpg", back_path: null })], [selfie, selfie, null]).sort(), [
      "kofi/back.jpg",
      "kofi/front.jpg",
      "kofi/selfie.jpg",
    ]);
  });

  it("sends an approval with no reason, and a rejection with one, and a note for other", () => {
    assert.deepEqual(decisionOf({ decision: "approved", rejectCode: "blurred", note: "x" }), { ok: true, value: { decision: "approved", rejectCode: null, note: null } });
    assert.deepEqual(decisionOf({ decision: "", rejectCode: "", note: "" }), { ok: false, problem: "decision" });
    assert.deepEqual(decisionOf({ decision: "rejected", rejectCode: "", note: "" }), { ok: false, problem: "reason" });
    assert.deepEqual(decisionOf({ decision: "rejected", rejectCode: "other", note: "  " }), { ok: false, problem: "note" });
    assert.deepEqual(decisionOf({ decision: "rejected", rejectCode: "glare", note: " " }), { ok: true, value: { decision: "rejected", rejectCode: "glare", note: null } });
    assert.deepEqual(decisionOf({ decision: "rejected", rejectCode: "other", note: " Someone else's card " }), {
      ok: true,
      value: { decision: "rejected", rejectCode: "other", note: "Someone else's card" },
    });
  });
});

// Regression: the queue showed the oldest 50 without saying more were waiting.
// Found by /review on 2026-12-02
describe("the queue's size", () => {
  it("says more are waiting only when the count passes what's shown", () => {
    assert.equal(moreWaiting(50, 51), true);
    assert.equal(moreWaiting(50, 50), false);
    assert.equal(moreWaiting(3, 3), false);
    assert.equal(moreWaiting(50, null), false);
  });
});

// Combined slice 1: a company's documents, each beside what the company entered.
describe("a company's documents in the queue", () => {
  const waitingCompany = (overrides: Partial<WaitingCompanyDocument>): WaitingCompanyDocument => ({
    id: "reg",
    version: 1,
    type: "business_registration",
    label: null,
    front_path: "adwoa/reg.jpg",
    back_path: null,
    expires_on: null,
    created_at: "2026-12-03T09:00:00Z",
    org_id: "org-1",
    org: { name: "Mensah Builders Ltd", registration_number: "CS123456789", tin: "C0012345678" },
    uploader: { full_name: "Adwoa Mensah" },
    ...overrides,
  });
  const decided = (overrides: Partial<CompanyDocument>): CompanyDocument => ({
    id: "old",
    type: "tin_certificate",
    status: "rejected",
    reject_code: "blurred",
    files_deleted_at: null,
    created_at: "2026-12-01T09:00:00Z",
    reviewed_at: "2026-12-01T12:00:00Z",
    org_id: "org-1",
    ...overrides,
  });

  it("shows the name, and the number the certificate carries, as the company entered them", () => {
    assert.deepEqual(enteredFor(waitingCompany({})), [
      { field: "name", value: "Mensah Builders Ltd" },
      { field: "registration", value: "CS123456789" },
    ]);
    assert.deepEqual(enteredFor(waitingCompany({ type: "tin_certificate" })), [
      { field: "name", value: "Mensah Builders Ltd" },
      { field: "tin", value: "C0012345678" },
    ]);
    assert.deepEqual(enteredFor(waitingCompany({ type: "director_id", org: { name: "Mensah Builders Ltd", registration_number: null, tin: null } })), [
      { field: "name", value: "Mensah Builders Ltd" },
    ]);
    assert.deepEqual(enteredFor(waitingCompany({ type: "tin_certificate", org: { name: null, registration_number: null, tin: null } })), []);
  });

  it("shows the company's earlier decisions, newest first, and no other company's", () => {
    const older = decided({ id: "older", created_at: "2026-11-01T09:00:00Z" });
    const newer = decided({ id: "newer", type: "business_registration", status: "approved", reject_code: null });
    const elsewhere = decided({ id: "elsewhere", org_id: "org-2" });
    const waiting = decided({ id: "waiting", status: "pending" });
    assert.deepEqual(companyHistoryOf(waitingCompany({}), [older, elsewhere, waiting, newer]).map((d) => d.id), ["newer", "older"]);
  });

  it("offers no selfie reason for a company's document, and signs its photos with the rest", () => {
    assert.equal(companyRejectCodes.includes("selfie_mismatch"), false);
    assert.equal(companyRejectCodes.includes("name_mismatch"), true);
    assert.deepEqual(pathsOf([waiting({ back_path: null }), waitingCompany({ back_path: "adwoa/back.jpg" })], [null]).sort(), ["adwoa/back.jpg", "adwoa/reg.jpg", "kofi/front.jpg"]);
  });
});
