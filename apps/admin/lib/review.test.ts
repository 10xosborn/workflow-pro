import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canDecideTogether, photoPaths, stretchesOf, stretchPayload, type QueueItem } from "./review.ts";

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

  it("decides a stretch at once only with two or more items and no clock check among their reasons", () => {
    const [late] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), item("b", "c-kofi", "2026-11-24T07:31:00Z", ["late", "far_from_site"])]);
    assert.equal(canDecideTogether(late), true);
    const [clock] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z"), item("b", "c-kofi", "2026-11-24T07:31:00Z", ["clock_set_back"])]);
    assert.equal(canDecideTogether(clock), false);
    const [single] = stretchesOf([item("a", "c-kofi", "2026-11-24T07:30:00Z")]);
    assert.equal(canDecideTogether(single), false);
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
});
