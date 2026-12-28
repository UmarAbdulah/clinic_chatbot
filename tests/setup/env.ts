import { inject } from "vitest";

// Every test worker talks to the throwaway cluster started in global-setup.
process.env.DATABASE_URL = inject("databaseUrl");
process.env.META_APP_SECRET ??= "test-app-secret";
process.env.META_VERIFY_TOKEN ??= "test-verify-token";
process.env.TOKEN_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.CRON_SECRET ??= "test-cron-secret";
process.env.APP_URL ??= "http://localhost:3000";
