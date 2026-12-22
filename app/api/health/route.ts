import { connection } from "next/server";
import { isDatabaseUnavailable, requireDatabase } from "@/app/lib/db";

// Reports whether the server can reach MongoDB
export async function GET() {
  // Check on every request instead of once at build time
  await connection();

  try {
    const { connection: db } = await requireDatabase();
    if (!db.db) throw new Error("Connected without a database handle");
    await db.db.admin().ping();
    return Response.json({ status: "ok", database: "connected" });
  } catch (error) {
    // The details stay in the server log so the connection string never reaches the browser.
    // A database that's already known to be down was logged when it went down.
    if (!isDatabaseUnavailable(error)) console.error("MongoDB health check failed:", error);
    return Response.json({ status: "error", database: "unreachable" }, { status: 503 });
  }
}
