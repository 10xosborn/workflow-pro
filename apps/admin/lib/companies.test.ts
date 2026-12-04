import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { companiesOf, ownerReasonMax, readMakeOwnerForm, type OwnerlessRow } from "./companies.ts";

const ids = {
  annor: "50000000-0000-4000-8000-000000000001",
  boateng: "50000000-0000-4000-8000-000000000002",
  yaw: "10000000-0000-4000-8000-000000000001",
  efua: "10000000-0000-4000-8000-000000000002",
  ama: "10000000-0000-4000-8000-000000000003",
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const row = (org: string, name: string, member: string, memberName: string | null, role: string, joined: string): OwnerlessRow => ({
  org_id: org,
  org_name: name,
  member_id: member,
  member_name: memberName,
  member_role: role,
  joined_at: joined,
});

describe("companiesOf", () => {
  it("groups the members under their company, in the order the database gave", () => {
    const companies = companiesOf([
      row(ids.annor, "Annor Builders Ltd", ids.yaw, "Yaw Boateng", "hiring_manager", "2026-11-10T09:00:00Z"),
      row(ids.annor, "Annor Builders Ltd", ids.efua, null, "site_supervisor", "2026-11-12T09:00:00Z"),
      row(ids.boateng, "Boateng Joinery", ids.ama, "Ama Asante", "admin", "2026-11-01T09:00:00Z"),
    ]);
    assert.deepEqual(
      companies.map((company) => [company.name, company.members.map((member) => member.name ?? "-")]),
      [
        ["Annor Builders Ltd", ["Yaw Boateng", "-"]],
        ["Boateng Joinery", ["Ama Asante"]],
      ],
    );
    assert.equal(companies[0].members[1].role, "site_supervisor");
  });

  it("gives nothing for no rows", () => {
    assert.deepEqual(companiesOf([]), []);
  });
});

describe("readMakeOwnerForm", () => {
  it("reads the company, the member and the trimmed reason", () => {
    const read = readMakeOwnerForm(form({ orgId: ids.annor, profileId: ids.yaw, reason: "  Asked by phone on 4 Dec; checked his Ghana Card.  " }));
    assert.deepEqual(read.ok && read.value, { orgId: ids.annor, profileId: ids.yaw, reason: "Asked by phone on 4 Dec; checked his Ghana Card." });
  });

  it("asks for a reason the database accepts, and keeps what was typed", () => {
    for (const reason of ["   ", "x".repeat(ownerReasonMax + 1), "Asked by phone\nby Yaw"]) {
      const read = readMakeOwnerForm(form({ orgId: ids.annor, profileId: ids.yaw, reason }));
      assert.equal(read.ok, false);
      assert.deepEqual(!read.ok && read.problems, ["reason"]);
      assert.equal(read.values.reason, reason);
    }
    assert.equal(readMakeOwnerForm(form({ orgId: ids.annor, profileId: ids.yaw, reason: "x".repeat(ownerReasonMax) })).ok, true);
  });

  it("refuses a form that lost its ids, with no field to blame", () => {
    const read = readMakeOwnerForm(form({ orgId: "not-an-id", profileId: ids.yaw, reason: "Asked by phone" }));
    assert.equal(read.ok, false);
    assert.deepEqual(!read.ok && read.problems, []);
  });
});
