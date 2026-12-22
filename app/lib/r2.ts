import "server-only";
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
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
// After changing NEXT_PUBLIC_R2_PUBLIC_URL, restart `pnpm run dev`. The dev server picks up .env.local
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

// A link that uploads one photo of the given type to the bucket, and the address it's shown from
// afterwards. Every photo gets a new name, so uploads never replace each other. null when R2 isn't
// set up.
export async function photoUploadLink(type: string) {
  const settings = r2Settings();
  const extension = PHOTO_TYPES[type];
  if (!settings || !extension) return null;
  const key = `products/${randomUUID()}.${extension}`;
  const client = new AwsClient({
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    service: "s3",
    region: "auto",
  });
  const link = new URL(`${settings.endpoint}/${settings.bucket}/${key}`);
  link.searchParams.set("X-Amz-Expires", String(UPLOAD_LINK_SECONDS));
  // The content type is part of the signature, so the browser must upload exactly that type
  const signed = await client.sign(new Request(link, { method: "PUT", headers: { "Content-Type": type } }), {
    aws: { signQuery: true, allHeaders: true },
  });
  return { uploadUrl: signed.url, url: `${R2_PUBLIC_URL}/${key}` };
}
