// The menu the site starts with. The live menu comes from the categories saved in MongoDB:
// `pnpm categories:seed` copies this list there to start from, and the site falls back to it
// while nothing is saved or the database can't be reached.
//
// Three levels at most: a top item in the header (Women), the groups in its drop-down (Western
// Wear), and the categories under each group (Tops). Each page's address is made from the slugs,
// like /women/western-wear/tops, so a slug must be unique among its siblings.
//
// Plain data with no imports, so scripts can load it too.

export type CategorySeed = {
  name: string;
  slug: string;
  // For search engines; pages without one get a general description
  description?: string;
  children?: CategorySeed[];
};

const group = (name: string, slug: string, children: [string, string][]): CategorySeed => ({
  name,
  slug,
  children: children.map(([childName, childSlug]) => ({ name: childName, slug: childSlug })),
});

export const DEFAULT_CATEGORIES: CategorySeed[] = [
  { name: "Newly Arrived", slug: "newly-arrived", description: "The newest clothing at Kritayum, just added." },
  { name: "Sale", slug: "sale", description: "Clothing and accessories on sale at Kritayum." },
  { name: "Collections", slug: "collections", description: "Kritayum's clothing collections." },
  {
    name: "Women",
    slug: "women",
    description: "Shop women's clothing online in India at Kritayum, plus custom printed T-shirts and apparel made on demand.",
    children: [
      group("Indian & Fusion Wear", "indian-and-fusion-wear", [
        ["Kurtas & Suits", "kurtas-and-suits"],
        ["Kurtis & Tunics", "kurtis-and-tunics"],
        ["Sarees", "sarees"],
        ["Lehenga Cholis", "lehenga-cholis"],
        ["Ethnic Dresses", "ethnic-dresses"],
        ["Skirts & Palazzos", "skirts-and-palazzos"],
        ["Dupattas & Shawls", "dupattas-and-shawls"],
      ]),
      group("Western Wear", "western-wear", [
        ["Tops", "tops"],
        ["T-Shirts", "t-shirts"],
        ["Shirts", "shirts"],
        ["Dresses", "dresses"],
        ["Co-ord Sets", "co-ord-sets"],
        ["Jeans", "jeans"],
        ["Trousers & Pants", "trousers-and-pants"],
        ["Jackets & Shrugs", "jackets-and-shrugs"],
      ]),
      group("Lounge & Sleepwear", "lounge-and-sleepwear", [
        ["Night Suits", "night-suits"],
        ["Loungewear", "loungewear"],
      ]),
      group("Custom Print", "custom-print", [
        ["Custom T-Shirts", "custom-t-shirts"],
        ["Custom Hoodies", "custom-hoodies"],
      ]),
    ],
  },
  {
    name: "Men",
    slug: "men",
    description: "Shop men's clothing online in India at Kritayum, plus custom printed T-shirts and apparel made on demand.",
    children: [
      group("Topwear", "topwear", [
        ["T-Shirts", "t-shirts"],
        ["Casual Shirts", "casual-shirts"],
        ["Formal Shirts", "formal-shirts"],
        ["Polo T-Shirts", "polo-t-shirts"],
        ["Sweatshirts & Hoodies", "sweatshirts-and-hoodies"],
        ["Jackets", "jackets"],
      ]),
      group("Indian & Festive Wear", "indian-and-festive-wear", [
        ["Kurtas & Kurta Sets", "kurtas-and-kurta-sets"],
        ["Nehru Jackets", "nehru-jackets"],
        ["Sherwanis", "sherwanis"],
        ["Dhotis & Pyjamas", "dhotis-and-pyjamas"],
      ]),
      group("Bottomwear", "bottomwear", [
        ["Jeans", "jeans"],
        ["Trousers", "trousers"],
        ["Shorts", "shorts"],
        ["Track Pants & Joggers", "track-pants-and-joggers"],
      ]),
      group("Custom Print", "custom-print", [
        ["Custom T-Shirts", "custom-t-shirts"],
        ["Custom Hoodies", "custom-hoodies"],
      ]),
    ],
  },
  {
    name: "Kids",
    slug: "kids",
    description: "Shop kids' clothing online in India at Kritayum, plus custom printed T-shirts and apparel made on demand.",
    children: [
      group("Boys", "boys", [
        ["T-Shirts", "t-shirts"],
        ["Shirts", "shirts"],
        ["Kurta Sets", "kurta-sets"],
        ["Shorts & Trousers", "shorts-and-trousers"],
      ]),
      group("Girls", "girls", [
        ["Dresses", "dresses"],
        ["Tops & T-Shirts", "tops-and-t-shirts"],
        ["Lehenga Cholis", "lehenga-cholis"],
        ["Kurta Sets", "kurta-sets"],
      ]),
      group("Infants", "infants", [
        ["Rompers & Onesies", "rompers-and-onesies"],
        ["Clothing Sets", "clothing-sets"],
      ]),
      group("Custom Print", "custom-print", [["Custom T-Shirts", "custom-t-shirts"]]),
    ],
  },
  {
    name: "Accessories",
    slug: "accessories",
    description: "Shop fashion accessories online in India at Kritayum to complete your look.",
    children: [
      group("Bags & Wallets", "bags-and-wallets", [
        ["Handbags", "handbags"],
        ["Tote Bags", "tote-bags"],
        ["Wallets", "wallets"],
      ]),
      group("Jewellery", "jewellery", [
        ["Earrings", "earrings"],
        ["Necklaces & Pendants", "necklaces-and-pendants"],
        ["Bangles & Bracelets", "bangles-and-bracelets"],
      ]),
      group("Caps, Belts & More", "caps-belts-and-more", [
        ["Caps & Hats", "caps-and-hats"],
        ["Belts", "belts"],
        ["Socks", "socks"],
      ]),
    ],
  },
];
