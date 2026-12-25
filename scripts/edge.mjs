// Produce Deno-compatible sources from exactly the server modules used by Next.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const target = "supabase/functions/household";
mkdirSync(target, { recursive: true });
const versions = JSON.parse(readFileSync("package-lock.json", "utf8")).packages;
for (const name of [
  "actions",
  "contract",
  "dates",
  "household",
  "model",
  "storage",
  "receipts",
  "prep",
]) {
  const src = readFileSync("lib/" + name + ".ts", "utf8")
    .replace(/from "(\.\/\w+)"/g, 'from "$1.ts"')
    .replace(
      /from "(zod|@supabase\/supabase-js)"/g,
      (_, id) => 'from "npm:' + id + "@" + versions["node_modules/" + id].version + '"',
    );
  writeFileSync(join(target, name + ".ts"), src);
}
writeFileSync(
  join(target, "index.ts"),
  `import {handle} from "./household.ts";
Deno.serve(async request => {
  const url=Deno.env.get("SUPABASE_URL")
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if(!url||!key) return Response.json({error:"Missing server configuration"},{status:503})
  try{return await handle(request,url,key)}
  catch{return Response.json({error:"Household service unavailable"},{status:503})}
})
`,
);
