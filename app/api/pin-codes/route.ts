import { withAccount } from "@/app/lib/account-api";
import { readJsonBody } from "@/app/lib/http";
import { PIN_CODE } from "@/app/lib/indian-states";
import { postOfficesIn } from "@/app/lib/pin-codes";

// The post offices in a PIN code, for the address form. From India Post's list kept with the
// app, so it costs nothing and needs no limit. Signed-in customers only, like the address book.
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const pinCode = typeof body.pinCode === "string" ? body.pinCode.trim() : "";
  if (!PIN_CODE.test(pinCode)) {
    return Response.json({ error: "Enter a 6-digit PIN code.", reason: "invalid-pin-code" }, { status: 400 });
  }

  return withAccount(async () => {
    try {
      return Response.json({ offices: await postOfficesIn(pinCode) });
    } catch (error) {
      console.error("PIN code list couldn't be read:", error instanceof Error ? error.message : error);
      return Response.json(
        { error: "PIN code search isn't working right now. Fill in the area, city and state yourself.", reason: "search-failed" },
        { status: 503 },
      );
    }
  });
}
