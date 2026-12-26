import { NextResponse, type NextRequest } from "next/server";
import { isAdminPath, staffRoleFor } from "@/app/lib/admin-access";
import { isCategoryPath } from "@/app/lib/category-store";
import { CATEGORY_ROUTE } from "@/app/lib/category-tree";
import { isDatabaseUnavailable } from "@/app/lib/db";
import { DEVICE_COOKIE, DEVICE_COOKIE_OPTIONS, isDeviceId, newDeviceId } from "@/app/lib/device-id";
import { loginPathFor, safeReturnPath } from "@/app/lib/return-path";
import { findSession, SESSION_COOKIE } from "@/app/lib/session-token";
import { UserModel } from "@/app/models/user";

// Runs before pages render. For /login, the /account pages and the admin panel it makes real
// redirects, so the browser never shows the wrong page first. For other pages it finds the
// category pages. A browser's first page also gives it its device cookie (lib/device-id.ts), so the
// limits on codes and sign-in tries count it on its own rather than with its whole network.
export async function proxy(request: NextRequest) {
  const response = await route(request);
  if (!isDeviceId(request.cookies.get(DEVICE_COOKIE)?.value)) {
    response.cookies.set(DEVICE_COOKIE, newDeviceId(), DEVICE_COOKIE_OPTIONS);
  }
  return response;
}

async function route(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (isAdminPath(pathname)) return adminPage(request);

  if (isAccountPage(pathname)) {
    // Only looks for the cookie, without asking the database, so the page starts showing at
    // once. The page checks the session itself while its loader shows, and sends anyone whose
    // session has ended to sign-in.
    if (!request.cookies.has(SESSION_COOKIE)) {
      // Signed-out visitors sign in first, then come back to the account page they asked for
      return NextResponse.redirect(new URL(loginPathFor(pathname), request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/login") {
    const session = await checkSession(request);
    let response = NextResponse.next();
    if (session === "valid") {
      // Signed-in customers can't open the sign-in page: send them where they were going
      response = NextResponse.redirect(new URL(safeReturnPath(searchParams.get("next")), request.url));
    }
    // A cookie for a session that no longer exists would keep showing the account menu, so remove it
    if (session === "invalid") response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  return categoryPage(request);
}

// Category pages are built under /category but shown at their own address, like /women/western-wear.
// Deciding here, before the page starts, means an address that isn't a category gets a real 404
// rather than a "not found" page sent with a 200 status.
async function categoryPage(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // The /category address of a page is only shown at its own address
  if (pathname === CATEGORY_ROUTE || pathname.startsWith(`${CATEGORY_ROUTE}/`)) {
    const url = request.nextUrl.clone();
    url.pathname = pathname.slice(CATEGORY_ROUTE.length) || "/";
    return NextResponse.redirect(url, 308);
  }
  if (pathname !== "/" && (await isCategoryPath(pathname))) {
    const url = request.nextUrl.clone();
    url.pathname = `${CATEGORY_ROUTE}${pathname}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

// The admin panel is checked in full here, with the database: signed-out visitors go to sign-in,
// and anyone not on the team gets a real 404, as if the panel weren't there. The pages check again,
// with the role.
async function adminPage(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // With the query, so an admin link like /v1/admin/menu?path=/men opens where it pointed after signing in
  const toSignIn = () => NextResponse.redirect(new URL(loginPathFor(pathname + search), request.url));
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return toSignIn();
  try {
    const session = await findSession(token);
    if (!session) {
      const response = toSignIn();
      response.cookies.delete(SESSION_COOKIE);
      return response;
    }
    const user = await UserModel.findById(session.user, { email: 1 }).lean();
    // Anyone on the team gets in; each page then checks their role includes it
    if (user && (await staffRoleFor(user.email))) return NextResponse.next();
    // No page has this address, so Next.js answers with its 404 page
    return NextResponse.rewrite(new URL("/_no-admin-access", request.url));
  } catch (error) {
    // The page itself says the database can't be reached
    if (isDatabaseUnavailable(error)) return NextResponse.next();
    throw error;
  }
}

// The account pages, and checkout, which places an order for the signed-in customer
function isAccountPage(pathname: string) {
  return pathname === "/account" || pathname.startsWith("/account/") || pathname === "/checkout";
}

// "unknown" when the database is down: the pages then show the form or an error instead of redirecting
async function checkSession(request: NextRequest): Promise<"none" | "valid" | "invalid" | "unknown"> {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return "none";
  try {
    return (await findSession(token)) ? "valid" : "invalid";
  } catch (error) {
    if (isDatabaseUnavailable(error)) return "unknown";
    throw error;
  }
}

export const config = {
  // Every page, but not API routes, Next.js's own files, or files like favicon.ico
  matcher: ["/((?!api/|_next/|_vercel/|.*\\.[a-zA-Z0-9]+$).*)"],
};
