import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().startsWith("postgres").optional(),
  ALFFY_DB_URL: z.string().startsWith("ws").optional(),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url(),
  // Only for making the first account at /setup. Without it, that page doesn't exist.
  SETUP_CODE: z.string().trim().min(24, "SETUP_CODE must be at least 24 characters").optional(),
}).refine((e) => e.DATABASE_URL || e.ALFFY_DB_URL, "Set DATABASE_URL, or ALFFY_DB_URL for the database API");
export const env = Env.parse(process.env);
