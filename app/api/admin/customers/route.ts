import type { NextRequest } from "next/server";
import { withAdmin } from "@/app/lib/admin";
import { searchCustomers } from "@/app/lib/admin-emails";

// Customers whose name or email has ?q, for the email composer's "To". Admins only.
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  return withAdmin("emails", async () =>
    Response.json({ customers: await searchCustomers(query) }, { headers: { "Cache-Control": "no-store" } }),
  );
}
