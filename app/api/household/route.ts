import { projectUrl, publicKey } from "@/lib/project";
import { handle } from "@/lib/household";
const headers = { "Cache-Control": "private, no-store", "Content-Type": "application/json" };
async function household(request: Request) {
  if (!request.headers.get("authorization")?.startsWith("Bearer "))
    return Response.json({ error: "Please sign in" }, { status: 401, headers });
  if (!publicKey)
    return Response.json({ error: "Missing Supabase configuration" }, { status: 503, headers });
  // A self-hosted Next server may use a project secret. Hosted deployments
  // can use the same authenticated handler running in Supabase instead.
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (secret) return handle(request, projectUrl, secret);
  try {
    const response = await fetch(projectUrl + "/functions/v1/household", {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
        apikey: publicKey,
        Authorization: request.headers.get("authorization")!,
      },
      body: request.method === "POST" ? await request.text() : undefined,
      cache: "no-store",
      redirect: "error",
    });
    if (!response.headers.get("content-type")?.includes("application/json")) throw Error();
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return Response.json(
      { error: "Household service unavailable. Please retry." },
      { status: 503, headers },
    );
  }
}
export const GET = household,
  POST = household;
