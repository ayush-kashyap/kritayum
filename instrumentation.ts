// Runs once when the server starts, before it handles any request
export async function register() {
  // The MongoDB driver needs Node.js, so the Edge runtime skips this
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startDatabaseConnection } = await import("@/app/lib/db");
    // Checks the database before customers arrive. If it's down, the site still starts
    // and keeps trying to connect in the background.
    await startDatabaseConnection();
  }
}
