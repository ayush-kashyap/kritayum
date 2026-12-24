import "server-only";
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { DESIGN_TYPES } from "./custom-print";
import { readImageInfo, type ImageInfo } from "./image-size";
import { PHOTO_TYPES } from "./product-form";
import { R2_PUBLIC_URL } from "./product-view";

// Product photos go straight from the admin's browser to Cloudflare R2, through a link that lets
// them upload one photo for a few minutes. The site never handles the file, so there's no limit
// from the host on how big it can be, and the R2 keys never leave the server.
//
// Needs, in .env.local:
//   R2_ACCOUNT_ID                the Cloudflare account ID
//   R2_ACCESS_KEY_ID             from an R2 account API token with "Object Read & Write" on the bucket
//   R2_SECRET_ACCESS_KEY
//   R2_BUCKET                    the bucket's name
//   NEXT_PUBLIC_R2_PUBLIC_URL    the bucket's public address (see app/lib/product-view.ts)
// and, only for a bucket in the EU or another jurisdiction, R2_ENDPOINT: its S3 address,
// like https://<account id>.eu.r2.cloudflarestorage.com
// After changing NEXT_PUBLIC_R2_PUBLIC_URL, restart `npm run dev`. The dev server picks up .env.local
// changes, but reads next.config.ts (which allows photos from that address) only when it starts.

// How long an upload link works. A big photo on a slow connection still starts well within it.
const UPLOAD_LINK_SECONDS = 10 * 60;

function r2Settings() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const endpoint = (process.env.R2_ENDPOINT?.trim() || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")).replace(/\/+$/, "");
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket || !R2_PUBLIC_URL) return null;
  return { endpoint, accessKeyId, secretAccessKey, bucket };
}

// Whether the admin panel can upload photos: false until R2 is set up in .env.local
export function photoUploadsReady() {
  return r2Settings() !== null;
}

function clientFor(settings: NonNullable<ReturnType<typeof r2Settings>>) {
  return new AwsClient({ accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey, service: "s3", region: "auto" });
}

// A link that uploads one file to key, of exactly this type, and of exactly this many bytes when
// given: both are part of the signature, so R2 refuses any other file
async function uploadLink(settings: NonNullable<ReturnType<typeof r2Settings>>, key: string, type: string, bytes?: number) {
  const link = new URL(`${settings.endpoint}/${settings.bucket}/${key}`);
  link.searchParams.set("X-Amz-Expires", String(UPLOAD_LINK_SECONDS));
  const headers = new Headers({ "Content-Type": type });
  if (bytes !== undefined) headers.set("Content-Length", String(bytes));
  const signed = await clientFor(settings).sign(new Request(link, { method: "PUT", headers }), {
    aws: { signQuery: true, allHeaders: true },
  });
  return signed.url;
}

// A link that uploads one photo of the given type to the bucket, the key the product saves, and the
// address it's shown from here. Every photo gets a new name, so uploads never replace each other.
// null when R2 isn't set up.
export async function photoUploadLink(type: string) {
  const settings = r2Settings();
  const extension = PHOTO_TYPES[type];
  if (!settings || !extension) return null;
  const key = `products/${randomUUID()}.${extension}`;
  return { uploadUrl: await uploadLink(settings, key, type), key, url: `${R2_PUBLIC_URL}/${key}` };
}

// Customers' designs for custom prints are uploaded the same way, each customer's under their own
// folder, so a design can only be used by the customer who uploaded it
export const designFolder = (userId: string) => `designs/${userId}/`;
const DESIGN_KEY = /^designs\/[a-f\d]{24}\/[a-f\d-]{36}\.(png|jpg|webp)$/;

// Whether a key names a design this customer uploaded
export const isDesignKeyOf = (key: string, userId: string) => DESIGN_KEY.test(key) && key.startsWith(designFolder(userId));

// The address a design is shown from in this environment. Only the key is saved.
export const designUrl = (key: string) => `${R2_PUBLIC_URL}/${key}`;

// A link that uploads one design of this type and size for the customer. null when R2 isn't set up.
export async function designUploadLink(userId: string, type: string, bytes: number) {
  const settings = r2Settings();
  const extension = DESIGN_TYPES[type];
  if (!settings || !extension) return null;
  const key = `${designFolder(userId)}${randomUUID()}.${extension}`;
  return { uploadUrl: await uploadLink(settings, key, type, bytes), key, url: designUrl(key) };
}

// Enough of the file to find its size in pixels, past any camera details or colour profile first
const HEADER_BYTES = 512 * 1024;

export type StoredDesign = ImageInfo & { bytes: number };

// What an uploaded design really is, read from the file in the bucket: null when there's no such
// file, or "unreadable" when it isn't a PNG, JPEG or WebP image
export async function readStoredDesign(key: string): Promise<StoredDesign | "unreadable" | null> {
  const settings = r2Settings();
  if (!settings) throw new Error("R2 isn't set up");
  const response = await clientFor(settings).fetch(`${settings.endpoint}/${settings.bucket}/${key}`, {
    headers: { Range: `bytes=0-${HEADER_BYTES - 1}` },
    cache: "no-store",
  });
  // R2's answer is read to the end, not cancelled: cancelling the body of a fetch made on the server
  // never finishes in Next.js
  if (response.status === 404) {
    await response.arrayBuffer();
    return null;
  }
  if (response.status !== 206 && response.status !== 200) {
    await response.arrayBuffer();
    throw new Error(`R2 answered ${response.status} reading ${key}`);
  }
  const head = new Uint8Array(await response.arrayBuffer());
  // "bytes 0-524287/2345678": the whole file's size is after the slash
  const total = Number(response.headers.get("content-range")?.split("/")[1] ?? response.headers.get("content-length"));
  const info = readImageInfo(head);
  if (!info || !Number.isFinite(total) || total <= 0) return "unreadable";
  return { ...info, bytes: total };
}

// Deletes a design that can't be used. Already gone is fine.
export async function deleteStoredDesign(key: string) {
  const settings = r2Settings();
  if (!settings) return;
  const response = await clientFor(settings).fetch(`${settings.endpoint}/${settings.bucket}/${key}`, { method: "DELETE", cache: "no-store" });
  await response.arrayBuffer();
}
