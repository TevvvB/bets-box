import { closeDb } from "../src/db/client";
import { postDueGrants } from "../src/server/grants";
import { loadLocalEnv } from "./load-env.mjs";

loadLocalEnv();

if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL before posting grants.");
  process.exit(1);
}

try {
  const result = await postDueGrants(new Date());
  console.log(JSON.stringify({ ok: true, ...result }));
} finally {
  await closeDb();
}
