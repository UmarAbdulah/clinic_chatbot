import { cn } from "@/lib/utils";

/** A plain dropdown: works with forms and is familiar on every device. */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      {...props}
      className={cn("h-8 w-full rounded-lg border border-input bg-background px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    />
  );
}
