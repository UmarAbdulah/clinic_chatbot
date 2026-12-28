"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, type LoginState } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const expired = useSearchParams().get("error");
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input id="password" name="password" type="password" autoComplete="current-password" />
      </div>
      {(state.error || expired) && (
        <p role="alert" className="text-sm text-destructive">{state.error ?? "That link has expired. Please sign in again."}</p>
      )}
      {state.sent && <p role="status" className="text-sm">Check your email for a sign-in link.</p>}
      <Button type="submit" name="method" value="password" className="w-full" disabled={pending}>Sign in</Button>
      <Button type="submit" name="method" value="link" variant="outline" className="w-full" disabled={pending}>
        Email me a sign-in link
      </Button>
    </form>
  );
}
