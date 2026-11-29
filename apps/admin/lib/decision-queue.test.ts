import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decisionQueue } from "./decision-queue.ts";

/** A queue on a clock the test moves, whose sends the test answers. */
function setUp(answer: (payload: string) => Promise<string> = async (payload) => `sent ${payload}`) {
  let time = Date.parse("2026-11-24T09:00:00Z");
  const sent: string[] = [];
  let ticking = 0;
  const queue = decisionQueue<string, string>({
    send: async (payload) => {
      sent.push(payload);
      return answer(payload);
    },
    failed: () => "failed",
    undoMs: 10_000,
    now: () => time,
    every: () => {
      ticking += 1;
      return () => {
        ticking -= 1;
      };
    },
  });
  return { queue, sent, advance: (ms: number) => (time += ms), ticking: () => ticking };
}

describe("the decisions waiting out their undo", () => {
  it("sends a decision only once its 10 seconds have passed, and counts them down", async () => {
    const { queue, sent, advance } = setUp();
    queue.queue("item-1", "accept item 1", "accepted");
    assert.deepEqual(queue.countdown("item-1"), { decision: "accepted", left: 10 });
    advance(9_000);
    await queue.flush();
    assert.deepEqual(sent, []);
    assert.deepEqual(queue.countdown("item-1"), { decision: "accepted", left: 1 });
    advance(1_000);
    await queue.flush();
    assert.deepEqual(sent, ["accept item 1"]);
    assert.equal(queue.countdown("item-1"), null);
    assert.equal(queue.result("item-1"), "sent accept item 1");
  });

  it("sends nothing that was undone", async () => {
    const { queue, sent, advance } = setUp();
    queue.queue("item-1", "accept item 1", "accepted");
    advance(4_000);
    queue.undo("item-1");
    advance(10_000);
    await queue.flush();
    assert.deepEqual(sent, []);
    assert.equal(queue.waiting(), false);
  });

  it("keeps a decision counting down for a form that mounts again, and keeps its answer for it", async () => {
    const { queue, advance } = setUp(async () => "stretch_changed");
    queue.queue("stretch-a,b", "the stretch", "rejected");
    // The form goes and comes back (nothing about it is held in the form): it asks by its key.
    advance(6_000);
    assert.deepEqual(queue.countdown("stretch-a,b"), { decision: "rejected", left: 4 });
    advance(4_000);
    await queue.flush();
    assert.equal(queue.result("stretch-a,b"), "stretch_changed");
  });

  it("marks a decision as sending while its answer is on its way, and gives the failure line if sending throws", async () => {
    let finish: () => void = () => {};
    const { queue, advance } = setUp(
      (payload) =>
        new Promise((resolve, reject) => {
          finish = () => (payload === "throws" ? reject(new Error("offline")) : resolve("ok"));
        }),
    );
    queue.queue("item-1", "throws", "accepted");
    advance(10_000);
    const flushing = queue.flush();
    assert.equal(queue.sending("item-1"), true);
    finish();
    await flushing;
    assert.equal(queue.sending("item-1"), false);
    assert.equal(queue.result("item-1"), "failed");
  });

  it("forgets the last answer when the form makes a new decision", async () => {
    const { queue, advance } = setUp();
    queue.queue("item-1", "first", "accepted");
    advance(10_000);
    await queue.flush();
    queue.queue("item-1", "second", "rejected");
    assert.equal(queue.result("item-1"), undefined);
  });

  it("ticks only while something waits or is sending", async () => {
    const { queue, advance, ticking } = setUp();
    assert.equal(ticking(), 0);
    queue.queue("item-1", "one", "accepted");
    queue.queue("item-2", "two", "accepted");
    assert.equal(ticking(), 1);
    advance(10_000);
    await queue.flush();
    assert.equal(ticking(), 0);
  });

  it("tells the page when a decision still waits, so it can ask before the tab closes", () => {
    const { queue } = setUp();
    assert.equal(queue.waiting(), false);
    queue.queue("item-1", "one", "accepted");
    assert.equal(queue.waiting(), true);
  });

  it("lets a form follow every change", async () => {
    const { queue, advance } = setUp();
    let seen = 0;
    const stop = queue.subscribe(() => (seen += 1));
    queue.queue("item-1", "one", "accepted");
    advance(10_000);
    await queue.flush();
    stop();
    queue.queue("item-2", "two", "accepted");
    assert.equal(seen >= 3, true);
    const before = seen;
    queue.undo("item-2");
    assert.equal(seen, before);
  });
});
