import { formatGhanaDay } from "@workflow-pro/shared";
import Link from "next/link";

import { AdminBar } from "@/app/admin-bar";
import { IdleSignOut } from "@/app/idle-sign-out";
import { areaText, clientName, crewCount, crewTallies } from "@/lib/crew";
import { messages } from "@/lib/messages";
import { requireAdmin } from "@/lib/session";

// Every client's project (P2 build sheet, step 5), read with the admin's own session: the
// database's policies let an admin on a two-factor session read them all. Pilot projects come
// first (the owner's choice of 20 Nov 2026), newest first within each group, so the limit never
// hides one.
export default async function ProjectsPage() {
  const { admin, supabase } = await requireAdmin();
  const projects = admin
    ? await supabase
        .from("projects")
        .select(
          "id, name, is_pilot, created_at, place:places(name, region), organization:organizations(name, org_members(role, status, created_at, profile:profiles(full_name))), crew_invites(id, status, expires_at, phone_e164, created_at), contracts!contracts_project_id_fkey(crew_invite_id, status)",
        )
        .order("is_pilot", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(200)
    : null;
  const now = new Date();

  return (
    <>
      <AdminBar admin={admin} current="projects" />
      <main className="page">
        {!admin ? (
          <p className="block">{messages.dashboard.notAdmin}</p>
        ) : (
          <>
            <h1>{messages.projects.heading}</h1>
            <p className="muted">{messages.projects.intro}</p>
            <section className="block">
              {projects?.error ? (
                <p className="error" role="alert">
                  {messages.projects.loadFailed}
                </p>
              ) : !projects?.data?.length ? (
                <p>{messages.projects.none}</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{messages.projects.columns.project}</th>
                      <th scope="col">{messages.projects.columns.client}</th>
                      <th scope="col">{messages.projects.columns.area}</th>
                      <th scope="col">{messages.projects.columns.pilot}</th>
                      <th scope="col">{messages.projects.columns.crew}</th>
                      <th scope="col">{messages.projects.columns.made}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.data.map((project) => (
                      <tr key={project.id}>
                        <td>
                          <Link href={`/projects/${project.id}`}>{project.name}</Link>
                        </td>
                        <td>{clientName(project.organization) ?? messages.project.noClientName}</td>
                        <td>{areaText(project.place) ?? messages.project.noArea}</td>
                        <td>{project.is_pilot ? messages.projects.pilotYes : messages.projects.pilotNo}</td>
                        {/* People, not records, and only those still in play (lib/crew.ts). */}
                        <td>{crewCount(crewTallies(project.crew_invites, project.contracts, now))}</td>
                        <td>{formatGhanaDay(new Date(project.created_at))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </main>
      <IdleSignOut />
    </>
  );
}
