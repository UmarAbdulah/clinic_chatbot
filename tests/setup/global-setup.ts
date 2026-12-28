import type { TestProject } from "vitest/node";
import { startTestDb } from "./pg";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

export default async function setup(project: TestProject) {
  const db = await startTestDb();
  project.provide("databaseUrl", db.url);
  return async () => {
    await db.stop();
  };
}
