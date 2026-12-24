import { withAdmin } from "@/app/lib/admin";
import { unblockNetwork } from "@/app/lib/code-guard";
import { readJsonBody } from "@/app/lib/http";

// Lets a network blocked from getting codes (see code-guard.ts) ask for them again. Body: { network },
// as Settings lists it. Answers 200 { status: "unblocked" }, or 404 when it isn't blocked. Admins only.
export async function DELETE(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  return withAdmin(async () => {
    const { network } = body;
    if (typeof network !== "string" || !network || network.length > 64) {
      return Response.json({ error: "Choose a network to unblock." }, { status: 400 });
    }
    if (!(await unblockNetwork(network))) {
      return Response.json({ error: "That network isn't blocked any more.", reason: "not-blocked" }, { status: 404 });
    }
    return Response.json({ status: "unblocked" });
  });
}
