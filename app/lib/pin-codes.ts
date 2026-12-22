import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

// India Post's post offices by PIN code, for the PIN code search in the address form. The data is
// in data/pin-codes.json.gz, made by scripts/update-pin-codes.mjs from India Post's All India
// Pincode Directory (data.gov.in, Government Open Data License – India). Read once, when first needed.

// A post office: its name stands for the area. The city is its district, and empty for the few
// offices India Post lists without one.
export type PostOffice = { area: string; city: string; state: string };

type PinCodeFile = {
  // [city, state] pairs
  places: [string, string][];
  // PIN code → "area~place|area~place", place being a number in `places`
  pins: Record<string, string>;
};

const FILE = join(process.cwd(), "data", "pin-codes.json.gz");
let loading: Promise<PinCodeFile> | null = null;

function pinCodeFile() {
  loading ??= readFile(FILE)
    .then((zipped) => promisify(gunzip)(zipped))
    .then((json) => JSON.parse(json.toString("utf8")) as PinCodeFile)
    .catch((error: unknown) => {
      // Tried again on the next search
      loading = null;
      throw error;
    });
  return loading;
}

// The post offices in a PIN code, A to Z; none for a PIN code India Post doesn't have
export async function postOfficesIn(pinCode: string): Promise<PostOffice[]> {
  const { places, pins } = await pinCodeFile();
  if (!Object.hasOwn(pins, pinCode)) return [];
  return pins[pinCode].split("|").map((office) => {
    const [area, place] = office.split("~");
    const [city, state] = places[Number(place)] ?? ["", ""];
    return { area, city, state };
  });
}
