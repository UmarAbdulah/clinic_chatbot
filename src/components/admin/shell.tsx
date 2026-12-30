"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Building2, Coins, LogOut, Rocket, Satellite } from "lucide-react";
import { signOut } from "@/app/(auth)/login/actions";
import { CalmMotion } from "@/components/motion";

const TABS = [
  ["/admin", "Clinics", Building2],
  ["/admin/clinics/new", "New clinic", Rocket],
  ["/admin/rates", "Message rates", Coins],
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  // A clinic's setup page belongs under "Clinics".
  const current = TABS.find(([href]) => href === path)?.[0] ?? "/admin";

  return (
    <CalmMotion>
      <div className="flex flex-1 flex-col bg-[#f4f7fb]">
        <header className="bg-gradient-to-r from-[#0b1f33] via-[#12304d] to-[#1e1b4b] px-3 py-3 text-white md:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
            <p className="flex items-center gap-2 text-lg font-extrabold">
              <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-teal-300 to-violet-400 text-[#0b1f33]"><Satellite className="size-5" /></span>
              FloeAI admin
            </p>
            <form action={signOut} className="ml-auto md:order-3">
              <button type="submit" className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/20 px-3 text-sm font-semibold outline-none hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-teal-300">
                <LogOut aria-hidden className="size-4" />Sign out
              </button>
            </form>
            <nav aria-label="Admin" className="grid w-full grid-cols-3 gap-1 rounded-2xl bg-white/10 p-1 md:ml-4 md:w-auto">
              {TABS.map(([href, label, Icon]) => (
                <Link key={href} href={href} aria-current={current === href ? "page" : undefined}
                  className={`relative isolate flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-3 text-center text-xs font-bold outline-none focus-visible:ring-3 focus-visible:ring-teal-300 sm:flex-row sm:text-sm ${current === href ? "text-[#0b1f33]" : "text-slate-200 hover:bg-white/10"}`}>
                  {current === href && <motion.span layoutId="admin-tab" className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-teal-300 to-cyan-300" transition={{ type: "spring", stiffness: 450, damping: 36 }} />}
                  <Icon aria-hidden className="size-4" />{label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 overflow-x-clip p-4 md:p-8">{children}</main>
      </div>
    </CalmMotion>
  );
}
