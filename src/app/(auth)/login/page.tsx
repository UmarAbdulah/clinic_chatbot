import { Suspense } from "react";
import { Geist } from "next/font/google";
import { Brand } from "./brand";
import { BrandPanel } from "./brand-panel";
import { InfoDialog } from "./info-dialog";
import { LoginForm } from "./login-form";
import { CalmMotion } from "./motion";

const font = Geist({ subsets: ["latin"], display: "swap" });

const BEING_FINALISED = "This document is being finalised. Please contact FloeAI if you need a copy.";

export default function LoginPage() {
  return (
    <CalmMotion>
      <main className={`auth-theme grid flex-1 bg-background text-foreground lg:grid-cols-[1.1fr_1fr] ${font.className}`}>
        <BrandPanel />

        <section className="flex flex-col p-6 sm:p-10">
          <Brand className="lg:hidden" />
          {/* Tablets get the headline without the illustration. */}
          <div className="mt-8 hidden rounded-xl border bg-muted p-8 text-center md:block lg:hidden">
            <p className="text-2xl font-semibold tracking-[-0.025em]">A smarter way to run your clinic.</p>
            <p className="mx-auto mt-2 max-w-lg text-muted-foreground">
              Simplify patient management, automate daily workflows, and give your team more time to focus on patient care.
            </p>
          </div>
          <div className="m-auto w-full max-w-[23rem] py-10">
            <div className="mb-8 space-y-2">
              <h1 className="text-3xl font-semibold tracking-[-0.025em]">Welcome back</h1>
              <p className="text-muted-foreground">Sign in to your clinic workspace.</p>
            </div>
            <Suspense>
              <LoginForm font={font.className} />
            </Suspense>
          </div>
          <footer className="flex justify-center gap-6 text-xs text-muted-foreground">
            <InfoDialog font={font.className} label="Privacy policy" title="Privacy policy" text={BEING_FINALISED} />
            <InfoDialog font={font.className} label="Terms of service" title="Terms of service" text={BEING_FINALISED} />
          </footer>
        </section>
      </main>
    </CalmMotion>
  );
}
