import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { idleCookie, idleCookieOptions, idleSignOutDue, sessionCookies } from "./idle.ts";

// PLAN.md section 13: an admin is signed out after 30 minutes without activity, closed browser or
// not. The browser drops the idle cookie 30 minutes after the last request renewed it.
describe("the admin panel's idle sign-out", () => {
  it("ends a session that comes without the idle cookie: 30 minutes or more since the last request", () => {
    assert.equal(idleSignOutDue(["sb-127-auth-token"]), true);
    assert.equal(idleSignOutDue(["sb-127-auth-token.0", "sb-127-auth-token.1"]), true);
  });

  it("keeps a session the idle cookie still vouches for", () => {
    assert.equal(idleSignOutDue(["sb-127-auth-token", idleCookie]), false);
  });

  it("has nothing to end without a session, whatever else the browser sends", () => {
    assert.equal(idleSignOutDue([]), false);
    assert.equal(idleSignOutDue([idleCookie]), false);
    assert.equal(idleSignOutDue(["sb-127-auth-token-code-verifier"]), false);
  });

  // A sign-out that can't reach Auth leaves the session cookies, so the panel clears them itself.
  it("names the session's cookies to clear, whole or in chunks, and nothing else", () => {
    assert.deepEqual(sessionCookies(["sb-127-auth-token.0", "sb-127-auth-token.1", "sb-127-auth-token-code-verifier", idleCookie]), [
      "sb-127-auth-token.0",
      "sb-127-auth-token.1",
    ]);
  });

  it("is a server-only cookie that lasts 30 minutes from each request", () => {
    assert.equal(idleCookieOptions.httpOnly, true);
    assert.equal(idleCookieOptions.maxAge, 30 * 60);
  });
});
