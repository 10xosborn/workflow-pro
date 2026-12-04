import { formatGhanaDay } from "@workflow-pro/shared";

import { AdminBar } from "@/app/admin-bar";
import { CompaniesList, type CompanyView } from "@/app/companies/companies-list";
import { IdleSignOut } from "@/app/idle-sign-out";
import { companiesOf, type OwnerlessRow } from "@/lib/companies";
import { messages } from "@/lib/messages";
import { requireAdmin } from "@/lib/session";

// The Companies page (the owner's answer of 3 Dec 2026), read with the admin's own two-factor
// session: each company whose owner deleted their account with no admin to take over, with the
// members who could be made its owner (admin_ownerless_companies), oldest member first. When one of
// them asks, Kraphtsmen's team makes a member the owner from here.

const words = messages.companies;

const roleName = (role: string) => (Object.hasOwn(words.roles, role) ? words.roles[role as keyof typeof words.roles] : role);

export default async function CompaniesPage() {
  const { admin, supabase } = await requireAdmin();
  const read = admin ? await supabase.rpc("admin_ownerless_companies") : null;
  const companies: CompanyView[] = companiesOf((read?.data ?? []) as OwnerlessRow[]).map((company) => ({
    id: company.id,
    name: company.name ?? words.unnamed,
    members: company.members.map((member) => ({
      id: member.id,
      name: member.name,
      role: roleName(member.role),
      joined: formatGhanaDay(new Date(member.joinedAt)),
    })),
  }));

  return (
    <>
      <AdminBar admin={admin} current="companies" />
      <main className="page">
        {!admin ? (
          <p className="block">{messages.dashboard.notAdmin}</p>
        ) : (
          <>
            <h1>{words.heading}</h1>
            <p className="muted">{words.intro}</p>
            {read?.error ? (
              <p className="error" role="alert">
                {words.loadFailed}
              </p>
            ) : (
              <CompaniesList companies={companies} />
            )}
          </>
        )}
      </main>
      <IdleSignOut />
    </>
  );
}
