// Makes the first account. Every other account is made inside the system, under Staff.
import { pool } from "../src/lib/db";
import { createStaff } from "../src/lib/services/admin";

const [email, ...name] = process.argv.slice(2);
if (!email || !name.length) {
  console.error('Use: npm run manager:create -- someone@example.org "Full Name"');
  process.exit(1);
}
const has = await pool.query(`select 1 from "user" where role='manager' and banned is not true`);
if (has.rowCount) {
  console.error("There is already a Digital Manager account. Add others inside the system.");
  process.exit(1);
}
const { password } = await createStaff(null, { email, name: name.join(" "), role: "manager" });
console.log(`Account made for ${email}.\nTemporary password: ${password}\nIt must be changed at the first sign-in.`);
await pool.end();
