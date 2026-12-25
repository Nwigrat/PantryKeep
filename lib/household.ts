import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { run } from "./actions";
import { command } from "./model";
import { diff, clean } from "./storage";
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
export async function handle(request: Request, url: string, key: string) {
  if (!["GET", "POST"].includes(request.method)) return reply({ error: "Method not allowed" }, 405);
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return reply({ error: "Please sign in" }, 401);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const {
    data: { user },
    error,
  } = await db.auth.getUser(token);
  if (error || !user) return reply({ error: "Session expired. Sign in again." }, 401);
  const account = user.id;
  const read = await db.rpc("read_household", { account });
  if (read.error)
    return reply({ error: "Cannot read household. Check the Supabase migration." }, 500);
  const { data, version } = read.data;
  clean(data);
  if (request.method === "GET") return reply({ data, version });
  const conflict = () =>
    reply({ error: "Changes were made elsewhere. Reload before saving again." }, 409);
  try {
    const body = await request.text();
    if (body.length > 1500000) return reply({ error: "Plan too large" }, 413);
    const input = z.object({ version: z.int(), command }).parse(JSON.parse(body));
    if (version !== input.version) return conflict();
    const next = run(data, input.command);
    const result = await db.rpc("write_household", {
      account,
      expected: version,
      ...diff(data, next),
    });
    if (result.error)
      return result.error.code === "40001"
        ? conflict()
        : reply({ error: "Could not save changes. No changes committed." }, 500);
    return reply({ data: next, version: result.data });
  } catch (e) {
    return reply(
      {
        error:
          e instanceof z.ZodError
            ? e.issues[0].message
            : e instanceof Error
              ? e.message
              : "Invalid input",
      },
      400,
    );
  }
}
