-- Presentation polish.
--
-- * "Not found" errors from the Sprint 3 functions now reach the app as HTTP
--   404 instead of 500. PostgREST turns SQLSTATE P0002 into a 500, so a
--   simple typo in a licence number was logged as a server error. The custom
--   SQLSTATE PT404 makes PostgREST answer 404; the app accepts both codes.
--   Functions changed: link_store_by_license, start_inspection,
--   get_store_inspection_history. Their logic is otherwise unchanged.
-- * handle_new_user() runs only as the sign-up trigger, so signed-out and
--   signed-in API callers no longer get EXECUTE on it (Supabase security
--   advisor 0028/0029). Triggers do not need EXECUTE to fire.

create or replace function public.link_store_by_license(p_license_number text)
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
    raise exception 'No store is registered under licence number %', v_license using errcode = 'PT404';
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

create or replace function public.start_inspection(p_store_id uuid)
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
    raise exception 'Store not found' using errcode = 'PT404';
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
    raise exception 'Store not found' using errcode = 'PT404';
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

revoke execute on function public.handle_new_user() from anon, authenticated;
