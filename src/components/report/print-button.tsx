"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog, where "Save as PDF" produces the PDF. */
export function PrintButton() {
  return <Button type="button" onClick={() => window.print()}><Printer className="h-4 w-4" />Print / Save as PDF</Button>;
}
