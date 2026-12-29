"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import {
  Bell, CalendarDays, ChartNoAxesColumn, CircleUserRound, House, ListChecks, LogOut, Menu, MessageCircle,
  PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck, Smartphone, Users,
} from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { CalmMotion } from "@/components/motion";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const LINKS = [
  ["", "Today", House],
  ["/calendar", "Calendar", CalendarDays],
  ["/patients", "Patients", Users],
  ["/waitlist", "Waitlist", ListChecks],
  ["/conversations", "Conversations", MessageCircle],
  ["/simulator", "Simulator", Smartphone],
  ["/usage", "Usage", ChartNoAxesColumn],
  ["/settings", "Settings", Settings],
] as const;

// Whether the sidebar is folded away is remembered on this device.
const KEY = "sidebar-collapsed";
const CHANGED = "sidebar-change";
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  return () => window.removeEventListener(CHANGED, notify);
};
function read() {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function write(collapsed: boolean) {
  try {
    localStorage.setItem(KEY, collapsed ? "1" : "0");
  } catch {
    // Private browsing: it just won't be remembered.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export type ShellProps = {
  slug: string;
  clinicName: string;
  demo: boolean;
  email: string;
  role: "owner" | "staff";
  isAdmin: boolean;
  waiting: number;
  children: ReactNode;
};

function Links({ slug, role, waiting, compact, badge, group, onNavigate }: Pick<ShellProps, "slug" | "role" | "waiting"> & { compact: string; badge: string; group: string; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {LINKS.filter(([href]) => href !== "/settings" || role === "owner").map(([href, label, Icon]) => {
        const full = `/c/${slug}${href}`;
        const active = href === "" ? path === full : path.startsWith(full);
        const count = href === "/conversations" ? waiting : 0;
        return (
          <Link
            key={href}
            href={full}
            onClick={onNavigate}
            title={label}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative isolate flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {active && <motion.span layoutId={group} className="absolute inset-0 -z-10 rounded-lg bg-accent" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
            <Icon aria-hidden className="relative size-[1.125rem] shrink-0" />
            <span className={cn("relative truncate", compact)}>{label}</span>
            {count > 0 && (
              <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-900 tabular-nums", badge)}>
                {count}
                <span className="sr-only"> waiting for a reply</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

const ICON_BUTTON = "relative flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";
const ITEM = "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-highlighted:bg-muted";

export function AppShell({ children, ...p }: ShellProps) {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  const [menu, setMenu] = useState(false);
  // Tablets always get the icon rail; wide screens can choose.
  const label = collapsed ? "sr-only" : "sr-only lg:not-sr-only";
  // On the narrow rail the count sits on the icon's corner.
  const corner = "absolute top-0.5 right-0.5 h-4 min-w-4 px-1 text-[0.65rem]";
  const badge = collapsed ? corner : `${corner} lg:static lg:ml-auto lg:h-5 lg:min-w-5 lg:px-1.5 lg:text-xs`;

  return (
    <CalmMotion>
      <div className="flex flex-1 bg-muted">
        <aside
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 flex-col gap-6 border-r bg-card px-3 py-4 transition-[width] duration-200 motion-reduce:transition-none md:flex",
            collapsed ? "w-16" : "w-16 lg:w-60",
          )}
        >
          <div className="flex items-center gap-2.5 overflow-hidden px-1">
            <Mark />
            <p className={cn("truncate text-sm font-semibold", label)}>{p.clinicName}</p>
          </div>
          <Links slug={p.slug} role={p.role} waiting={p.waiting} compact={label} badge={badge} group="side" />
          <button type="button" onClick={() => write(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={cn(ICON_BUTTON, "mt-auto hidden lg:flex")}>
            {collapsed ? <PanelLeftOpen aria-hidden className="size-[1.125rem]" /> : <PanelLeftClose aria-hidden className="size-[1.125rem]" />}
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 md:px-6">
            <Dialog open={menu} onOpenChange={setMenu}>
              <DialogTrigger aria-label="Open menu" className={cn(ICON_BUTTON, "md:hidden")}>
                <Menu aria-hidden className="size-5" />
              </DialogTrigger>
              <DialogContent aria-describedby={undefined} className="top-0 left-0 h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 content-start gap-4 overflow-y-auto rounded-none p-4 sm:max-w-72">
                <DialogTitle className="flex items-center gap-2.5 text-sm font-semibold">
                  <Mark />
                  {p.clinicName}
                </DialogTitle>
                <Links slug={p.slug} role={p.role} waiting={p.waiting} compact="" badge="ml-auto" group="drawer" onNavigate={() => setMenu(false)} />
              </DialogContent>
            </Dialog>

            <p className="truncate text-sm font-medium md:hidden">{p.clinicName}</p>
            {p.demo && <span className="rounded-md border bg-muted px-2 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground">Demo mode</span>}

            <Link href={`/c/${p.slug}/conversations?filter=needs-reply`} aria-label={p.waiting ? `${p.waiting} waiting for a reply` : "Messages: nobody is waiting"} className={cn(ICON_BUTTON, "ml-auto")}>
              <Bell aria-hidden className="size-[1.125rem]" />
              {p.waiting > 0 && (
                <span aria-hidden className="absolute top-2 right-2 flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-60 motion-reduce:hidden" />
                  <span className="relative size-2 rounded-full bg-amber-500" />
                </span>
              )}
            </Link>

            <DropdownMenu.Root modal={false}>
              <DropdownMenu.Trigger aria-label="Account" className={ICON_BUTTON}>
                <CircleUserRound aria-hidden className="size-5" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-60 rounded-xl border bg-popover p-1.5 shadow-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0">
                  <DropdownMenu.Label className="px-2 py-1.5">
                    <span className="block truncate text-sm font-medium">{p.email}</span>
                    <span className="block text-xs text-muted-foreground">{p.isAdmin ? "FloeAI admin" : p.role === "owner" ? "Clinic owner" : "Front desk"}</span>
                  </DropdownMenu.Label>
                  <DropdownMenu.Separator className="my-1 h-px bg-border" />
                  {p.isAdmin && (
                    <DropdownMenu.Item asChild className={ITEM}>
                      <Link href="/admin"><ShieldCheck aria-hidden className="size-4" /> FloeAI admin</Link>
                    </DropdownMenu.Item>
                  )}
                  <DropdownMenu.Item className={ITEM} onSelect={() => void signOut()}>
                    <LogOut aria-hidden className="size-4" /> Sign out
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>
          </header>
          {children}
        </div>
      </div>
    </CalmMotion>
  );
}

function Mark() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-8 shrink-0">
      <rect width="32" height="32" rx="8" className="fill-foreground" />
      <path d="M6 17h5l2.5-7 5 13 2.5-6h5" fill="none" stroke="#5eead4" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
