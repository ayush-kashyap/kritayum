import "server-only";
import { Error as MongooseError } from "mongoose";
import { notFound, redirect } from "next/navigation";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { unavailableResponse } from "@/app/lib/http";
import { loginPathFor } from "@/app/lib/return-path";
import { getCurrentUser } from "@/app/lib/session";
import { isAdminEmail } from "./admin-access";
import { passwordRequired } from "./account-api";

export type Admin = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

// The signed-in admin, for an admin page. Signed-out visitors go to sign-in and come back to path
// afterwards; anyone else gets "page not found", so the panel doesn't show it exists. null means
// the database is down, and the page should say so.
export async function loadAdmin(path: string): Promise<Admin | null> {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch (error) {
    if (isDatabaseUnavailable(error)) return null;
    throw error;
  }
  if (!user) redirect(loginPathFor(path));
  if (!isAdminEmail(user.email)) notFound();
  if (!user.passwordSetAt) redirect("/set-password");
  return user;
}

// Runs an admin request and turns failures into answers the admin pages can show: 401 when signed
// out, 403 for anyone who isn't an admin, 400 with a message per field, 503 while the database is down
export async function withAdmin(run: () => Promise<Response>): Promise<Response> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "You've been signed out. Sign in again to continue.", reason: "signed-out" }, { status: 401 });
    }
    if (!isAdminEmail(user.email)) {
      return Response.json({ error: "Only admins can do this.", reason: "not-admin" }, { status: 403 });
    }
    if (!user.passwordSetAt) return passwordRequired();
    return await run();
  } catch (error) {
    if (isDatabaseUnavailable(error)) {
      return unavailableResponse("We can't reach the database right now. Try again in a few minutes.");
    }
    if (error instanceof MongooseError.ValidationError) return fieldErrorsResponse(fieldErrorsFrom(error));
    console.error("Admin request failed:", error);
    return Response.json({ error: "Something went wrong. Try again in a moment." }, { status: 500 });
  }
}

// One message per field. A problem with one size comes as "sizes.2": the form only needs "sizes".
export function fieldErrorsFrom(error: MongooseError.ValidationError) {
  const fields: Record<string, string> = {};
  for (const [path, fieldError] of Object.entries(error.errors)) {
    fields[path.split(".")[0]] ??= fieldError.message;
  }
  return fields;
}

export function fieldErrorsResponse(fields: Record<string, string>) {
  return Response.json({ error: "Check the highlighted details", reason: "invalid-details", fields }, { status: 400 });
}
