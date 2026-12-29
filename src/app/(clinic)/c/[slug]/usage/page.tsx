import { formatInTimeZone } from "date-fns-tz";
import { UsageBoard } from "@/components/usage/board";
import { requireClinicMember } from "@/lib/auth";
import { FREE_SERVICE_PER_MONTH, monthlyUsage } from "@/lib/cost";
import { monthActivity } from "@/lib/dashboard/usage-view";
import { asUser } from "@/lib/db";
import { addDaysToDate, localDate } from "@/lib/time";

export default async function UsagePage({ params }: PageProps<"/c/[slug]/usage">) {
  const { slug } = await params;
  const { user, clinic } = await requireClinicMember(slug);
  // This month and the five before it, newest first.
  const today = localDate(new Date(), clinic.timezone);
  const keys = [today.slice(0, 7)];
  while (keys.length < 6) keys.push(addDaysToDate(`${keys.at(-1)}-01`, -1).slice(0, 7));

  const months = await asUser(user.id, async (tx) => {
    const out = [];
    for (const key of keys) {
      const cost = await monthlyUsage(tx, clinic.id, key);
      const activity = await monthActivity(tx, clinic.id, key);
      const say = (format: string) => formatInTimeZone(new Date(`${key}-15T12:00:00Z`), "UTC", format);
      out.push({
        key, name: say("MMMM yyyy"), short: say("MMM"),
        replies: cost.byCategory.service, freeUsed: cost.freeServiceUsed, reminders: cost.byCategory.utility, marketing: cost.byCategory.marketing, usd: cost.estimatedUsd,
        ...activity,
        upto: today.startsWith(key) ? Number(today.slice(8)) : activity.days.length,
      });
    }
    return out;
  });

  return <UsageBoard months={months} free={FREE_SERVICE_PER_MONTH} />;
}
