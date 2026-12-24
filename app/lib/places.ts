import "server-only";
import { waitText } from "@/app/lib/http";
import { matchIndianState, PIN_CODE } from "@/app/lib/indian-states";
import { limitKeys, LIMITS, takeRateLimits } from "@/app/lib/rate-limit";

// "Use current location" in the address form: the customer shares their location, and Google's
// Geocoding API finds the PIN code, area, city and state there. The key stays on the server.
// Neither the location nor what Google returns is stored: the form only keeps what the customer
// saves. Each use is one Geocoding request. (The PIN code search itself uses India Post's list in
// app/lib/pin-codes.ts and never asks Google.)

const GEOCODING_API = "https://maps.googleapis.com/maps/api/geocode/json";
const TIMEOUT_MS = 5000;

// What a location fills in. The flat, house number and street are left for the customer.
export type LocationAddress = { pincode: string; line2: string; city: string; state: string };

// Google couldn't be reached, was too slow or refused the request
export class LocationSearchError extends Error {}

export function locationSearchEnabled() {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY);
}

function apiKey() {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new LocationSearchError("GOOGLE_PLACES_API_KEY isn't set");
  return key;
}

type GeocodingComponent = { long_name?: string; short_name?: string; types?: string[] };
type GeocodingResponse = {
  status?: string;
  error_message?: string;
  results?: { address_components?: GeocodingComponent[] }[];
};

// What Google knows at a point: addresses there, most exact first. Each is a list of parts
// (street, area, city, state, PIN code...). Never puts the URL in an error: the key is in it.
async function reverseGeocode(latitude: number, longitude: number) {
  const query = new URLSearchParams({ latlng: `${latitude},${longitude}`, language: "en", region: "in", key: apiKey() });
  let response: Response;
  let data: GeocodingResponse | null;
  try {
    response = await fetch(`${GEOCODING_API}?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    data = await response.json().catch(() => null);
  } catch (error) {
    const slow = error instanceof Error && error.name === "TimeoutError";
    throw new LocationSearchError(slow ? "Google took too long to answer" : "Couldn't reach Google", { cause: error });
  }
  // Refusals come back as 200 with a status such as REQUEST_DENIED
  if (!response.ok || (data?.status !== "OK" && data?.status !== "ZERO_RESULTS")) {
    const detail = data?.error_message ? `: ${data.error_message}` : "";
    throw new LocationSearchError(`Geocoding answered ${response.status} ${data?.status ?? ""}${detail}`);
  }
  return (data.results ?? []).map((result) => result.address_components ?? []);
}

// India's corners, give or take: points far outside aren't sent to Google
const INDIA = { south: 6, north: 38, west: 68, east: 98 };

export function inIndiaRoughly(latitude: number, longitude: number) {
  return latitude >= INDIA.south && latitude <= INDIA.north && longitude >= INDIA.west && longitude <= INDIA.east;
}

// The PIN code, area, city and state at the customer's location. "outside-india" for a point in
// another country (India's corners take in Nepal, Bangladesh and others), "no-pin-code" where
// Google knows no PIN code.
export async function addressAt(latitude: number, longitude: number): Promise<LocationAddress | "outside-india" | "no-pin-code"> {
  // 6 decimal places is about 10 cm, more than any phone can tell
  const addresses = await reverseGeocode(Number(latitude.toFixed(6)), Number(longitude.toFixed(6)));
  const country = addresses.flat().find((c) => c.types?.includes("country"));
  if (country && country.short_name !== "IN") return "outside-india";
  // The most exact address that has a PIN code. Google often puts a plus code (such as
  // "7J4VXJ8V+QF") first, which has none.
  const withPin = addresses.find((parts) => parts.some((c) => c.types?.includes("postal_code")));
  const part = (type: string, parts = withPin ?? []) => parts.find((c) => c.types?.includes(type))?.long_name?.trim() ?? "";
  const pincode = part("postal_code");
  if (!withPin || !PIN_CODE.test(pincode)) return "no-pin-code";

  const city = part("locality") || part("administrative_area_level_3") || part("administrative_area_level_2");
  // Neighbourhood and localities, smallest first. Street names belong to the customer's own line.
  const area = distinct(
    [part("neighborhood"), part("sublocality_level_3"), part("sublocality_level_2"), part("sublocality_level_1") || part("sublocality")],
    [city],
  );
  // Google sometimes leaves the state out of the exact address (in Ladakh, say) but not the rougher ones
  const state =
    matchIndianState(part("administrative_area_level_1")) ??
    addresses.map((parts) => matchIndianState(part("administrative_area_level_1", parts))).find((match) => match !== null);
  return { pincode, line2: area.join(", ").slice(0, 200), city: city.slice(0, 100), state: state ?? "" };
}

// Letters and digits only, so "Stage 1" and "stage-1" count as the same
const comparable = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

// Drops empty parts, parts already said by an earlier one ("Koramangala" after "Koramangala
// 5th Block") and parts that are exactly one of `skip`
function distinct(parts: string[], skip: string[] = []) {
  const kept: string[] = [];
  const skipped = new Set(skip.map(comparable));
  for (const part of parts.map((p) => p.trim())) {
    const key = comparable(part);
    if (!key || skipped.has(key) || kept.some((other) => comparable(other).includes(key))) continue;
    kept.push(part);
  }
  return kept;
}

// Counts a location look-up against the limits for the customer's account and device: each is a
// paid Google request. Returns the answer to send when one is used up, or null to go ahead.
export async function locationSearchLimit(request: Request, userId: unknown): Promise<Response | null> {
  const { device, network } = await limitKeys(request);
  const limit = await takeRateLimits([
    [LIMITS.locationSearchesPerAccount, String(userId)],
    [LIMITS.locationSearchesPerAccountDaily, String(userId)],
    [LIMITS.locationSearchesPerDeviceDaily, device],
    [LIMITS.locationSearchesPerIpDaily, network],
  ]);
  if (limit.allowed) return null;
  const seconds = limit.retryAfterSeconds;
  return Response.json(
    {
      error: `Too many location searches just now. Try again in ${waitText(seconds)}, or type your PIN code.`,
      reason: "too-many-searches",
      retryAfterSeconds: seconds,
    },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

// What the route sends when the location search can't be used
export function locationSearchOff() {
  return Response.json({ error: "Finding your location isn't available. Type your PIN code instead.", reason: "search-off" }, { status: 404 });
}

export function locationSearchFailed(error: unknown) {
  if (!(error instanceof LocationSearchError)) throw error;
  console.error("Location search failed:", error.message);
  return Response.json(
    { error: "Finding your address isn't working right now. Type your PIN code instead.", reason: "search-failed" },
    { status: 502 },
  );
}
