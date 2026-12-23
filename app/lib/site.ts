// The site's contact inboxes, shown on the help center

// Bulk and large orders, and enquiries about them. Nothing else goes here.
export const ORDERS_EMAIL = "orders@kritayum.in";

// Everything else: help with an order, a delivery or a return, signing in, the account, custom prints
export const SUPPORT_EMAIL = "support@kritayum.in";

// The contact list on the help center, the footer and the policy pages
export const CONTACTS = [
  { label: "Help with orders, and everything else", email: SUPPORT_EMAIL },
  { label: "Bulk and large orders only", email: ORDERS_EMAIL },
];
