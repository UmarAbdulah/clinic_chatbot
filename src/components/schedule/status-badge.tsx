import { Badge } from "@/components/ui/badge";

const STYLES: Record<string, [string, string]> = {
  booked: ["Booked", "bg-purple-100 text-purple-900"],
  confirmed: ["Confirmed", "bg-teal-100 text-teal-900"],
  completed: ["Arrived", "bg-green-100 text-green-800"],
  no_show: ["No-show", "bg-orange-100 text-orange-900"],
  cancelled: ["Cancelled", "bg-red-100 text-red-800"],
};

export function StatusBadge({ status }: { status: string }) {
  const [label, style] = STYLES[status] ?? [status, ""];
  return (
    <Badge data-testid="status" className={`gap-1.5 ${style}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-70" />
      {label}
    </Badge>
  );
}
