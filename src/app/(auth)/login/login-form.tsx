"use client";

import { useActionState, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle, Lock, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, type LoginState } from "./actions";
import { InfoDialog } from "./info-dialog";
import { Item, stagger } from "./motion";

const FIELD = "h-11 bg-card pl-10 text-base shadow-[0_1px_2px_rgb(11_31_51/0.04)] transition-[border-color,box-shadow] duration-200 md:text-sm";
const ICON = "pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-primary";

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} className="text-sm text-destructive">{text}</p> : null;
}

export function LoginForm({ font }: { font: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const expired = useSearchParams().get("error");
  // Kept in state so a wrong password doesn't undo them when the form resets.
  const [email, setEmail] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const error = state.error ?? (expired ? "That link has expired. Please sign in again." : undefined);

  function check(event: React.FormEvent) {
    const address = email.trim();
    const next = {
      email: !address ? "Enter your email address" : /^\S+@\S+\.\S+$/.test(address) ? undefined : "Enter a valid email address",
      password: passwordRef.current?.value ? undefined : "Enter your password",
    };
    setErrors(next);
    if (!next.email && !next.password) return;
    event.preventDefault();
    (next.email ? emailRef : passwordRef).current?.focus();
  }

  return (
    <motion.form action={action} onSubmit={check} noValidate variants={stagger} initial="hidden" animate="show" className="space-y-5">
      <Item className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <div className="group relative">
          <Mail aria-hidden className={ICON} />
          <Input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((x) => ({ ...x, email: undefined }));
            }}
            placeholder="you@yourclinic.com"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
            className={FIELD}
          />
        </div>
        <FieldError id="email-error" text={errors.email} />
      </Item>

      <Item className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <div className="group relative">
          <Lock aria-hidden className={ICON} />
          <Input
            ref={passwordRef}
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            onChange={() => setErrors((x) => ({ ...x, password: undefined }))}
            placeholder="Enter your password"
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
            className={`${FIELD} pr-12`}
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {show ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}
          </button>
        </div>
        <FieldError id="password-error" text={errors.password} />
      </Item>

      <Item className="flex items-center justify-between gap-3 text-sm">
        <label className="flex min-h-6 cursor-pointer items-center gap-2">
          <input type="checkbox" name="remember" defaultChecked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-4 cursor-pointer accent-primary" />
          Remember me
        </label>
        <InfoDialog
          font={font}
          label="Forgot password?"
          title="Need a new password?"
          text="Password resets aren’t available online yet. Please contact FloeAI to get you back in."
          className="font-medium text-primary"
        />
      </Item>

      {error && (
        <p role="alert" className="flex gap-2 rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <Item>
        <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.985 }}>
          <Button type="submit" disabled={pending} className="group h-11 w-full cursor-pointer gap-2 text-sm shadow-[0_1px_2px_rgb(11_31_51/0.12),inset_0_1px_0_rgb(255_255_255/0.14)] hover:bg-primary/90 hover:shadow-[0_8px_20px_-8px_rgb(15_118_110/0.55)]">
            {pending ? (
              <>
                <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />
                Signing in…
              </>
            ) : (
              <>
                Sign in to your account
                <ArrowRight aria-hidden className="transition-transform group-hover:translate-x-0.5" />
              </>
            )}
          </Button>
        </motion.div>
      </Item>
    </motion.form>
  );
}
