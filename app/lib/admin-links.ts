// Addresses of the admin panel's pages, for the Edit buttons admins see in the shop. Kept apart from
// admin-access.ts, which only the server may load. The panel is at ADMIN_PATH there.

export const adminProductPath = (id: string) => `/v1/admin/products/${id}`;

// The menu editor, opened at one category when a path like /women/western-wear is given
export const adminMenuPath = (categoryPath?: string) =>
  categoryPath ? `/v1/admin/menu?path=${categoryPath.split("/").map(encodeURIComponent).join("/")}` : "/v1/admin/menu";
