import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, SearchX, ShieldAlert, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LocalDateTime } from "@/components/ui/local-date-time";
import { ItemStatusBadges } from "@/components/dashboard/item-status";
import { PrintButton } from "@/components/report/print-button";
import { getViewer } from "@/lib/auth";
import { formatDeadline } from "@/lib/deadlines";
import type { StoreHistory } from "@/lib/history";
import { buildInspectionReport, reportTitle } from "@/lib/report";
import { createClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Params = Promise<{ storeId: string; inspectionId: string }>;

// The report reuses get_store_inspection_history, so it has exactly the same
// access rules as the history pages: inspectors can open any store's
// inspections, owners only their own stores' (AC20.1 / AC21.1 / AC21.2).
const loadReport = cache(async (storeId: string, inspectionId: string) => {
  if (!uuidPattern.test(storeId) || !uuidPattern.test(inspectionId)) return { report: null, unauthorized: false };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_store_inspection_history", { p_store_id: storeId });
  if (error || !data) return { report: null, unauthorized: error?.code === "42501" };
  return { report: buildInspectionReport(data as StoreHistory, inspectionId), unauthorized: false };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { storeId, inspectionId } = await params;
  const { report } = await loadReport(storeId, inspectionId);
  return { title: report ? reportTitle(report.store.name, report.inspection.created_at) : "Inspection report" };
}

export default async function InspectionReportPage({ params }: { params: Params }) {
  const { storeId, inspectionId } = await params;
  const viewer = await getViewer();
  const workspace = viewer.role === "inspector" ? "/inspector" : "/owner";
  const { report, unauthorized } = await loadReport(storeId, inspectionId);

  const back = <Link href={report ? `${workspace}/stores/${storeId}` : workspace} className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline"><ArrowLeft className="h-4 w-4" />{report ? "Back to inspection history" : "Back to workspace"}</Link>;

  if (!report) {
    return <main className="min-h-screen bg-muted/40"><section className="mx-auto max-w-3xl px-6 py-12">
      {back}
      <Card className="mt-6 border-destructive/30"><CardHeader>
        <CardTitle role="alert" className="flex items-center gap-2 text-destructive">{unauthorized ? <ShieldAlert className="h-5 w-5" /> : <SearchX className="h-5 w-5" />}{unauthorized ? "Not authorized" : "Inspection not found"}</CardTitle>
        <CardDescription>{unauthorized ? "You are not authorized to view this store's inspection reports." : "No inspection matches this link. Open a report from the store's inspection history."}</CardDescription>
      </CardHeader></Card>
    </section></main>;
  }

  const { store, inspection, rows } = report;
  // Inspection photos: owners can open photos on their own tickets; inspectors
  // the photos they took. A photo the viewer cannot open is left out.
  const supabase = await createClient();
  const { data: signed } = report.photoPaths.length > 0
    ? await supabase.storage.from("inspection-photos").createSignedUrls(report.photoPaths, 60 * 60)
    : { data: [] };
  const photoUrls = new Map((signed ?? []).flatMap((photo) => photo.signedUrl && photo.path ? [[photo.path, photo.signedUrl] as const] : []));
  const photos = rows.flatMap((row) => row.photo_path && photoUrls.has(row.photo_path) ? [{ item: row.item, url: photoUrls.get(row.photo_path)! }] : []);
  const missingPhotos = report.photoPaths.length - photos.length;

  return <main className="min-h-screen bg-muted/40 print:min-h-0 print:bg-white">
    <section className="mx-auto max-w-3xl px-6 py-12 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {back}
        <PrintButton />
      </div>

      <article className="mt-6 rounded-xl border bg-background p-8 shadow-sm print:mt-0 print:rounded-none print:border-0 print:p-0 print:shadow-none" aria-labelledby="report-title">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">SafePlate · Food safety inspection report</p>
            <h1 id="report-title" className="mt-1 text-2xl font-bold">{store.name}</h1>
            {store.license_number && <p className="text-sm text-muted-foreground">Licence {store.license_number}</p>}
            {store.address && <p className="text-sm text-muted-foreground">{store.address}</p>}
          </div>
          <div className="text-right">
            <p className={`text-2xl font-bold ${inspection.overall_status === "pass" ? "text-emerald-700" : "text-destructive"}`}>{inspection.overall_status === "pass" ? "PASSED" : "FAILED"}</p>
            <p className="text-sm text-muted-foreground">{report.passed} of {report.total} items passed</p>
          </div>
        </header>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div><dt className="text-muted-foreground">Inspected</dt><dd className="font-medium"><LocalDateTime value={inspection.submitted_at ?? inspection.created_at} /></dd></div>
          <div><dt className="text-muted-foreground">Inspector</dt><dd className="font-medium">{inspection.inspector_name}</dd></div>
          <div><dt className="text-muted-foreground">Remediation ticket</dt><dd className="font-medium">{inspection.ticket ? (inspection.ticket.status === "resolved" ? "Resolved" : "Open") : "None needed"}</dd></div>
        </dl>

        <table className="mt-6 w-full border-collapse text-sm">
          <caption className="sr-only">Checklist results</caption>
          <thead><tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-medium">Checklist item</th>
            <th scope="col" className="py-2 pr-3 font-medium">Result</th>
            <th scope="col" className="py-2 pr-3 font-medium">Inspector comment</th>
            <th scope="col" className="py-2 font-medium">Fix by</th>
          </tr></thead>
          <tbody>{rows.map((row) => <tr key={row.item} className="break-inside-avoid border-b align-top">
            <td className="py-2 pr-3 font-medium">{row.item}</td>
            <td className="py-2 pr-3">{row.result === "pass"
              ? <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" />Pass</span>
              : <span className="inline-flex items-center gap-1 text-destructive"><XCircle className="h-4 w-4" />Fail</span>}</td>
            <td className="py-2 pr-3">{row.result === "fail" ? <>{row.comment ?? "—"}{row.ticketItem && <div className="mt-1"><ItemStatusBadges item={row.ticketItem} /></div>}</> : <span className="text-muted-foreground">—</span>}</td>
            <td className="whitespace-nowrap py-2">{row.currentDeadline ? <>{formatDeadline(row.currentDeadline)}{row.deadlineExtended && <span className="block text-xs text-muted-foreground">extended from {formatDeadline(row.remediation_deadline)}</span>}</> : <span className="text-muted-foreground">—</span>}</td>
          </tr>)}</tbody>
        </table>

        {inspection.notes && <section className="mt-4 text-sm"><h2 className="font-semibold">Inspector notes</h2><p className="mt-1 whitespace-pre-line">{inspection.notes}</p></section>}

        {(photos.length > 0 || missingPhotos > 0) && <section className="mt-6 break-inside-avoid">
          <h2 className="text-sm font-semibold">Photos of failed items</h2>
          {photos.length > 0 && <ul className="mt-2 grid grid-cols-3 gap-3">{photos.map((photo) => <li key={photo.item} className="break-inside-avoid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={`Photo of ${photo.item}`} className="h-32 w-full rounded-md border object-cover print:h-28" />
            <p className="mt-1 text-xs text-muted-foreground">{photo.item}</p>
          </li>)}</ul>}
          {missingPhotos > 0 && <p className="mt-2 text-xs text-muted-foreground">{missingPhotos} photo{missingPhotos === 1 ? " is" : "s are"} only visible to the inspector who took {missingPhotos === 1 ? "it" : "them"}.</p>}
        </section>}

        <footer className="mt-8 flex flex-wrap justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span>Inspection ID {inspection.id}</span>
          <span>Report generated <LocalDateTime value={new Date().toISOString()} /></span>
        </footer>
      </article>
      {inspection.ticket && <p className="mt-4 text-sm text-muted-foreground print:hidden"><Badge variant="outline" className="mr-2">Tip</Badge>Item statuses show where each fix stands today, so print again later for an up-to-date copy.</p>}
    </section>
  </main>;
}
