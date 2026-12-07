-- Sprint 3 cleanup: photos are uploaded before the inspection or evidence is
-- submitted. When the submission then fails, the app now deletes the photo it
-- just uploaded. These policies allow that, and only for a photo that sits in
-- the uploader's own folder and that no saved record refers to, so a photo
-- that is part of an inspection or a ticket can never be deleted.

create policy "Inspectors can delete their unused inspection photos"
on storage.objects for delete to authenticated
using (
  bucket_id = 'inspection-photos'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and not exists (
    select 1
    from public.inspections as inspections,
         jsonb_array_elements(inspections.checklist) as checklist_item
    where checklist_item ->> 'photo_path' = name
  )
);

create policy "Store owners can delete their unused evidence photos"
on storage.objects for delete to authenticated
using (
  bucket_id = 'remediation-evidence'
  and (storage.foldername(name))[1] = (select auth.uid()::text)
  and not exists (
    select 1
    from public.remediation_tickets as tickets,
         jsonb_array_elements(tickets.flagged_items) as flagged_item
    where flagged_item ->> 'evidence_photo_path' = name
  )
);
