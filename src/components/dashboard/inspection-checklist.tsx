"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, CheckCircle2, CircleAlert, ClipboardCheck, ImagePlus, LoaderCircle, MapPin, Trash2 } from "lucide-react";
import { LocalDateTime } from "@/components/ui/local-date-time";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import { preparePhoto, removeUnusedPhotos } from "@/lib/photos";
import { localToday } from "@/lib/deadlines";
import { findUnmarkedItems, validateInspectionSubmit } from "@/lib/validation";
import { filterStores } from "@/lib/filters";
import { ListFilters, NoMatches } from "@/components/dashboard/list-filters";

type Store = { id: string; name: string; address: string | null; license_number?: string | null; operating_status?: string; linked?: boolean };
/** An inspection that has been started but not submitted yet (AC4.1). */
export type InProgressInspection = { id: string; store_id: string; created_at: string };
type ActiveInspection = { id: string; storeId: string; startedAt: string; inspectorName: string };

const checklistItems = [
  "Food is stored at safe temperatures",
  "Handwashing facilities are stocked and accessible",
  "Preparation surfaces are clean and sanitised",
  "Waste is contained and removed safely",
] as const;

type Result = "pass" | "fail";
/** Show a search box above the store list once there are more stores than this. */
const STORE_SEARCH_THRESHOLD = 5;
type ChecklistResponse = { result?: Result; comment: string; deadline?: string; photo?: File; photoDescription?: string };

export function InspectionChecklist({ stores, inProgress = [], inspectorName }: { stores: Store[]; inProgress?: InProgressInspection[]; inspectorName?: string | null }) {
  const router = useRouter();
  const [selectedStoreId, setSelectedStoreId] = useState<string>();
  const [inspection, setInspection] = useState<ActiveInspection>();
  const [isStarting, setIsStarting] = useState(false);
  const inProgressByStore = new Map(inProgress.map((entry) => [entry.store_id, entry]));
  const [responses, setResponses] = useState<Record<string, ChecklistResponse>>({});
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<string>();
  const [isPending, setIsPending] = useState(false);
  const [storeQuery, setStoreQuery] = useState("");
  const [changingStore, setChangingStore] = useState(false);
  const [preparingPhotos, setPreparingPhotos] = useState<Record<string, boolean>>({});
  const latestPhotoChoice = useRef<Record<string, number>>({});
  const isPreparingPhoto = Object.values(preparingPhotos).some(Boolean);
  const selectedStore = stores.find((store) => store.id === selectedStoreId);
  // The selected store stays in the list even if it no longer matches the search.
  const pickerStores = filterStores(stores, storeQuery).concat(selectedStore && !filterStores([selectedStore], storeQuery).length ? [selectedStore] : []);
  const unmarkedItems = findUnmarkedItems(checklistItems, responses);
  const complete = unmarkedItems.length === 0;
  const overallStatus: Result | undefined = !complete ? undefined : checklistItems.some((item) => responses[item]?.result === "fail") ? "fail" : "pass";

  function setResult(item: string, result: Result) {
    setResponses((current) => ({
      ...current,
      [item]: result === "pass" ? { result, comment: "" } : { ...current[item], result, comment: current[item]?.comment ?? "", deadline: current[item]?.deadline },
    }));
    setStatus(undefined);
  }

  function setComment(item: string, comment: string) {
    setResponses((current) => ({ ...current, [item]: { ...current[item], comment } }));
  }

  function setDeadline(item: string, deadline: string) {
    setResponses((current) => ({ ...current, [item]: { ...current[item], comment: current[item]?.comment ?? "", deadline } }));
    setStatus(undefined);
  }

  // Large photos are resized in the browser before upload.
  async function setPhoto(item: string, file: File | undefined) {
    const choice = (latestPhotoChoice.current[item] ?? 0) + 1;
    latestPhotoChoice.current[item] = choice;
    setStatus(undefined);
    if (!file) {
      setResponses((current) => ({ ...current, [item]: { ...current[item], comment: current[item]?.comment ?? "", photo: undefined, photoDescription: undefined } }));
      return;
    }
    setPreparingPhotos((current) => ({ ...current, [item]: true }));
    try {
      const prepared = await preparePhoto(file);
      if (latestPhotoChoice.current[item] !== choice) return; // a newer photo was chosen meanwhile
      if (!prepared.valid) {
        setStatus(prepared.message);
        return;
      }
      // Only keep the photo if the item is still marked as failed.
      setResponses((current) => current[item]?.result !== "fail" ? current : ({
        ...current,
        [item]: { ...current[item], comment: current[item]?.comment ?? "", photo: prepared.file, photoDescription: prepared.description },
      }));
    } finally {
      if (latestPhotoChoice.current[item] === choice) setPreparingPhotos((current) => ({ ...current, [item]: false }));
    }
  }

  // AC4.1: selecting a store starts an inspection, recorded as "in progress"
  // with today's date and the inspector, or resumes the one already open.
  async function startInspection(store: Store) {
    setStatus(undefined);
    if (store.linked === false) {
      setSelectedStoreId(undefined);
      setInspection(undefined);
      setStatus(`${store.name} has not been linked by its owner yet, so a ticket could not be delivered. Ask the owner to link licence ${store.license_number ?? ""} first.`);
      return;
    }
    setChangingStore(false);
    if (inspection?.storeId === store.id) return;
    setSelectedStoreId(store.id);
    setInspection(undefined);
    setResponses({});
    setNotes("");
    setIsStarting(true);
    const { data, error } = await createClient().rpc("start_inspection", { p_store_id: store.id });
    setIsStarting(false);
    if (error || !data) {
      setStatus(error?.code === "P0001" || error?.code === "22023" ? error.message : "We could not start this inspection. Please try again.");
      return;
    }
    const started = data as { id: string; started_at: string; inspector_name?: string };
    setInspection({ id: started.id, storeId: store.id, startedAt: started.started_at, inspectorName: started.inspector_name ?? inspectorName ?? "you" });
  }

  async function discardInspection() {
    if (!inspection) return;
    setIsPending(true);
    const { error } = await createClient().rpc("discard_inspection", { p_inspection_id: inspection.id });
    setIsPending(false);
    if (error) { setStatus("We could not discard this inspection. Please try again."); return; }
    setInspection(undefined);
    setSelectedStoreId(undefined);
    setResponses({});
    setNotes("");
    setStatus("Inspection discarded.");
    router.refresh();
  }

  async function submitInspection() {
    const check = validateInspectionSubmit({ storeId: inspection ? selectedStoreId : undefined, items: checklistItems, responses, today: localToday() });
    if (!check.valid || !overallStatus) {
      setStatus(check.valid ? "Mark every checklist item before submitting." : check.message);
      return;
    }

    const active = inspection;
    if (!active) return;
    setStatus(undefined);
    setIsPending(true);
    const supabase = createClient();
    // Photos uploaded for this submission; removed again if it does not go through.
    const uploadedPaths: string[] = [];

    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) {
        setStatus("Your session has expired. Please sign in again before submitting.");
        return;
      }

      const checklist = await Promise.all(checklistItems.map(async (item) => {
        const response = responses[item];
        let photoPath: string | null = null;

        if (response.photo) {
          const extension = response.photo.type === "image/png" ? "png" : response.photo.type === "image/webp" ? "webp" : "jpg";
          const path = `${user.id}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await supabase.storage.from("inspection-photos").upload(path, response.photo, { cacheControl: "3600", contentType: response.photo.type, upsert: false });
          if (uploadError) throw uploadError;
          uploadedPaths.push(path);
          photoPath = path;
        }

        return { item, result: response.result, comment: response.comment.trim() || null, remediation_deadline: response.deadline ?? null, photo_path: photoPath };
      }));

      // The database records the result, closes the in-progress inspection
      // and raises a ticket for failed items in one transaction.
      const { error } = await supabase.rpc("submit_inspection", {
        p_inspection_id: active.id,
        p_checklist: checklist,
        p_notes: notes.trim() || null,
      });
      if (error) throw error;

      setResponses({});
      setNotes("");
      setInspection(undefined);
      setSelectedStoreId(undefined);
      setStatus("Inspection saved. You can begin another checklist when ready.");
      router.refresh();
    } catch (error) {
      if (uploadedPaths.length > 0) await removeUnusedPhotos(supabase, "inspection-photos", uploadedPaths);
      const code = (error as { code?: string } | null)?.code;
      setStatus(code === "22023" || code === "P0001" ? (error as { message: string }).message : "We could not save this inspection. Please try again.");
    } finally {
      setIsPending(false);
    }
  }

  if (stores.length === 0) {
    return <Card><CardHeader><CardTitle className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary" />Start an inspection</CardTitle><CardDescription>There are no stores available to inspect yet. Store owners can link their stores from their workspace.</CardDescription></CardHeader></Card>;
  }

  const marked = checklistItems.length - unmarkedItems.length;
  const passed = checklistItems.filter((item) => responses[item]?.result === "pass").length;
  const failed = checklistItems.filter((item) => responses[item]?.result === "fail").length;
  const step = !inspection ? 1 : complete ? 3 : 2;
  const steps = ["Choose store", inspection ? `Checklist · ${marked} of ${checklistItems.length} marked` : "Checklist", "Review & submit"];
  const showPicker = !inspection || changingStore;
  const statusBox = status && <p role="status" aria-live="polite" className={`rounded-lg border px-3 py-2 text-sm ${status.startsWith("Inspection saved") || status === "Inspection discarded." ? "border-primary/20 bg-primary/10 text-primary" : "border-destructive/20 bg-destructive/10 text-destructive"}`}>{status}</p>;

  return <div className="space-y-5">
    <ol aria-label="Inspection steps" className="grid gap-2 sm:grid-cols-3">
      {steps.map((label, index) => {
        const number = index + 1;
        const done = number < step;
        const current = number === step;
        return <li key={label} aria-current={current ? "step" : undefined} className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${current ? "border-primary bg-accent font-semibold text-accent-foreground" : "bg-card text-muted-foreground"}`}>
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${done || current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{done ? <Check className="h-3.5 w-3.5" /> : number}</span>{label}
        </li>;
      })}
    </ol>

    {showPicker && <Card>
      <CardHeader><CardTitle>Select a store</CardTitle><CardDescription>Choose the food business you are visiting. Selecting it starts the inspection, or resumes the one you left open.</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {stores.length > STORE_SEARCH_THRESHOLD && <ListFilters id="inspection-stores" query={storeQuery} onQueryChange={setStoreQuery} searchLabel="Search stores to inspect" placeholder="Search by name, licence or address" shown={pickerStores.length} total={stores.length} noun={["store", "stores"]} />}
        {pickerStores.length === 0 && <NoMatches what="stores" onClear={() => setStoreQuery("")} />}
        <div className="grid gap-3 sm:grid-cols-2">
          {pickerStores.map((store) => <Button key={store.id} type="button" variant="outline" disabled={isStarting || isPending} onClick={() => startInspection(store)} className={`h-auto w-full flex-col items-start justify-start whitespace-normal rounded-xl p-4 text-left ${selectedStoreId === store.id ? "border-primary bg-accent" : "bg-background hover:bg-muted"}`}>
            <span className="flex flex-wrap items-center gap-2 font-medium">{store.name}{store.operating_status === "suspended" && <span className="rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-white">Suspended</span>}{inProgressByStore.has(store.id) && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">In progress</span>}{store.linked === false && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">Not linked by owner</span>}</span>
            {store.license_number && <span className="mt-1 text-xs font-normal text-muted-foreground">Licence {store.license_number}</span>}
            {store.address && <span className="mt-1 flex items-center gap-1 text-sm font-normal text-muted-foreground"><MapPin className="h-3.5 w-3.5" />{store.address}</span>}
          </Button>)}
        </div>
        {isStarting && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Starting inspection…</p>}
        {!inspection && statusBox}
      </CardContent>
    </Card>}

    {inspection && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p><span className="font-semibold">In progress</span> · {selectedStore?.name} · Started <LocalDateTime value={inspection.startedAt} /> by {inspection.inspectorName}</p>
          {!changingStore && <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setChangingStore(true)} disabled={isPending}>Change store</Button>}
        </div>
        {checklistItems.map((item, index) => {
          const result = responses[item]?.result;
          return <div key={item} className={`rounded-xl border bg-card p-4 ${result === "fail" ? "border-destructive/40" : ""}`}>
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 basis-56 text-sm font-medium"><span className="mr-2 text-muted-foreground">{index + 1}.</span>{item}</p>
              <div role="group" aria-label={`Result for ${item}`} className="inline-flex overflow-hidden rounded-lg border">
                <button type="button" aria-pressed={result === "pass"} onClick={() => setResult(item, "pass")} className={`inline-flex h-9 items-center gap-1.5 px-4 text-sm font-medium transition-colors ${result === "pass" ? "bg-primary text-primary-foreground" : "bg-background hover:bg-muted"}`}><CheckCircle2 className="h-4 w-4" />Pass</button>
                <button type="button" aria-pressed={result === "fail"} onClick={() => setResult(item, "fail")} className={`inline-flex h-9 items-center gap-1.5 border-l px-4 text-sm font-medium transition-colors ${result === "fail" ? "bg-destructive text-white" : "bg-background hover:bg-muted"}`}><CircleAlert className="h-4 w-4" />Fail</button>
              </div>
            </div>
            {result === "fail" && <div className="mt-4 grid gap-4 border-t border-destructive/20 pt-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2"><Label htmlFor={`comment-${index}`}>Comment <span className="text-destructive">(required)</span></Label><Input id={`comment-${index}`} value={responses[item]?.comment ?? ""} onChange={(event) => setComment(item, event.target.value)} maxLength={500} required aria-required="true" placeholder="Describe what needs attention" /></div>
              <div className="space-y-2"><Label htmlFor={`deadline-${index}`} className="flex items-center gap-2"><CalendarClock className="h-4 w-4" />Remediation deadline <span className="text-destructive">(required)</span></Label><Input id={`deadline-${index}`} type="date" min={localToday()} value={responses[item]?.deadline ?? ""} onChange={(event) => setDeadline(item, event.target.value)} required aria-required="true" /><p className="text-xs text-muted-foreground">The store owner must complete the fix by this date.</p></div>
              <div className="space-y-2"><Label htmlFor={`photo-${index}`} className="flex items-center gap-2"><ImagePlus className="h-4 w-4" />Photo <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id={`photo-${index}`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setPhoto(item, event.target.files?.[0])} />{preparingPhotos[item] ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="h-3.5 w-3.5 animate-spin" />Preparing photo…</p> : responses[item]?.photo ? <p className="text-xs text-muted-foreground">Attached: {responses[item].photoDescription ?? responses[item].photo?.name}</p> : <p className="text-xs text-muted-foreground">JPEG, PNG or WebP; large photos are resized automatically.</p>}</div>
            </div>}
          </div>;
        })}
        <div className="space-y-2 rounded-xl border bg-card p-4"><Label htmlFor="inspection-notes">Inspection notes <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="inspection-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} placeholder="Add context for the store owner" /></div>
      </div>

      <aside aria-label="Inspection summary" className="space-y-3 rounded-xl border bg-card p-4 lg:sticky lg:top-24">
        <h2 className="text-sm font-semibold">Summary</h2>
        <dl className="space-y-1.5 text-sm">
          <div className="flex justify-between"><dt>Passed</dt><dd className="font-semibold tabular-nums">{passed}</dd></div>
          <div className="flex justify-between"><dt>Failed</dt><dd className={`font-semibold tabular-nums ${failed > 0 ? "text-destructive" : ""}`}>{failed}</dd></div>
          <div className="flex justify-between text-muted-foreground"><dt>Not marked</dt><dd className="font-semibold tabular-nums">{unmarkedItems.length}</dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">{overallStatus === "fail" ? `Submitting records a failed inspection and sends the ${failed} failed item${failed === 1 ? "" : "s"} to the store owner as one ticket.` : failed > 0 ? "Failed items become one ticket for the store owner, each with its deadline." : "An inspection where every item passes raises no ticket."}</p>
        {statusBox}
        <Button type="button" className="h-auto min-h-10 w-full whitespace-normal py-2" onClick={submitInspection} disabled={isPending || isStarting || isPreparingPhoto}>{isPending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ClipboardCheck className="h-4 w-4" />}{isPending ? "Saving inspection…" : "Submit inspection"}</Button>
        <Button type="button" variant="ghost" className="w-full text-destructive hover:text-destructive" onClick={discardInspection} disabled={isPending}><Trash2 className="h-4 w-4" />Discard</Button>
      </aside>
    </div>}
  </div>;
}
