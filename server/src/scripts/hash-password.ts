// Usage: npm run hash -- "CitySweep123!"   -> prints a bcrypt hash for db/seed.sql
import bcrypt from "bcryptjs";

const password = process.argv[2];
if (!password) {
  console.error('Usage: npm run hash -- "your-password"');
  process.exit(1);
}
console.log(await bcrypt.hash(password, 10));
