"use client";

import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { DropdownMenu } from "radix-ui";
import {
  Bell, CalendarDays, ChartNoAxesColumn, CircleUserRound, Clock, House, ListChecks, LogOut, Menu, MessageCircle,
  PanelLeftClose, PanelLeftOpen, Settings, ShieldCheck, Smartphone, Users,
} from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { CalmMotion } from "@/components/motion";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Each tab has its own colour; the second list starts under "Manage".
const LINKS = [
  ["", "Today", House, "from-amber-300 to-orange-400"],
  ["/calendar", "Calendar", CalendarDays, "from-sky-300 to-blue-400"],
  ["/shifts", "Shifts", Clock, "from-violet-300 to-purple-400"],
  ["/patients", "Patients", Users, "from-rose-300 to-pink-400"],
  ["/waitlist", "Waitlist", ListChecks, "from-lime-300 to-emerald-400"],
  ["/conversations", "Conversations", MessageCircle, "from-teal-300 to-cyan-400"],
  ["/simulator", "Simulator", Smartphone, "from-fuchsia-300 to-pink-400"],
  ["/usage", "Usage", ChartNoAxesColumn, "from-yellow-200 to-amber-400"],
  ["/settings", "Settings", Settings, "from-slate-200 to-slate-400"],
] as const;
const MANAGE = "/simulator";
const PANEL = "bg-gradient-to-b from-[#0b1f33] via-[#0d2942] to-[#10324a] text-white";

// Whether the sidebar is closed is remembered on this device.
const KEY = "sidebar-closed";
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
function write(closed: boolean) {
  try {
    localStorage.setItem(KEY, closed ? "1" : "0");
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
  isAdmin: boolean;
  waiting: number;
  children: ReactNode;
};

function Links({ slug, waiting, group, onNavigate }: Pick<ShellProps, "slug" | "waiting"> & { group: string; onNavigate?: () => void }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {LINKS.map(([href, label, Icon, tint], i) => {
        const full = `/c/${slug}${href}`;
        const active = href === "" ? path === full : path.startsWith(full);
        const count = href === "/conversations" ? waiting : 0;
        return (
          <Fragment key={href}>
            {(i === 0 || href === MANAGE) && (
              <p className="px-3 pt-3 pb-1 text-[0.65rem] font-bold tracking-[0.2em] text-slate-400 uppercase first:pt-0">{i === 0 ? "Every day" : "Manage"}</p>
            )}
            <motion.div initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.035 }}>
              <Link
                href={full}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative isolate flex h-11 items-center gap-3 rounded-xl px-2 text-sm font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-teal-300",
                  active ? "text-white" : "text-slate-300 hover:bg-white/5 hover:text-white",
                )}
              >
                {active && (
                  <motion.span layoutId={group} className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-teal-400/30 to-cyan-400/5 shadow-[0_0_22px_#2dd4bf40] ring-1 ring-teal-300/40" transition={{ type: "spring", stiffness: 500, damping: 40 }}>
                    <span className="absolute top-2 bottom-2 left-0 w-1 rounded-full bg-teal-300 shadow-[0_0_10px_#5eead4]" />
                  </motion.span>
                )}
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-[#0b1f33] transition-transform group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transform-none", tint, !active && "opacity-80")}>
                  <Icon aria-hidden className="size-[1.125rem]" />
                </span>
                <span className="truncate">{label}</span>
                {count > 0 && (
                  <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-300 px-1.5 text-xs font-bold text-[#0b1f33] tabular-nums">
                    {count}
                    <span className="sr-only"> waiting for a reply</span>
                  </span>
                )}
              </Link>
            </motion.div>
          </Fragment>
        );
      })}
    </nav>
  );
}

function Brand({ name }: { name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Mark />
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-sm font-extrabold">{name}</span>
        <span className="block text-xs text-teal-300">FloeAI Clinic</span>
      </span>
    </span>
  );
}

/** Who is signed in, at the foot of the sidebar. */
function Me({ email, isAdmin }: { email: string; isAdmin: boolean }) {
  return (
    <div className="mt-auto flex items-center gap-3 rounded-2xl bg-white/5 p-2 ring-1 ring-white/10">
      <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-teal-300 to-violet-400 text-sm font-extrabold text-[#0b1f33] uppercase">{email[0]}</span>
      <span className="min-w-0 leading-tight">
        <span className="block truncate text-xs font-semibold">{email}</span>
        <span className="block text-xs text-slate-400">{isAdmin ? "FloeAI admin" : "Clinic team"}</span>
      </span>
    </div>
  );
}

const ICON_BUTTON = "relative flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50";
const ITEM = "flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-highlighted:bg-muted";

export function AppShell({ children, ...p }: ShellProps) {
  const closed = useSyncExternalStore(subscribe, read, () => false);
  const [menu, setMenu] = useState(false);

  return (
    <CalmMotion>
      <div className="flex flex-1 bg-muted">
        {/* Visibility changes with the width, so a closed sidebar can't be tabbed into. */}
        <aside
          id="sidebar"
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 overflow-hidden transition-[width,visibility] duration-300 motion-reduce:transition-none md:block",
            PANEL,
            closed ? "invisible w-0" : "w-60",
          )}
        >
          <div className="flex h-full w-60 flex-col gap-4 overflow-y-auto px-3 py-4">
            <Brand name={p.clinicName} />
            <Links slug={p.slug} waiting={p.waiting} group="side" />
            <Me email={p.email} isAdmin={p.isAdmin} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 md:px-6">
            <Dialog open={menu} onOpenChange={setMenu}>
              <DialogTrigger aria-label="Open menu" className={cn(ICON_BUTTON, "md:hidden")}>
                <Menu aria-hidden className="size-5" />
              </DialogTrigger>
              <DialogContent aria-describedby={undefined} className={cn("top-0 left-0 flex h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 flex-col gap-4 overflow-y-auto rounded-none p-4 sm:max-w-72 [&>button]:text-white", PANEL)}>
                <DialogTitle className="pr-8">
                  <Brand name={p.clinicName} />
                </DialogTitle>
                <Links slug={p.slug} waiting={p.waiting} group="drawer" onNavigate={() => setMenu(false)} />
                <Me email={p.email} isAdmin={p.isAdmin} />
              </DialogContent>
            </Dialog>

            <button type="button" onClick={() => write(!closed)} aria-controls="sidebar" aria-expanded={!closed} aria-label={closed ? "Open sidebar" : "Close sidebar"} title={closed ? "Open sidebar" : "Close sidebar"} className={cn(ICON_BUTTON, "hidden md:flex")}>
              {closed ? <PanelLeftOpen aria-hidden className="size-5" /> : <PanelLeftClose aria-hidden className="size-5" />}
            </button>

            <p className={cn("truncate text-sm font-semibold", !closed && "md:hidden")}>{p.clinicName}</p>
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
                    <span className="block text-xs text-muted-foreground">{p.isAdmin ? "FloeAI admin" : "Clinic team"}</span>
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
    <svg aria-hidden viewBox="0 0 32 32" className="size-10 shrink-0">
      <rect width="32" height="32" rx="8" fill="#14324d" />
      <path d="M6 17h5l2.5-7 5 13 2.5-6h5" className="motion-safe:animate-[heartline_2.4s_linear_infinite]" pathLength={1} strokeDasharray="0.38 0.12" fill="none" stroke="#5eead4" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
