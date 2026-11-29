import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { adminAccess } from "./access.ts";

describe("who may see the admin panel", () => {
  it("sends someone without a session to sign in", () => {
    assert.equal(adminAccess(null), "sign-in");
    assert.equal(adminAccess({}), "sign-in");
  });

  it("asks for the authenticator code until the session is two-factor, admin or not", () => {
    assert.equal(adminAccess({ sub: "u1", aal: "aal1", wfp_admin: true }), "second-factor");
    assert.equal(adminAccess({ sub: "u1", aal: "aal1" }), "second-factor");
  });

  it("lets in an admin on a two-factor session", () => {
    assert.equal(adminAccess({ sub: "u1", aal: "aal2", wfp_admin: true }), "admin");
  });

  it("keeps out a two-factor session without the admin claim, or with a claim that isn't true", () => {
    assert.equal(adminAccess({ sub: "u1", aal: "aal2" }), "not-admin");
    assert.equal(adminAccess({ sub: "u1", aal: "aal2", wfp_admin: "true" }), "not-admin");
  });
});
