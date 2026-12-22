// Ends the session from the browser. Returns a message to show if it failed, or null once signed out.
export async function signOut(): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (response.ok) return null;
    const data: { error?: string } = await response.json().catch(() => ({}));
    return data.error ?? "We couldn't sign you out. Try again.";
  } catch {
    return "Couldn't reach Kritayum. Check your connection and try again.";
  }
}
