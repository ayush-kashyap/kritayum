// India's 28 states and 8 union territories, for delivery addresses
export const INDIAN_STATES = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;

export type IndianState = (typeof INDIAN_STATES)[number];

export const MAX_ADDRESSES = 20;

// Indian PIN codes: six digits, never starting with 0
export const PIN_CODE = /^[1-9]\d{5}$/;

// Older names and spellings that address services still use
const STATE_ALIASES: Record<string, IndianState> = {
  andamanandnicobar: "Andaman and Nicobar Islands",
  chattisgarh: "Chhattisgarh",
  dadraandnagarhaveli: "Dadra and Nagar Haveli and Daman and Diu",
  damananddiu: "Dadra and Nagar Haveli and Daman and Diu",
  nationalcapitalterritoryofdelhi: "Delhi",
  nctofdelhi: "Delhi",
  newdelhi: "Delhi",
  orissa: "Odisha",
  pondicherry: "Puducherry",
  thedadraandnagarhavelianddamananddiu: "Dadra and Nagar Haveli and Daman and Diu",
  uttaranchal: "Uttarakhand",
};

const comparable = (name: string) => name.toLowerCase().replaceAll("&", "and").replace(/[^a-z]/g, "");

// Matches a state name from elsewhere to one in the list, or null if it isn't one
export function matchIndianState(name: string): IndianState | null {
  const key = comparable(name);
  if (!key) return null;
  return INDIAN_STATES.find((state) => comparable(state) === key) ?? STATE_ALIASES[key] ?? null;
}
