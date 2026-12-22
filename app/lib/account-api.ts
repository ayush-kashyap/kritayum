import "server-only";
import { Error as MongooseError } from "mongoose";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { getCurrentUser } from "@/app/lib/session";

export type AccountUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

// Runs an account change for the signed-in customer and turns failures into answers the forms
// can show: 401 when signed out, 400 with a message per field, 503 while the database is down
export async function withAccount(run: (user: AccountUser) => Promise<Response>): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "You've been signed out. Sign in again to continue.", reason: "signed-out" }, { status: 401 });
    }
    return await run(user);
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't reach your account right now. Try again in a few minutes.");
    }
    if (error instanceof MongooseError.ValidationError) return validationErrorResponse(error);
    console.error("Account request failed:", error);
    return Response.json({ error: "Something went wrong. Try again in a moment." }, { status: 500 });
  }
}

export function validationErrorResponse(error: MongooseError.ValidationError) {
  // Address problems come as "addresses.2.pincode": the form only needs "pincode"
  const fields: Record<string, string> = {};
  for (const [path, fieldError] of Object.entries(error.errors)) {
    fields[path.split(".").at(-1) ?? path] = fieldError.message;
  }
  // The address limit belongs to the whole list rather than one field
  const message = fields.addresses ?? "Check the highlighted details";
  return Response.json({ error: message, reason: "invalid-details", fields }, { status: 400 });
}
