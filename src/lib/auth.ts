import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { env } from "./env";
import { pool } from "./db";
import { ROLES } from "./permissions";

// Better Auth's own admin permissions stay empty: who can do what is decided in permissions.ts, in one place.
const ac = createAccessControl({ register: ["use"] });
const plain = ac.newRole({ register: ["use"] });
const roles = Object.fromEntries(Object.keys(ROLES).map((r) => [r, plain]));

export const PASSWORD_MIN = 12;

export const auth = betterAuth({
  appName: "Makindye SS Device Register",
  database: pool,
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  telemetry: { enabled: false },
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: PASSWORD_MIN, maxPasswordLength: 128 },
  session: { expiresIn: 60 * 60 * 10, updateAge: 60 * 30, cookieCache: { enabled: false } },
  user: { additionalFields: { mustChangePassword: { type: "boolean", required: false, defaultValue: true, input: false } } },
  plugins: [
    admin({ ac, roles, defaultRole: "teacher", adminRoles: ["manager"], bannedUserMessage: "This account is switched off. Ask the Digital Manager." }),
    nextCookies(), // must stay last
  ],
});
