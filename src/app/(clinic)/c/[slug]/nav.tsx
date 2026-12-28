"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  ["", "Today"],
  ["/calendar", "Calendar"],
  ["/patients", "Patients"],
  ["/waitlist", "Waitlist"],
  ["/conversations", "Conversations"],
  ["/simulator", "Simulator"],
  ["/usage", "Usage"],
  ["/settings", "Settings"],
] as const;

export function Nav({ slug, hide = [] }: { slug: string; hide?: string[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {LINKS.filter(([href]) => !hide.includes(href)).map(([href, label]) => {
        const full = `/c/${slug}${href}`;
        const active = href === "" ? path === full : path.startsWith(full);
        return (
          <Link
            key={href}
            href={full}
            aria-current={active ? "page" : undefined}
            className={cn("rounded-lg px-3 py-2 text-sm whitespace-nowrap", active ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
