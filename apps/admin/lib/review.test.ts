import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canDecideTogether, photoPaths, shownReasons, stretchesOf, stretchPayload, type QueueItem } from "./review.ts";

const item = (id: string, contract: string, received: string, reasons: string[] = ["late"], extra: Partial<QueueItem> = {}): QueueItem => ({
  id,
  version: 1,
  subject: "check_in",
  reasons,
  created_at: received,
  contract_id: contract,
  project_id: "p-1",
  project_name: "House at Kasoa",
  worker_name: contract === "c-kofi" ? "Kofi" : "Ama",
  capture: { id: `cap-${id}`, device_at: received, received_at: received, ghana_date: received.slice(0, 10), flags: reasons },
  ...extra,
});

describe("the review queue's stretches", () => {
  it("groups each crew member's items that arrived together, and splits after 30 minutes apart", () => {
    const stretches = stretchesOf([
      item("a", "c-kofi", "2026-11-24T07:30:00Z"),
      item("b", "c-kofi", "2026-11-24T07:31:00Z"),
      item("c", "c-ama", "2026-11-24T08:00:00Z"),
      item("d", "c-kofi", "2026-11-24T09:00:00Z"),
    ]);
    assert.deepEqual(
      stretches.map((stretch) => [stretch.workerName, stretch.items.map((each) => each.id)]),
      [
        ["Kofi", ["a", "b"]],
        ["Ama", ["c"]],
        ["Kofi", ["d"]],
      ],
    );
  });

  it("keys a stretch by its latest item, so deciding its items from the top leaves the key alone", () => {
    const arrived = [item("a", "c-kofi", "2026-11-24T07:30:00Z"), item("b", "c-kofi", "2026-11-24T07:31:00Z"), item("c", "c-kofi", "2026-11-24T07:32:00Z")];
    assert.deepEqual(stretchesOf(arrived).map((stretch) => stretch.key), ["c"]);
    assert.deepEqual(stretchesOf(arrived.slice(1)).map((stretch) => stretch.key), ["c"]);
  });

  it("decides a stretch at once only with two or more items and no clock check among their reasons", () => {
    const [late] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), item("b", "c-kofi", "2026-11-24T07:31:00Z", ["late", "far_from_site"])]);
    assert.equal(canDecideTogether(late), true);
    const [clock] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), item("b", "c-kofi", "2026-11-24T07:31:00Z", ["clock_set_back"])]);
    assert.equal(canDecideTogether(clock), false);
    const [single] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z")]);
    assert.equal(canDecideTogether(single), false);
  });

  it("keeps a stretch out of one decision when a check-in's photo failed its own clock check", () => {
    const withPhoto = (flags: string[]) =>
      item("b", "c-kofi", "2026-11-24T07:31:00Z", ["late"], {
        capture: { id: "ci-b", device_at: "2026-11-23T07:00:00Z", received_at: "2026-11-24T07:31:00Z", ghana_date: "2026-11-23", flags: [], photos: [{ id: "p-1", path: "c/p-1.jpg", device_at: "2026-11-23T09:00:00Z", spot_name: "Front wall", flags }] },
      });
    const [late] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), withPhoto(["late"])]);
    assert.equal(canDecideTogether(late), true);
    const [clock] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), withPhoto(["late", "clock_set_back"])]);
    assert.equal(canDecideTogether(clock), false);
  });

  it("sends the ids and versions the queue showed", () => {
    const [stretch] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z", ["late"], { version: 3 }), item("b", "c-kofi", "2026-11-24T07:31:00Z")]);
    assert.deepEqual(stretchPayload(stretch), [
      { id: "a", version: 3 },
      { id: "b", version: 1 },
    ]);
  });

  it("lists each photo path once, a photo item's own and a check-in's photos", () => {
    const checkIn = item("a", "c-kofi", "2026-11-24T07:30:00Z");
    checkIn.capture!.photos = [{ id: "p-1", path: "c-kofi/p-1.jpg", device_at: "2026-11-23T15:30:00Z", spot_name: "Front wall" }];
    const photo = item("b", "c-kofi", "2026-11-24T07:31:00Z", ["late"], { subject: "photo" });
    photo.capture!.path = "c-kofi/p-2.jpg";
    const repeat = item("c", "c-kofi", "2026-11-24T07:32:00Z", ["late"], { subject: "photo" });
    repeat.capture!.path = "c-kofi/p-2.jpg";
    assert.deepEqual(photoPaths([checkIn, photo, repeat]), ["c-kofi/p-1.jpg", "c-kofi/p-2.jpg"]);
  });

  // FINDING-017 (/design-review, 28 Nov 2026): one slow clock read as two problems.
  it("shows one line per cause: a clock out names the send-time mismatch too", () => {
    assert.deepEqual(shownReasons(["clock_out", "online_mismatch"]), ["clock_out"]);
    assert.deepEqual(shownReasons(["online_mismatch"]), ["online_mismatch"]);
    assert.deepEqual(shownReasons(["late", "clock_out", "test_location"]), ["late", "clock_out", "test_location"]);
  });
});
