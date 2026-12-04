"use client";

import { useState } from "react";

import { messages } from "@/lib/messages";

import { MemberRow } from "./member-row";

const words = messages.companies;

export type MemberView = { id: string; name: string | null; role: string; joined: string };
export type CompanyView = { id: string; name: string; members: MemberView[] };

/**
 * The companies with no owner, each with its members in a table. One make-owner form is open at a
 * time, so the open form holds the page's one orange action. After a member is made the owner, the
 * notice stays here while the page reads the list again and the company leaves it.
 */
export function CompaniesList({ companies }: { companies: CompanyView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  return (
    <>
      {done ? (
        <p className="notice" role="status">
          {done}
        </p>
      ) : null}
      {companies.length === 0 ? (
        <section className="block">
          <p>{words.none}</p>
        </section>
      ) : (
        companies.map((company) => (
          <section key={company.id} className="block" aria-labelledby={`company-${company.id}`}>
            <h2 id={`company-${company.id}`}>{company.name}</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{words.columns.name}</th>
                    <th scope="col">{words.columns.role}</th>
                    <th scope="col">{words.columns.joined}</th>
                    <th scope="col">{words.columns.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {company.members.map((member) => {
                    const key = `${company.id}:${member.id}`;
                    return (
                      <MemberRow
                        key={key}
                        orgId={company.id}
                        company={company.name}
                        member={member}
                        open={open === key}
                        onOpen={() => {
                          setDone(null);
                          setOpen(key);
                        }}
                        onClose={() => setOpen(null)}
                        onDone={(line) => {
                          setOpen(null);
                          setDone(line);
                        }}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}
