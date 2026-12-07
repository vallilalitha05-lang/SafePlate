-- Fix: review_ticket_evidence let an inspector approve or reject an item that
-- had no evidence yet. A newly flagged item has no "status", so the check
-- `not (item_status = 'pending_inspector_review' or ...)` evaluated to NULL and
-- did not raise. Found by the database unit tests. Only the check changes.

create or replace function public.review_ticket_evidence(
  p_ticket_id uuid,
  p_item text,
  p_decision text,
  p_comment text default null,
  p_new_deadline date default null,
  p_follow_up_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ticket public.remediation_tickets%rowtype;
  target_item jsonb;
  item_status text;
  new_status text;
  comment text := nullif(btrim(coalesce(p_comment, '')), '');
  follow_up_id uuid;
  updated_items jsonb;
  ticket_status text;
  caller uuid := (select auth.uid());
begin
  select tickets.* into ticket
  from public.remediation_tickets as tickets
  join public.inspections as inspections on inspections.id = tickets.inspection_id
  where tickets.id = p_ticket_id
    and inspections.inspector_id = caller
  for update of tickets;

  if not found or caller is null then
    raise exception 'You are not authorized to review evidence for this ticket'
      using errcode = '42501';
  end if;

  if ticket.status <> 'open' then
    raise exception 'This ticket is already resolved' using errcode = 'P0001';
  end if;

  if p_decision is null or p_decision not in ('resolved', 'not_resolved', 're_inspection') then
    raise exception 'Choose whether to approve, reject, or request new evidence' using errcode = '22023';
  end if;

  if comment is not null and char_length(comment) > 500 then
    raise exception 'Review comments must be 500 characters or fewer' using errcode = '22023';
  end if;

  -- AC16.2: a rejection must state a reason.
  if p_decision = 're_inspection' and comment is null then
    raise exception 'Provide a reason for rejecting this fix' using errcode = '22023';
  end if;

  if p_decision = 'not_resolved' and comment is null then
    raise exception 'Explain what still needs to be fixed' using errcode = '22023';
  end if;

  if p_decision = 're_inspection' and (p_follow_up_at is null or p_follow_up_at <= now()) then
    raise exception 'Choose a future date and time for the follow-up inspection' using errcode = '22023';
  end if;

  if p_follow_up_at is not null and p_decision <> 're_inspection' then
    raise exception 'A follow-up inspection can only be scheduled when rejecting a fix' using errcode = '22023';
  end if;

  if p_new_deadline is not null and (p_decision <> 'not_resolved' or p_new_deadline < private.business_today()) then
    raise exception 'A new deadline can only be set when requesting new evidence and must be today or later'
      using errcode = '22023';
  end if;

  select item into target_item
  from jsonb_array_elements(ticket.flagged_items) as item
  where item ->> 'item' = p_item;

  if target_item is null then
    raise exception 'That item is not flagged on this ticket' using errcode = 'P0002';
  end if;

  -- Evidence waiting for review can get any decision. An item awaiting a
  -- follow-up visit can only be approved once verified in person.
  item_status := target_item ->> 'status';
  -- An item with no status yet has no evidence: coalesce so the check also
  -- refuses it (a NULL comparison would otherwise skip the check).
  if not (
    coalesce(item_status, '') = 'pending_inspector_review'
    or (coalesce(item_status, '') = 're_inspection_required' and p_decision = 'resolved')
  ) then
    raise exception 'This item has no evidence waiting for review' using errcode = 'P0001';
  end if;

  new_status := case p_decision
    when 'resolved' then 'resolved'
    when 're_inspection' then 're_inspection_required'
    else 'open'
  end;

  if p_decision = 're_inspection' then
    insert into public.follow_up_inspections (ticket_id, store_id, owner_id, inspector_id, item, reason, scheduled_for)
    values (ticket.id, ticket.store_id, ticket.owner_id, caller, p_item, comment, p_follow_up_at)
    returning id into follow_up_id;
  end if;

  if item_status = 're_inspection_required' then
    update public.follow_up_inspections
    set status = 'completed', completed_at = now()
    where id = nullif(target_item ->> 'follow_up_inspection_id', '')::uuid
      and status = 'scheduled';
  end if;

  select jsonb_agg(
    case
      when item ->> 'item' = p_item then
        (item - 'follow_up_inspection_id' - 'follow_up_scheduled_for' - 'verified_in_person')
        || jsonb_build_object(
          'status', new_status,
          'review_decision', p_decision,
          'review_comment', comment,
          'reviewed_at', now(),
          'remediation_deadline', coalesce(p_new_deadline::text, item ->> 'remediation_deadline')
        )
        || case
          when p_decision = 're_inspection' then jsonb_build_object(
            'follow_up_inspection_id', follow_up_id,
            'follow_up_scheduled_for', p_follow_up_at
          )
          when item_status = 're_inspection_required' then jsonb_build_object('verified_in_person', true)
          else '{}'::jsonb
        end
      else item
    end
    order by position
  ) into updated_items
  from jsonb_array_elements(ticket.flagged_items) with ordinality as items(item, position);

  ticket_status := case
    when not exists (
      select 1 from jsonb_array_elements(updated_items) as item
      where item ->> 'status' is distinct from 'resolved'
    ) then 'resolved'
    else 'open'
  end;

  update public.remediation_tickets
  set flagged_items = updated_items,
      status = ticket_status
  where id = p_ticket_id;

  if p_decision = 'resolved' then
    insert into public.owner_notifications (owner_id, ticket_id, kind, item)
    values (ticket.owner_id, ticket.id, 'item_approved', p_item);
  elsif p_decision = 're_inspection' then
    -- AC16.1: the owner is notified with the reason (held on the follow-up).
    insert into public.owner_notifications (owner_id, ticket_id, kind, item, follow_up_inspection_id)
    values (ticket.owner_id, ticket.id, 'item_rejected', p_item, follow_up_id);
  end if;

  return jsonb_build_object(
    'item_status', new_status,
    'ticket_status', ticket_status,
    'follow_up_inspection_id', follow_up_id
  );
end;
$$;
