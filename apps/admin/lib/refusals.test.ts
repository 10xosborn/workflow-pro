// Every refusal the panel's commands can send has a line in the panel's words
// (messages.project.refusals), so the admin reads what happened instead of "That didn't work. Try
// again." The commands are the ones the panel calls (`.rpc("...")` under app/ and lib/), each read at
// its latest definition in supabase/migrations, with the codes of the functions it calls in turn;
// admin_required comes from the server actions' own access check too.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { messages } from "./messages.ts";

const root = new URL("../../../", import.meta.url);
const read = (url: URL) => readFileSync(url, "utf8").replace(/\r\n/g, "\n");

/** Each function's body at its latest definition, by schema and name: a later migration's replaces an earlier one's, and a drop removes it. */
function latestBodies(migrations: string[]): Map<string, string> {
  const bodies = new Map<string, string>();
  const statement =
    /create\s+(?:or\s+replace\s+)?function\s+([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)\s*\([\s\S]*?\$\$([\s\S]*?)\$\$|drop\s+function\s+(?:if\s+exists\s+)?([a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)/gi;
  for (const sql of migrations) {
    for (const match of sql.matchAll(statement)) {
      if (match[1]) bodies.set(match[1].toLowerCase(), match[2]);
      else bodies.delete(match[3].toLowerCase());
    }
  }
  return bodies;
}

/** The codes a function passes to private.wfp_refuse, its own and those of every function it calls that the migrations define. */
function refusalsOf(name: string, bodies: Map<string, string>, seen = new Set<string>()): Set<string> {
  const codes = new Set<string>();
  const body = bodies.get(name);
  if (body === undefined || seen.has(name)) return codes;
  seen.add(name);
  for (const match of body.matchAll(/private\.wfp_refuse\(\s*'([a-z_]+)'/g)) codes.add(match[1]);
  for (const match of body.matchAll(/\b((?:private|public)\.[a-z_][a-z0-9_]*)\s*\(/g)) {
    const callee = match[1].toLowerCase();
    if (callee !== "private.wfp_refuse") for (const code of refusalsOf(callee, bodies, seen)) codes.add(code);
  }
  return codes;
}

/** The codes with no line among `lines`. */
const missingLines = (codes: Iterable<string>, lines: object) => [...codes].filter((code) => !Object.hasOwn(lines, code)).sort();

/** The database commands the panel's code calls. */
function panelCommands(): Set<string> {
  const commands = new Set<string>();
  for (const folder of ["apps/admin/app/", "apps/admin/lib/"]) {
    const at = new URL(folder, root);
    for (const file of readdirSync(at, { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
      for (const match of read(new URL(file.replaceAll("\\", "/"), at)).matchAll(/\.rpc\(\s*["']([a-z_][a-z0-9_]*)["']/g)) commands.add(match[1]);
    }
  }
  return commands;
}

const migrationsAt = new URL("supabase/migrations/", root);
const migrations = readdirSync(migrationsAt)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .map((name) => read(new URL(name, migrationsAt)));

describe("the panel's refusal lines", () => {
  const bodies = latestBodies(migrations);
  const commands = panelCommands();

  it("can find the commands the panel calls, and each one's definition", () => {
    for (const command of ["set_project_pilot", "invite_crew_member", "resend_crew_invite", "withdraw_crew_invite", "end_contract"]) {
      assert.ok(commands.has(command), `the panel doesn't call ${command}`);
    }
    for (const command of commands) {
      assert.ok(bodies.has(`public.${command}`), `no migration defines public.${command}`);
      assert.ok(refusalsOf(`public.${command}`, bodies).size > 0, `found no refusals in public.${command}`);
    }
  });

  it("cover every code those commands send, and admin_required", () => {
    const sent = new Set(["admin_required"]);
    for (const command of commands) for (const code of refusalsOf(`public.${command}`, bodies)) sent.add(code);
    assert.deepEqual(missingLines(sent, messages.project.refusals), []);
    for (const code of sent) assert.ok(messages.project.refusals[code as keyof typeof messages.project.refusals].length > 0, `the line for ${code} is empty`);
  });
});

describe("the refusal reader", () => {
  const earlier = `create or replace function public.cmd(p_id uuid)
returns void
language plpgsql
as $$
begin
  perform private.wfp_refuse('old_code', 400);
end;
$$;
create function private.gone() returns void language plpgsql as $$ begin perform private.wfp_refuse('gone_code', 400); end; $$;`;
  const later = `create or replace function private.lock_it(p_id uuid)
returns void
language plpgsql
as $$
begin
  perform private.wfp_refuse('helper_code', 404);
  perform private.lock_it(p_id);
end;
$$;
drop function private.gone();
create or replace function public.cmd(p_id uuid)
returns void
language plpgsql
as $$
begin
  perform private.lock_it(p_id);
  perform private.gone();
  insert into public.crew_invites (id) values (p_id);
  perform private.wfp_refuse(
    'new_code', 409);
end;
$$;`;

  it("reads a command at its latest definition, with the codes of the functions it calls", () => {
    const bodies = latestBodies([earlier, later]);
    assert.deepEqual([...refusalsOf("public.cmd", bodies)].sort(), ["helper_code", "new_code"]);
    assert.equal(bodies.has("private.gone"), false);
  });

  it("finds the codes with no line, so the check fails for one", () => {
    assert.deepEqual(missingLines(["new_code", "helper_code", "admin_required"], { admin_required: "Sign in again." }), ["helper_code", "new_code"]);
    assert.deepEqual(missingLines(["admin_required"], { admin_required: "Sign in again." }), []);
  });
});
