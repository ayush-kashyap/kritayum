// Downloads India Post's list of post offices (the All India Pincode Directory on data.gov.in)
// and saves what the address form's PIN code search needs to data/pin-codes.json.gz.
//
//   npm run pin-codes:update
//
// Needs DATA_GOV_IN_API_KEY in .env.local (a free key from data.gov.in). India Post updates the
// list every month; new PIN codes are rare, so running this every few months is plenty.
// The data is under the Government Open Data License – India, which asks for credit: the PIN code
// list in the address form says "PIN code data: India Post".
//
// To re-process a saved download instead of fetching again: --from-file <download.json>,
// where the file is { updated, records } as this script fetches them. --save-raw <file> saves one.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { matchIndianState } from "../app/lib/indian-states.ts";

const RESOURCE = "https://api.data.gov.in/resource/5c2f62fe-5afa-4119-a499-fec9d604d5bd";
const PAGE = 5000;
const OUTPUT = new URL("../data/pin-codes.json.gz", import.meta.url);
const flag = (name) => {
  const at = process.argv.indexOf(name);
  return at === -1 ? null : process.argv[at + 1];
};

async function download() {
  const key = process.env.DATA_GOV_IN_API_KEY;
  if (!key) throw new Error("DATA_GOV_IN_API_KEY isn't set. Add it to .env.local.");
  const records = [];
  let total = Infinity;
  let updated = "";
  for (let offset = 0; offset < total; offset += PAGE) {
    let page;
    for (let attempt = 1; !page; attempt++) {
      try {
        const query = new URLSearchParams({ "api-key": key, format: "json", limit: String(PAGE), offset: String(offset) });
        const response = await fetch(`${RESOURCE}?${query}`, { signal: AbortSignal.timeout(120_000) });
        if (!response.ok) throw new Error(`data.gov.in answered ${response.status}`);
        page = await response.json();
      } catch (error) {
        // Never prints the address: the key is in it
        if (attempt === 5) throw new Error(`Gave up at row ${offset}: ${error.message}`);
        console.log(`Row ${offset}: ${error.message}; trying again`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
      }
    }
    total = Number(page.total);
    updated = page.updated_date;
    records.push(...page.records);
    process.stdout.write(`\rDownloaded ${records.length} of ${total} post offices`);
  }
  process.stdout.write("\n");
  if (records.length !== total) throw new Error(`Got ${records.length} post offices, expected ${total}`);
  return { updated, records };
}

// Short forms that stay in capitals: those listed, and any word with no vowel (BSF, CRPF, NTPC)
const ABBREVIATIONS = new Set(
  "GPO HPO IIT IIM ITI NIT IAF AIIMS ONGC ISRO BHEL SAIL HAL BEL DRDO CISF ITBP IOC ECIL PGI MES BARC IISC RBI SBI LIC JNU ESI".split(" "),
);

// "PRAYAGRAJ" → "Prayagraj", "24 PARAGANAS NORTH" → "24 Paraganas North", "JAISALMER BSF" → "Jaisalmer BSF"
function titleCase(text) {
  return text
    .toLowerCase()
    .replace(/(^|[^a-z'])([a-z])/g, (_, before, letter) => before + letter.toUpperCase())
    .replace(/\b[A-Z][a-z]+\b/g, (word) =>
      ABBREVIATIONS.has(word.toUpperCase()) || (word.length > 1 && !/[aeiouy]/i.test(word)) ? word.toUpperCase() : word,
    )
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii)\b/g, (numeral) => numeral.toUpperCase())
    .replace(/ (And|Of) /g, (word) => word.toLowerCase());
}
const shouting = (text) => !/[a-z]/.test(text);
const comparable = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

// The office type India Post adds to names: Branch, Sub, Head and Town Sub Office, and "ND" for
// offices that don't deliver ("Parabada NDSO", "Diu Bazar ND TSO")
const OFFICE_TYPE = /(?<![A-Za-z])(?:N\.?D\.? ?)?(?:T\.?)?(?:B\.?O|S\.?O|H\.?O)\.?(?![A-Za-z])/g;
const NOT_DELIVERING = /\s+N\.?D$/;

// The district stands in for the city: India Post's list has no town. Districts named after a
// city's parts are the city: "Bengaluru Urban" and "Mumbai Suburban"; Delhi's districts ("South",
// "North West") are Delhi.
function cityName(district, state) {
  const raw = district.trim();
  if (!raw || raw === "NA") return null;
  const name = (shouting(raw) ? titleCase(raw) : raw).replace(/\s+(Urban|Suburban)$/i, "");
  if (state === "Delhi") return name === "New Delhi" ? name : "Delhi";
  if (state === "Sikkim") return name.replace(/ District$/, " Sikkim");
  if (name === "Leh Ladakh") return "Leh";
  return name.replace(/ District$/, "");
}

// "Indiranagar S.O (Bengaluru)" → "Indiranagar", "Jogia  B.O (Alauli S.O)" → "Jogia",
// "BASWAPUR B.O" → "Baswapur". Village markers such as "Hangarga(B)" stay.
function areaName(office, district, state) {
  let name = office.replace(/\s+/g, " ").trim();
  // The office it reports to
  name = name.replace(/\s*\(([^)]*)\)/g, (bracket, inside) => (new RegExp(OFFICE_TYPE.source).test(inside) ? " " : bracket));
  name = name.replace(OFFICE_TYPE, " ").replace(/\s+post office$/i, "").trim().replace(NOT_DELIVERING, "");
  // Typed without a space: "MallapurB.O", "Anjangaon Bari EB.O"
  name = name.replace(/\s*E?[BSH]\.O\.?N?$/, "");
  // A bracket India Post never closed: "Palavakkam (Tiruvall"
  if ((name.match(/\(/g) ?? []).length > (name.match(/\)/g) ?? []).length) name = name.slice(0, name.lastIndexOf("("));
  if (shouting(name)) name = titleCase(name);
  // The district again: "Indiranagar (Bengaluru)", "Ashok Nagar (West Delhi)"
  const where = comparable(`${district} ${state}`);
  name = name.replace(/\s*\(([^)]*)\)/g, (bracket, inside) =>
    comparable(inside).length >= 4 && where.includes(comparable(inside)) ? " " : bracket,
  );
  return name
    .replace(/(\S)\(/g, "$1 (")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s+/g, " ")
    .replace(/[\s.,-]+$/, "")
    .trim();
}

function mostCommon(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function build({ updated, records }) {
  const offices = [];
  let counters = 0;
  for (const record of records) {
    const pinCode = String(record.pincode).trim();
    if (!/^[1-9]\d{5}$/.test(pinCode)) throw new Error(`Not a PIN code: ${pinCode}`);
    // Counters inside other offices (courts, tribunals) aren't places
    if (/counter/i.test(record.officename)) {
      counters++;
      continue;
    }
    const state = matchIndianState(record.statename);
    const city = cityName(record.district, state);
    const area = areaName(record.officename, record.district, record.statename);
    if (!area) throw new Error(`No name left for ${record.officename}`);
    if (/[|~]/.test(area) || /[|~]/.test(city ?? "")) throw new Error(`Separator in ${area}, ${city}`);
    offices.push({ pinCode, area, city, state, division: record.divisionname });
  }

  // About 700 offices have no district or state ("NA"). Most share their PIN code with offices
  // that do; the rest get the state their postal division is in, and no city.
  const byPin = Map.groupBy(offices.filter((o) => o.state), (o) => o.pinCode);
  const byDivision = Map.groupBy(offices.filter((o) => o.state), (o) => o.division);
  let filledIn = 0;
  for (const office of offices) {
    if (office.state) continue;
    const siblings = byPin.get(office.pinCode);
    if (siblings) {
      const [city, state] = mostCommon(siblings.map((o) => `${o.city ?? ""}~${o.state}`)).split("~");
      Object.assign(office, { city: city || null, state });
    } else {
      office.state = mostCommon((byDivision.get(office.division) ?? []).map((o) => o.state));
    }
    if (!office.state) throw new Error(`No state for ${office.area} ${office.pinCode}`);
    filledIn++;
  }

  // Each [city, state] once; offices point to theirs by number
  const places = [];
  const placeIndex = new Map();
  const placeOf = (city, state) => {
    const key = `${city}~${state}`;
    if (!placeIndex.has(key)) {
      placeIndex.set(key, places.length);
      places.push([city, state]);
    }
    return placeIndex.get(key);
  };
  const pins = {};
  for (const [pinCode, list] of Map.groupBy(offices, (o) => o.pinCode)) {
    const seen = new Set();
    pins[pinCode] = list
      .map((o) => ({ area: o.area, place: placeOf(o.city ?? "", o.state) }))
      .filter(({ area, place }) => {
        const key = `${comparable(area)}~${place}`;
        return !seen.has(key) && seen.add(key);
      })
      .sort((a, b) => a.area.localeCompare(b.area, "en"))
      .map(({ area, place }) => `${area}~${place}`)
      .join("|");
  }

  return {
    data: {
      source: "India Post, All India Pincode Directory (data.gov.in), Government Open Data License – India",
      updated,
      downloaded: new Date().toISOString(),
      places,
      pins: Object.fromEntries(Object.entries(pins).sort(([a], [b]) => a.localeCompare(b))),
    },
    stats: { offices: offices.length, pinCodes: Object.keys(pins).length, places: places.length, counters, filledIn },
  };
}

const fromFile = flag("--from-file");
const raw = fromFile ? JSON.parse(readFileSync(fromFile, "utf8")) : await download();
const saveRaw = flag("--save-raw");
if (saveRaw) writeFileSync(saveRaw, JSON.stringify(raw));
const { data, stats } = build(raw);
const zipped = gzipSync(JSON.stringify(data), { level: 9 });
writeFileSync(OUTPUT, zipped);
console.log(
  `Saved ${stats.pinCodes} PIN codes, ${stats.offices} post offices in ${stats.places} districts ` +
    `(${(zipped.length / 1024 / 1024).toFixed(1)} MB) to data/pin-codes.json.gz. List updated ${data.updated}. ` +
    `Left out ${stats.counters} counters; found the state for ${stats.filledIn} offices India Post left blank.`,
);
