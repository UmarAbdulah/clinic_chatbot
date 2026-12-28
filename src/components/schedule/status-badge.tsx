import { Badge } from "@/components/ui/badge";

const STYLES: Record<string, [string, string]> = {
  booked: ["Booked", "bg-sky-100 text-sky-800"],
  confirmed: ["Confirmed", "bg-emerald-100 text-emerald-800"],
  completed: ["Arrived", "bg-neutral-200 text-neutral-700"],
  no_show: ["No-show", "bg-red-100 text-red-800"],
  cancelled: ["Cancelled", "bg-neutral-100 text-neutral-500"],
};

export function StatusBadge({ status }: { status: string }) {
  const [label, style] = STYLES[status] ?? [status, ""];
  return <Badge className={style}>{label}</Badge>;
}
