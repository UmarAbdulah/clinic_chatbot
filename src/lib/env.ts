import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  META_APP_SECRET: z.string().min(1),
  META_VERIFY_TOKEN: z.string().min(1),
  TOKEN_ENCRYPTION_KEY: z.string().min(1),
  CRON_SECRET: z.string().min(1),
  APP_URL: z.string().min(1),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated environment. Read lazily so builds don't fail without secrets. */
export function env(): Env {
  if (!cached) cached = schema.parse(process.env);
  return cached;
}
