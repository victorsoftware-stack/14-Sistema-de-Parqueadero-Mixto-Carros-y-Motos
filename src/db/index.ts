import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL no está configurada.");
  }
  const sqlClient = neon(url);
  return drizzle(sqlClient, { schema });
}

let _db: ReturnType<typeof createDb> | null = null;

/**
 * Lazy DB initialization (build-time safe for Next.js & Vercel).
 * Does not wrap client in Proxy so Better Auth adapter inspection works reliably.
 */
export function getDb() {
  if (!_db) {
    _db = createDb();
  }
  return _db;
}

export type Database = ReturnType<typeof getDb>;
