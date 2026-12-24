import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import {
  addressAt,
  inIndiaRoughly,
  locationSearchEnabled,
  locationSearchFailed,
  locationSearchLimit,
  locationSearchOff,
} from "@/app/lib/places";

// The PIN code, area, city and state at the customer's location, for the address form's "Use
// current location" button. The location is passed on to Google and not kept. A few a minute
// from each IP address, so nobody can run up the Google bill.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const { latitude, longitude } = body;
  if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return Response.json({ error: "We couldn't read your location. Type your PIN code instead.", reason: "invalid-location" }, { status: 400 });
  }
  const outsideIndia = () => Response.json(
    { error: "Your location seems to be outside India. Type your PIN code instead.", reason: "outside-india" },
    { status: 422 },
  );
  if (!inIndiaRoughly(latitude, longitude)) return outsideIndia();

  return withAccount(async (user) => {
    if (!locationSearchEnabled()) return locationSearchOff();
    const limited = await locationSearchLimit(request, user._id);
    if (limited) return limited;
    try {
      const address = await addressAt(latitude, longitude);
      if (address === "outside-india") return outsideIndia();
      if (address === "no-pin-code") {
        return Response.json(
          { error: "We couldn't find a PIN code at your location. Type your PIN code instead.", reason: "no-pin-code" },
          { status: 422 },
        );
      }
      return Response.json({ address });
    } catch (error) {
      return locationSearchFailed(error);
    }
  });
}
