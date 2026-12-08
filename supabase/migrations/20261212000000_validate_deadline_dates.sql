-- Fix found by fuzz testing: a failed checklist item's remediation deadline
-- was only compared as text with today's date, so a value that is not a real
-- date (for example '2099-02-30' or any text that sorts after today) was
-- accepted. The ticket was created, and the next run of the daily deadline
-- check cast that value to a date and failed, so no store got overdue flags or
-- deadline warnings that day.
--
-- A deadline must now be a real calendar date written as YYYY-MM-DD. Only the
-- check in private.create_remediation_ticket() changes.

create or replace function private.is_iso_date(p_value text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  -- coalesce: a missing deadline (NULL) must count as not a date.
  return coalesce(p_value ~ '^\d{4}-\d{2}-\d{2}$' and to_char(p_value::date, 'YYYY-MM-DD') = p_value, false);
exception
  when others then
    return false;
end;
$$;

revoke execute on function private.is_iso_date(text) from public, anon, authenticated;

create or replace function private.create_remediation_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  failed_items jsonb;
begin
  if exists (
    select 1
    from jsonb_array_elements(new.checklist) as checklist_item
    where checklist_item ->> 'result' = 'fail'
      and (
        coalesce(btrim(checklist_item ->> 'comment'), '') = ''
        or not private.is_iso_date(checklist_item ->> 'remediation_deadline')
        or checklist_item ->> 'remediation_deadline' < private.business_today()::text
      )
  ) then
    raise exception 'Every failed checklist item must include a comment and a remediation deadline that is today or later';
  end if;

  select jsonb_agg(checklist_item) into failed_items
  from jsonb_array_elements(new.checklist) as checklist_item
  where checklist_item ->> 'result' = 'fail';

  if failed_items is not null then
    insert into public.remediation_tickets (inspection_id, store_id, owner_id, flagged_items)
    select new.id, new.store_id, stores.owner_id, failed_items
    from public.stores as stores
    where stores.id = new.store_id;
  end if;

  return new;
end;
$$;
