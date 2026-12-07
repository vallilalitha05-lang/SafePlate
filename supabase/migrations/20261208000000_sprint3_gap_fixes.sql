-- Sprint 3: close the acceptance-criteria gaps carried over from Sprint 1.
--
-- * AC3.1–3.3  Stores are identified by a licence number. Inspectors register
--              licensed stores; a store owner links one to their account by
--              entering its licence number. An unknown licence number, or one
--              already linked to another owner, is refused.
-- * AC4.1      Starting an inspection creates an "in progress" record with the
--              inspection date and inspector. Submitting it fills in the
--              checklist and result, and only then can a ticket be raised.
-- * AC21.2     The store-history ownership check now also refuses stores that
--              no owner has linked yet.
--
-- This migration does not change private.create_remediation_ticket(), so it
-- applies cleanly before or after 20261124000000_business_timezone_dates.sql.

-- ---------------------------------------------------------------------------
-- AC3.1–3.3: licence numbers
-- ---------------------------------------------------------------------------

create function private.normalize_license_number(p_license_number text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(btrim(coalesce(p_license_number, '')), '\s+', '', 'g'));
$$;

revoke execute on function private.normalize_license_number(text) from public, anon, authenticated;

alter table public.stores add column license_number text;
alter table public.stores add column linked_at timestamptz;

-- Stores created before licence numbers existed get a generated number so
-- they stay valid and can be looked up the same way.
update public.stores
set license_number = 'SP-' || upper(substr(replace(id::text, '-', ''), 1, 8)),
    linked_at = created_at;

alter table public.stores alter column license_number set not null;
alter table public.stores
  add constraint stores_license_number_format
  check (license_number ~ '^[A-Z0-9][A-Z0-9-]{2,39}$');
alter table public.stores
  add constraint stores_license_number_key unique (license_number);

-- A registered store has no owner until its owner links it.
alter table public.stores alter column owner_id drop not null;
alter table public.stores alter column owner_id drop default;

-- Owners no longer create stores directly; they link a registered licence.
drop policy if exists "Store owners can link their own stores" on public.stores;
revoke insert on public.stores from authenticated;
revoke insert (name, address) on public.stores from authenticated;

-- Inspectors (the licensing authority's staff) register licensed stores.
create function public.register_store_license(
  p_license_number text,
  p_name text,
  p_address text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  v_license text := private.normalize_license_number(p_license_number);
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := nullif(btrim(coalesce(p_address, '')), '');
  new_store public.stores%rowtype;
begin
  if caller is null or not exists (
    select 1 from public.profiles where id = caller and role = 'inspector'
  ) then
    raise exception 'Only inspectors can register a licensed store' using errcode = '42501';
  end if;

  if v_license !~ '^[A-Z0-9][A-Z0-9-]{2,39}$' then
    raise exception 'Enter a licence number of 3 to 40 letters, digits or dashes' using errcode = '22023';
  end if;

  if char_length(v_name) not between 2 and 120 then
    raise exception 'Enter a store name between 2 and 120 characters' using errcode = '22023';
  end if;

  if char_length(coalesce(v_address, '')) > 240 then
    raise exception 'Addresses must be 240 characters or fewer' using errcode = '22023';
  end if;

  if exists (select 1 from public.stores where license_number = v_license) then
    raise exception 'A store is already registered under licence number %', v_license using errcode = '23505';
  end if;

  insert into public.stores (license_number, name, address, owner_id)
  values (v_license, v_name, v_address, null)
  returning * into new_store;

  return jsonb_build_object('id', new_store.id, 'license_number', new_store.license_number, 'name', new_store.name);
end;
$$;

revoke execute on function public.register_store_license(text, text, text) from public, anon;
grant execute on function public.register_store_license(text, text, text) to authenticated;

-- AC3.1: link a registered store by licence number.
-- AC3.2: unknown licence number -> P0002.
-- AC3.3: already linked to another owner -> 42501.
create function public.link_store_by_license(p_license_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  v_license text := private.normalize_license_number(p_license_number);
  store public.stores%rowtype;
begin
  if caller is null or not exists (
    select 1 from public.profiles where id = caller and role = 'store_owner'
  ) then
    raise exception 'Only store owners can link a store' using errcode = '42501';
  end if;

  select * into store from public.stores where license_number = v_license for update;

  if not found then
    raise exception 'No store is registered under licence number %', v_license using errcode = 'P0002';
  end if;

  if store.owner_id = caller then
    raise exception 'This store is already linked to your account' using errcode = 'P0001';
  end if;

  if store.owner_id is not null then
    raise exception 'This store is already linked to another owner' using errcode = '42501';
  end if;

  update public.stores
  set owner_id = caller, linked_at = now()
  where id = store.id;

  return jsonb_build_object('id', store.id, 'license_number', store.license_number, 'name', store.name);
end;
$$;

revoke execute on function public.link_store_by_license(text) from public, anon;
grant execute on function public.link_store_by_license(text) to authenticated;

-- ---------------------------------------------------------------------------
-- AC4.1: in-progress inspections
-- ---------------------------------------------------------------------------

alter table public.inspections
  add column status text not null default 'submitted'
  check (status in ('in_progress', 'submitted'));
alter table public.inspections add column submitted_at timestamptz;

update public.inspections set submitted_at = created_at;

alter table public.inspections alter column overall_status drop not null;
alter table public.inspections
  add constraint inspections_result_matches_status
  check (
    (status = 'in_progress' and overall_status is null and submitted_at is null)
    or (status = 'submitted' and overall_status is not null)
  );

-- One open checklist per inspector per store; starting again resumes it.
create unique index inspections_one_in_progress_idx
on public.inspections (store_id, inspector_id)
where status = 'in_progress';

-- Tickets are raised when an inspection is submitted, not when it is started.
drop trigger if exists create_remediation_ticket_after_inspection on public.inspections;

create trigger create_remediation_ticket_after_inspection
after insert on public.inspections
for each row
when (new.status = 'submitted')
execute function private.create_remediation_ticket();

create trigger create_remediation_ticket_after_submission
after update of status on public.inspections
for each row
when (old.status = 'in_progress' and new.status = 'submitted')
execute function private.create_remediation_ticket();

-- Store owners only see submitted inspections of their stores.
drop policy if exists "Store owners can read inspections for their stores" on public.inspections;

create policy "Store owners can read inspections for their stores"
on public.inspections for select to authenticated
using (
  status = 'submitted'
  and exists (
    select 1 from public.stores
    where id = store_id and owner_id = (select auth.uid())
  )
);

-- AC4.1 / AC4.2 / AC4.3: start (or resume) an inspection of a store.
create function public.start_inspection(p_store_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  store public.stores%rowtype;
  inspection public.inspections%rowtype;
begin
  if caller is null or not exists (
    select 1 from public.profiles where id = caller and role = 'inspector'
  ) then
    raise exception 'Only inspectors can start an inspection' using errcode = '42501';
  end if;

  if p_store_id is null then
    raise exception 'Select a store before starting the checklist' using errcode = '22023';
  end if;

  select * into store from public.stores where id = p_store_id;
  if not found then
    raise exception 'Store not found' using errcode = 'P0002';
  end if;

  if store.owner_id is null then
    raise exception 'This store has not been linked by its owner yet, so a ticket could not be delivered' using errcode = 'P0001';
  end if;

  select * into inspection
  from public.inspections
  where store_id = store.id and inspector_id = caller and status = 'in_progress';

  if not found then
    insert into public.inspections (store_id, inspector_id, status, overall_status)
    values (store.id, caller, 'in_progress', null)
    returning * into inspection;
  end if;

  return jsonb_build_object(
    'id', inspection.id,
    'store_id', inspection.store_id,
    'status', inspection.status,
    'started_at', inspection.created_at,
    'inspector_name', (select coalesce(nullif(btrim(full_name), ''), 'Inspector') from public.profiles where id = caller)
  );
end;
$$;

revoke execute on function public.start_inspection(uuid) from public, anon;
grant execute on function public.start_inspection(uuid) to authenticated;

-- Submit an in-progress inspection. The ticket trigger then validates failed
-- items (comment and deadline) and raises the ticket; any error rolls back.
create function public.submit_inspection(
  p_inspection_id uuid,
  p_checklist jsonb,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  inspection public.inspections%rowtype;
  v_result text;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
begin
  select * into inspection from public.inspections where id = p_inspection_id for update;

  if not found or inspection.inspector_id is distinct from caller then
    raise exception 'You can only submit your own inspections' using errcode = '42501';
  end if;

  if inspection.status <> 'in_progress' then
    raise exception 'This inspection has already been submitted' using errcode = 'P0001';
  end if;

  if p_checklist is null or jsonb_typeof(p_checklist) <> 'array' or jsonb_array_length(p_checklist) = 0 then
    raise exception 'Mark every checklist item before submitting' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_checklist) as item
    where coalesce(item ->> 'result', '') not in ('pass', 'fail')
  ) then
    raise exception 'Mark every checklist item before submitting' using errcode = '22023';
  end if;

  if char_length(coalesce(v_notes, '')) > 1000 then
    raise exception 'Inspection notes must be 1000 characters or fewer' using errcode = '22023';
  end if;

  v_result := case
    when exists (select 1 from jsonb_array_elements(p_checklist) as item where item ->> 'result' = 'fail') then 'fail'
    else 'pass'
  end;

  update public.inspections
  set checklist = p_checklist,
      notes = v_notes,
      overall_status = v_result,
      status = 'submitted',
      submitted_at = now()
  where id = inspection.id;

  return jsonb_build_object('id', inspection.id, 'overall_status', v_result);
end;
$$;

revoke execute on function public.submit_inspection(uuid, jsonb, text) from public, anon;
grant execute on function public.submit_inspection(uuid, jsonb, text) to authenticated;

-- Discard an in-progress inspection the inspector started by mistake.
create function public.discard_inspection(p_inspection_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
begin
  delete from public.inspections
  where id = p_inspection_id and inspector_id = caller and status = 'in_progress';

  if not found then
    raise exception 'Only your own in-progress inspections can be discarded' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.discard_inspection(uuid) from public, anon;
grant execute on function public.discard_inspection(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Stories 20–21: history lists submitted inspections only, shows the licence
-- number, and refuses owners for stores no owner has linked.
-- ---------------------------------------------------------------------------

create or replace function public.get_store_inspection_history(p_store_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller uuid := (select auth.uid());
  caller_role text;
  store public.stores%rowtype;
begin
  select role into caller_role from public.profiles where id = caller;

  if caller is null or caller_role is null or caller_role not in ('inspector', 'store_owner') then
    raise exception 'You are not authorized to view this store''s inspection history'
      using errcode = '42501';
  end if;

  select * into store from public.stores where id = p_store_id;

  -- AC21.2: owners only see their own stores; another owner's store, an
  -- unlinked store and a missing store all get the same error.
  if caller_role = 'store_owner' and (not found or store.owner_id is distinct from caller) then
    raise exception 'You are not authorized to view this store''s inspection history'
      using errcode = '42501';
  end if;

  if not found then
    raise exception 'Store not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'store', jsonb_build_object(
      'id', store.id,
      'name', store.name,
      'address', store.address,
      'license_number', store.license_number,
      'operating_status', store.operating_status,
      'linked_at', coalesce(store.linked_at, store.created_at)
    ),
    'inspections', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', inspections.id,
          'created_at', inspections.created_at,
          'submitted_at', inspections.submitted_at,
          'overall_status', inspections.overall_status,
          'notes', inspections.notes,
          'checklist', inspections.checklist,
          'inspector_name', coalesce(nullif(btrim(profiles.full_name), ''), 'Inspector'),
          'conducted_by_viewer', inspections.inspector_id = caller,
          'ticket', case when tickets.id is null then null else jsonb_build_object(
            'id', tickets.id,
            'status', tickets.status,
            'items', tickets.flagged_items
          ) end
        )
        order by inspections.created_at desc
      )
      from public.inspections as inspections
      join public.profiles as profiles on profiles.id = inspections.inspector_id
      left join public.remediation_tickets as tickets on tickets.inspection_id = inspections.id
      where inspections.store_id = store.id
        and inspections.status = 'submitted'
    ), '[]'::jsonb),
    'suspensions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', suspensions.id,
          'reason', suspensions.reason,
          'item', suspensions.item,
          'suspended_at', suspensions.suspended_at,
          'lifted_at', suspensions.lifted_at,
          'lift_reason', suspensions.lift_reason
        )
        order by suspensions.suspended_at desc
      )
      from public.store_suspensions as suspensions
      where suspensions.store_id = store.id
    ), '[]'::jsonb)
  );
end;
$$;
