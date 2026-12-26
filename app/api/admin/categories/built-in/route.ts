import { withAdmin } from "@/app/lib/admin";
import { saveBuiltInMenu } from "@/app/lib/admin-categories";

// Saves the built-in menu to the database, so it can be changed in the admin panel. Does nothing
// once a menu is saved. Admins only.
export async function POST() {
  return withAdmin("menu", async () => {
    await saveBuiltInMenu();
    return Response.json({ saved: true });
  });
}
