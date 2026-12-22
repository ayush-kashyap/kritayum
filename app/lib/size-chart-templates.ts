// Standard size charts an admin can start a product's chart from: typical body measurements and the
// usual conversions between sizing systems. Brands differ a little, so the admin form fills them in
// as a starting point, to check against the clothing and change where it differs.
//
// Plain data, shared by the admin form and its tests.

import type { MeasuredOn, SizeChart, SizeUnit } from "./size-chart";

export type SizeChartTemplate = {
  id: string;
  name: string;
  // What it's for, like "T-shirts, kurtas and sweatshirts"
  covers: string;
  unit: SizeUnit;
  measuredOn: MeasuredOn;
  // Sizing systems first, then lengths
  sizeSystems: string[];
  measurements: string[];
  // Each size with a value per column, in the order of sizeSystems then measurements
  rows: [size: string, values: string[]][];
};

export const SIZE_CHART_TEMPLATES: SizeChartTemplate[] = [
  {
    id: "mens-tops",
    name: "Men's & unisex tops",
    covers: "T-shirts, polos, kurtas, sweatshirts",
    unit: "in",
    measuredOn: "body",
    sizeSystems: [],
    measurements: ["Chest", "Waist"],
    rows: [
      ["XS", ["34–36", "28–30"]],
      ["S", ["36–38", "30–32"]],
      ["M", ["38–40", "32–34"]],
      ["L", ["40–42", "34–36"]],
      ["XL", ["42–44", "36–38"]],
      ["XXL", ["44–46", "38–40"]],
      ["3XL", ["46–48", "40–42"]],
    ],
  },
  {
    id: "mens-shirts",
    name: "Men's shirts",
    covers: "Formal and casual shirts, by collar",
    unit: "in",
    measuredOn: "body",
    sizeSystems: [],
    measurements: ["Neck", "Chest", "Waist"],
    rows: [
      ["XS", ["14.5", "34–36", "28–30"]],
      ["S", ["15", "36–38", "30–32"]],
      ["M", ["15.5–16", "38–40", "32–34"]],
      ["L", ["16.5", "40–42", "34–36"]],
      ["XL", ["17–17.5", "42–44", "36–38"]],
      ["XXL", ["18", "44–46", "38–40"]],
      ["3XL", ["18.5–19", "46–48", "40–42"]],
    ],
  },
  {
    id: "womens-tops",
    name: "Women's tops & dresses",
    covers: "Tops, T-shirts, kurtis, dresses",
    unit: "in",
    measuredOn: "body",
    sizeSystems: ["UK", "US", "EU"],
    measurements: ["Bust", "Waist", "Hip"],
    rows: [
      ["XS", ["6", "2", "34", "31–32", "24–25", "33–34"]],
      ["S", ["8", "4", "36", "33–34", "26–27", "35–36"]],
      ["M", ["10", "6", "38", "35–36", "28–29", "37–38"]],
      ["L", ["12", "8", "40", "37–38", "30–31", "39–40"]],
      ["XL", ["14", "10", "42", "39–41", "32–34", "41–43"]],
      ["XXL", ["16", "12", "44", "42–44", "35–37", "44–46"]],
      ["3XL", ["18", "14", "46", "45–47", "38–40", "47–49"]],
    ],
  },
  {
    id: "mens-jeans",
    name: "Men's jeans & trousers",
    covers: "Jeans, chinos, trousers, by waist size",
    unit: "in",
    measuredOn: "body",
    sizeSystems: ["International"],
    measurements: ["Waist", "Hip"],
    rows: [
      ["28", ["XS", "28–29", "35–36"]],
      ["30", ["S", "30–31", "37–38"]],
      ["32", ["M", "32–33", "39–40"]],
      ["34", ["L", "34–35", "41–42"]],
      ["36", ["XL", "36–37", "43–44"]],
      ["38", ["XXL", "38–39", "45–46"]],
      ["40", ["3XL", "40–41", "47–48"]],
    ],
  },
  {
    id: "womens-jeans",
    name: "Women's jeans & trousers",
    covers: "Jeans, trousers, palazzos, by waist size",
    unit: "in",
    measuredOn: "body",
    sizeSystems: ["International", "UK", "EU"],
    measurements: ["Waist", "Hip"],
    rows: [
      ["24", ["XS", "6", "34", "24–25", "33–34"]],
      ["26", ["S", "8", "36", "26–27", "35–36"]],
      ["28", ["M", "10", "38", "28–29", "37–38"]],
      ["30", ["L", "12", "40", "30–31", "39–40"]],
      ["32", ["XL", "14", "42", "32–33", "41–42"]],
      ["34", ["XXL", "16", "44", "34–35", "43–44"]],
      ["36", ["3XL", "18", "46", "36–37", "45–46"]],
    ],
  },
  {
    id: "mens-footwear",
    name: "Men's footwear",
    covers: "Shoes, sandals, slippers, by UK size",
    unit: "cm",
    measuredOn: "body",
    sizeSystems: ["UK", "US", "EU"],
    measurements: ["Foot length"],
    rows: [
      ["6", ["6", "7", "39–40", "24.5"]],
      ["7", ["7", "8", "40–41", "25.4"]],
      ["8", ["8", "9", "42", "26.2"]],
      ["9", ["9", "10", "43", "27.1"]],
      ["10", ["10", "11", "44–45", "27.9"]],
      ["11", ["11", "12", "45–46", "28.8"]],
      ["12", ["12", "13", "47", "29.6"]],
    ],
  },
  {
    id: "womens-footwear",
    name: "Women's footwear",
    covers: "Shoes, sandals, juttis, by UK size",
    unit: "cm",
    measuredOn: "body",
    sizeSystems: ["UK", "US", "EU"],
    measurements: ["Foot length"],
    rows: [
      ["3", ["3", "5", "35–36", "22"]],
      ["4", ["4", "6", "37", "22.9"]],
      ["5", ["5", "7", "38", "23.7"]],
      ["6", ["6", "8", "39–40", "24.5"]],
      ["7", ["7", "9", "40–41", "25.4"]],
      ["8", ["8", "10", "42", "26.2"]],
    ],
  },
  {
    id: "kids",
    name: "Kids' clothing",
    covers: "Boys' and girls' clothing, by age",
    unit: "cm",
    measuredOn: "body",
    sizeSystems: ["EU"],
    measurements: ["Height", "Chest"],
    rows: [
      ["2-3 Y", ["98", "92–98", "52–54"]],
      ["3-4 Y", ["104", "98–104", "54–56"]],
      ["4-5 Y", ["110", "104–110", "56–58"]],
      ["5-6 Y", ["116", "110–116", "58–60"]],
      ["6-7 Y", ["122", "116–122", "60–62"]],
      ["7-8 Y", ["128", "122–128", "62–64"]],
      ["8-9 Y", ["134", "128–134", "64–67"]],
      ["9-10 Y", ["140", "134–140", "67–70"]],
      ["10-11 Y", ["146", "140–146", "70–73"]],
      ["11-12 Y", ["152", "146–152", "73–76"]],
    ],
  },
];

// A template as a chart, its rows in its own order
export function chartFromTemplate(template: SizeChartTemplate): Omit<SizeChart, "note"> {
  return {
    unit: template.unit,
    measuredOn: template.measuredOn,
    measurements: [...template.sizeSystems, ...template.measurements],
    sizeSystems: [...template.sizeSystems],
    rows: template.rows.map(([size, values]) => ({ size, values: [...values] })),
  };
}

// "S to 3XL" or "28 to 40"
export function templateSizeRange(template: SizeChartTemplate) {
  const sizes = template.rows.map(([size]) => size);
  return sizes.length > 1 ? `${sizes[0]} to ${sizes.at(-1)}` : (sizes[0] ?? "");
}
