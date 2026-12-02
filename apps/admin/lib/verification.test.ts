import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { comparisonOf, decisionOf, historyOf, moreWaiting, pathsOf, type PersonDocument, type WaitingDocument } from "./verification.ts";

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
