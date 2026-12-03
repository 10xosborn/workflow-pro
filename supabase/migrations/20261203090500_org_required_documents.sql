-- Combined slice 1, part 3 (continued): where a company's required documents stand, for its owner and
-- admins (docs/slices/c1-employers-and-projects.md, step 1; PLAN.md section 8). A director's ID is
-- seen only by whoever added it and the platform admin (documents_select), so the company's other
-- editors can't tell whether one is in. This gives each required slot as refresh_org_verification
-- counts it: its status, and the document's id only where the caller may read the document itself.
-- Never the photos, the reasons or who added it.
create function public.org_required_documents(p_org_id uuid)
returns table (type public.document_type, status public.document_status, document_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select required.type, slot.status, slot.document_id
  from unnest(array['business_registration', 'tin_certificate', 'director_id']::public.document_type[])
    with ordinality as required(type, n)
  left join lateral (
    select d.status, case when d.type <> 'director_id' or d.uploaded_by = auth.uid() then d.id end as document_id
    from public.documents d
    where d.org_id = p_org_id and d.type = required.type and d.status <> 'expired'
    order by d.status = 'approved' desc, d.status = 'pending' desc, d.created_at desc
    limit 1
  ) slot on true
  where p_org_id in (select private.my_org_ids_as(array['owner', 'admin']::public.org_role[]))
    and exists (select from public.organizations o where o.id = p_org_id and o.type = 'company')
  order by required.n;
$$;
grant execute on function public.org_required_documents(uuid) to authenticated;
