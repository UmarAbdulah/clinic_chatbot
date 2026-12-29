import { BellRing, MessageCircle, MonitorSmartphone, Store, Users } from "lucide-react";
import type { Appointment, Status } from "@/lib/dashboard/today";

/** `line` and `name` colour the beat and its label on the dark timeline; `chip` is the pill in the light list. */
export const STATUS: Record<Status, { label: string; line: string; name: string; chip: string }> = {
  booked: { label: "Pending", line: "#c084fc", name: "text-purple-300", chip: "bg-purple-100 text-purple-900" },
  confirmed: { label: "Confirmed", line: "#5eead4", name: "text-slate-100", chip: "bg-teal-100 text-teal-900" },
  completed: { label: "Completed", line: "#4ade80", name: "text-green-300", chip: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", line: "#f87171", name: "text-red-400 line-through", chip: "bg-red-100 text-red-800" },
  no_show: { label: "No-show", line: "#fb923c", name: "text-orange-300", chip: "bg-orange-100 text-orange-900" },
};
export const SOURCE: Record<Appointment["source"], { label: string; icon: typeof BellRing }> = {
  whatsapp: { label: "WhatsApp", icon: MessageCircle },
  staff: { label: "Front desk", icon: Store },
  waitlist: { label: "Waitlist", icon: Users },
  simulator: { label: "Simulator", icon: MonitorSmartphone },
};

export function StatusChip({ status }: { status: Status }) {
  return (
    <span data-testid="status" className={`inline-block min-w-[4.75rem] rounded-full px-2 py-0.5 text-center text-xs font-semibold ${STATUS[status].chip}`}>
      {STATUS[status].label}
    </span>
  );
}

/** 615 → "10:15 am", matching how times read elsewhere in the app. */
export const clock = (minute: number) => {
  const h = Math.floor(minute / 60) % 24;
  return `${h % 12 || 12}:${String(minute % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
