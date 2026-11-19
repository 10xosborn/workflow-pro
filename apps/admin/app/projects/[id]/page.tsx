import { crewStatus, workingDaysFrom } from "@workflow-pro/shared";
import Link from "next/link";

import { AdminBar } from "@/app/admin-bar";
import { IdleSignOut } from "@/app/idle-sign-out";
import { resendInvite, setPilotMark, withdrawInvite } from "@/app/projects/actions";
import { areaText, clientName, crewLine, daysText, hhmm, isUuid, projectFact, tradeName } from "@/lib/crew";
import { installPageUrl } from "@/lib/env";
import { messages } from "@/lib/messages";
import { requireAdmin } from "@/lib/session";

import { ActionButton } from "./action-button";
import { CopyText } from "./copy-text";
import { CrewForm } from "./crew-form";

const words = messages.project;

// One project's pilot page (P2 build sheet, step 5): its details, the pilot mark, and its crew,
// each with where they've got to, resend and withdraw for those not yet answered, and the invite
// texts to send by WhatsApp until the SMS sender ID exists. Then the form that records a person.
export default async function ProjectPage(props: PageProps<"/projects/[id]">) {
  const { id } = await props.params;
  const { admin, supabase } = await requireAdmin();
  if (!admin) return <Frame admin={false}>{<p className="block">{messages.dashboard.notAdmin}</p>}</Frame>;
  if (!isUuid(id)) return <Frame admin>{<p className="block">{words.missing}</p>}</Frame>;

  const [project, crew, trades] = await Promise.all([
    supabase
      .from("projects")
      .select(
        "id, name, address_text, ghanapost_gps, working_days, working_hours_start, working_hours_end, is_pilot, status, place:places(name, region), organization:organizations(name, org_members(role, status, created_at, profile:profiles(full_name)))",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("crew_invites")
      .select(
        "id, name_given, phone_e164, status, pay_basis, daily_rate_pesewas, weekly_wage_pesewas, working_days, hours_start, hours_end, start_date, sent_at, expires_at, decline_reason, trade:trades(glyph_key)",
      )
      .eq("project_id", id)
      // In the order they were recorded: a resend moves sent_at, not the person's place in the list.
      .order("created_at"),
    supabase.from("trades").select("id, glyph_key").eq("active", true).order("sort"),
  ]);
  if (project.error || crew.error || trades.error) {
    return (
      <Frame admin>
        <p className="block error" role="alert">
          {words.loadFailed}
        </p>
      </Frame>
    );
  }
  if (!project.data) return <Frame admin>{<p className="block">{words.missing}</p>}</Frame>;

  const p = project.data;
  const now = new Date();
  const open = p.status === "active";
  const client = clientName(p.organization);
  const area = areaText(p.place);
  const lines = crew.data.map((record) => crewLine(record, now));
  const live = lines.filter((line) => line.live);
  const link = installPageUrl();

  return (
    <Frame admin>
      <p>
        <Link href="/projects">{words.back}</Link>
      </p>
      <h1>{p.name}</h1>

      <section className="block">
        <dl className="facts">
          <Fact label={words.details.client} value={client ?? words.noClientName} />
          <Fact label={words.details.area} value={area ?? words.noArea} />
          {p.ghanapost_gps ? <Fact label={words.details.ghanaPost} value={p.ghanapost_gps} /> : null}
          {p.address_text ? <Fact label={words.details.directions} value={p.address_text} /> : null}
          <Fact label={words.details.days} value={daysText(p.working_days)} />
          <Fact label={words.details.hours} value={words.hours(hhmm(p.working_hours_start), hhmm(p.working_hours_end))} />
        </dl>
      </section>

      <section className="block">
        <h2>{words.pilot.heading}</h2>
        {!open ? <p>{words.refusals.project_closed}</p> : <p>{p.is_pilot ? words.pilot.on : words.pilot.off}</p>}
        {p.is_pilot && lines.length > 0 ? <p className="muted">{words.pilot.locked}</p> : null}
        {/* Taking the mark off is allowed only before any crew record, and asks first. */}
        {open && p.is_pilot && lines.length === 0 ? (
          <ActionButton action={setPilotMark} fields={{ projectId: p.id }} label={words.pilot.unmark} confirm={{ label: words.pilot.unmarkConfirm, keep: words.crew.keep }} />
        ) : null}
      </section>

      <section className="block">
        <h2>{words.crew.heading}</h2>
        {lines.length === 0 ? (
          <p>{words.crew.none}</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{words.crew.columns.name}</th>
                  <th scope="col">{words.crew.columns.phone}</th>
                  <th scope="col">{words.crew.columns.trade}</th>
                  <th scope="col">{words.crew.columns.pay}</th>
                  <th scope="col">{words.crew.columns.when}</th>
                  <th scope="col">{words.crew.columns.starts}</th>
                  <th scope="col">{words.crew.columns.status}</th>
                  <th scope="col">{words.crew.columns.actions}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.id}>
                    <td className="nowrap">{line.name ?? <span className="muted">{words.crew.nameRemoved}</span>}</td>
                    <td className="nowrap">{line.phone ?? ""}</td>
                    <td>{line.trade}</td>
                    <td className="nowrap">{line.pay}</td>
                    <td>{line.when}</td>
                    <td className="nowrap">{line.starts}</td>
                    <td className="status-cell">
                      <span className={`pill pill-${line.status}`}>{words.crew.status[line.status]}</span>
                      {line.detail ? <span className="detail">{line.detail}</span> : null}
                    </td>
                    <td>
                      {open && line.live ? (
                        <div className="row-actions">
                          <ActionButton
                            action={resendInvite}
                            fields={{ inviteId: line.id }}
                            label={line.resendAfter ? words.crew.resendAfter(line.resendAfter) : words.crew.resend}
                            kind="small"
                            disabled={line.resendAfter !== null}
                          />
                          <ActionButton
                            action={withdrawInvite}
                            fields={{ inviteId: line.id }}
                            label={words.crew.withdraw}
                            kind="small"
                            confirm={{ label: words.crew.withdrawConfirm, keep: words.crew.keep }}
                          />
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {open && live.length > 0 ? (
        <section className="block">
          <h2>{words.invite.heading}</h2>
          <p className="muted">{words.invite.intro}</p>
          {link === null ? <p className="notice">{words.invite.noLink}</p> : null}
          {live.map((line) => (
            <CopyText
              key={line.id}
              id={line.id}
              name={line.name ?? words.crew.nameRemoved}
              text={words.invite.text({ client, trade: line.trade, project: p.name, area, link })}
            />
          ))}
        </section>
      ) : null}

      {/* Before the mark, the pilot block says to mark it first, and the sticky bar holds "Mark for the pilot". */}
      {open && p.is_pilot ? (
        <CrewForm
          projectId={p.id}
          formId={crypto.randomUUID()}
          trades={trades.data.map((trade) => ({ id: trade.id, name: tradeName(trade.glyph_key) }))}
          defaults={{ days: workingDaysFrom(p.working_days), hoursStart: hhmm(p.working_hours_start), hoursEnd: hhmm(p.working_hours_end) }}
        />
      ) : null}

      {/* DESIGN.md: on a desktop detail page the slab becomes a sticky action bar, with one fact and at most one orange action. */}
      <div className="action-bar">
        <p>{projectFact(p.is_pilot, crew.data.map((record) => crewStatus(record.status, record.expires_at, now)))}</p>
        {open && !p.is_pilot ? <ActionButton action={setPilotMark} fields={{ projectId: p.id, mark: "on" }} label={words.pilot.mark} kind="primary" /> : null}
      </div>
    </Frame>
  );
}

function Frame({ admin, children }: { admin: boolean; children: React.ReactNode }) {
  return (
    <>
      <AdminBar admin={admin} current="projects" />
      <main className="page">{children}</main>
      <IdleSignOut />
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
