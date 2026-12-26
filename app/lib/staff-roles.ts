// Who can do what in the admin panel. Shared with the browser, so it holds nothing private.
//
// The super admins are the email addresses in ADMIN_EMAILS (see admin-access.ts): set on the server,
// never in the panel, so nobody can lock them out. Everyone else on the team has one role, saved in
// the database (models/staff-member.ts). Roles are ranked: someone who can manage the team gives,
// changes and takes away only roles ranked below their own, and only for people whose role is below
// their own. So an Admin can only be made by a super admin, and nobody can raise themselves or
// someone at their own level.

// The parts of the admin panel, each a permission
export const ADMIN_AREAS = ["orders", "products", "coupons", "menu", "emails", "insights", "settings", "team"] as const;
export type AdminArea = (typeof ADMIN_AREAS)[number];

export const AREA_LABELS: Record<AdminArea, string> = {
  orders: "Orders",
  products: "Products",
  coupons: "Coupons",
  menu: "Menu",
  emails: "Emails",
  insights: "Insights",
  settings: "Settings",
  team: "Team",
};

// The roles that can be given in the panel, highest first
export const STAFF_ROLES = ["admin", "manager", "catalog", "fulfilment", "marketing"] as const;
export type GrantableRole = (typeof STAFF_ROLES)[number];
export type StaffRole = "super-admin" | GrantableRole;

export const isGrantableRole = (value: unknown): value is GrantableRole => STAFF_ROLES.includes(value as GrantableRole);

export const ROLES: Record<StaffRole, { label: string; rank: number; areas: readonly AdminArea[]; description: string }> = {
  "super-admin": {
    label: "Super admin",
    rank: 100,
    areas: ADMIN_AREAS,
    description: "Everything, including making Admins. Set on the server only.",
  },
  admin: {
    label: "Admin",
    rank: 80,
    areas: ADMIN_AREAS,
    description: "Everything, including the shop's settings. Gives Manager and the roles below.",
  },
  manager: {
    label: "Manager",
    rank: 60,
    areas: ["orders", "products", "coupons", "menu", "emails", "insights", "team"],
    description: "Runs the shop day to day, without its settings. Gives Catalog, Fulfilment and Marketing.",
  },
  catalog: {
    label: "Catalog",
    rank: 20,
    areas: ["products", "menu"],
    description: "Adds and edits products, stock and the shop's menu.",
  },
  fulfilment: {
    label: "Fulfilment",
    rank: 20,
    areas: ["orders"],
    description: "Handles orders: packing, shipping, receipts, cancellations and refunds.",
  },
  marketing: {
    label: "Marketing",
    rank: 20,
    areas: ["coupons", "emails", "insights"],
    description: "Runs coupons and emails to customers, and sees abandoned carts and checkouts.",
  },
};

// Whether a role can use a part of the panel
export const canUse = (role: StaffRole | null | undefined, area: AdminArea) => Boolean(role && ROLES[role].areas.includes(area));

// The roles this role can give: those ranked below it, when it can manage the team
export function rolesGivenBy(role: StaffRole | null | undefined): GrantableRole[] {
  if (!role || !canUse(role, "team")) return [];
  return STAFF_ROLES.filter((other) => ROLES[other].rank < ROLES[role].rank);
}

// Whether someone with this role can change or remove someone who has the other
export const canManage = (role: StaffRole | null | undefined, other: StaffRole) =>
  Boolean(role && canUse(role, "team") && ROLES[other].rank < ROLES[role].rank);

// How a role reads, such as "Manager", or "Super admin, viewing as Manager" while a super admin views
// the panel as another role. Also reads the history's "super-admin:manager" (lib/admin-team.ts).
export function roleText(role: string, realRole: string = role) {
  const label = (value: string) => (value in ROLES ? ROLES[value as StaffRole].label : value);
  if (role.includes(":")) [realRole, role] = role.split(":");
  return role === realRole ? label(role) : `${label(realRole)}, viewing as ${label(role)}`;
}

// The most people the panel keeps on the team, so a mistake can't fill the database
export const MAX_STAFF = 200;
