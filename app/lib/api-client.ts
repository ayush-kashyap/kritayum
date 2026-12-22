// Calls this site's JSON API from the browser. Never throws: a network failure comes back as
// status 0 with a message to show, and a request cancelled through `signal` as status 0 with
// `aborted` set, to be ignored.

export type ApiData = {
  error?: string;
  reason?: string;
  status?: string;
  retryAfterSeconds?: number;
  triesLeft?: number;
  fields?: Record<string, string>;
  [key: string]: unknown;
};

export const GENERIC_ERROR = "Something went wrong. Try again.";

export async function sendJson<T extends object = ApiData>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body: object = {},
  signal?: AbortSignal,
): Promise<{ status: number; data: ApiData & Partial<T>; aborted?: boolean }> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const data: ApiData & Partial<T> = await response.json().catch(() => ({}));
    return { status: response.status, data, aborted: signal?.aborted };
  } catch {
    if (signal?.aborted) return { status: 0, data: {} as ApiData & Partial<T>, aborted: true };
    return { status: 0, data: { error: "Couldn't reach Kritayum. Check your connection and try again." } as ApiData & Partial<T> };
  }
}

// Today as YYYY-MM-DD in UTC, the latest date of birth allowed. UTC, not the device's time zone, so the server's
// render and the browser's agree (a device-local date broke hydration wherever it differed from the server's), and
// so it matches the user model's check that a date of birth isn't after now
export function today() {
  return new Date().toISOString().slice(0, 10);
}
