import { withAdmin } from "@/app/lib/admin";
import { readJsonBody } from "@/app/lib/http";
import { saveShopSettings } from "@/app/lib/shop-settings";

// Changes the shop's settings: { cancellationCharge } (whole rupees). Answers 200 { settings }, or
// 400 with a message per field.
export async function PATCH(request: Request) {
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const { cancellationCharge } = body;
  if (typeof cancellationCharge !== "number" || !Number.isFinite(cancellationCharge)) {
    return Response.json(
      { error: "Check the highlighted details", reason: "invalid-details", fields: { cancellationCharge: "Enter the charge in whole rupees" } },
      { status: 400 },
    );
  }
  return withAdmin(async () => Response.json({ settings: await saveShopSettings({ cancellationCharge }) }));
}
