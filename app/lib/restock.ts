import "server-only";
import type { Types } from "mongoose";
import { OBJECT_ID } from "@/app/lib/cart-lines";
import { isDuplicateKeyError, requireDatabase } from "@/app/lib/db";
import { renderBackInStockEmail } from "@/app/lib/emails/order-email";
import { sendEmail, senderAddress } from "@/app/lib/mail";
import { firstPhoto, productPath } from "@/app/lib/product-view";
import { SUPPORT_EMAIL } from "@/app/lib/site";
import { siteOrigin } from "@/app/lib/site-origin";
import { readStock } from "@/app/lib/stock";
import { ProductModel } from "@/app/models/product";
import { RestockRequestModel } from "@/app/models/restock-request";
import { UserModel } from "@/app/models/user";

// "Notify me": a signed-in customer asks to be emailed when a sold-out size of a product is back.
// Nothing is emailed by itself: the Insights page lists who's waiting, and the shop sends the emails
// from there once the size is back. Each request is emailed once, through Brevo (mail.ts).

const DAY_MS = 24 * 60 * 60 * 1000;
// How long an emailed request is kept, then MongoDB deletes it
const KEEP_NOTIFIED_DAYS = 30;
// The most sizes one account can wait for at once
export const MAX_WAITING = 50;

// The sizes of a product this customer is waiting for
export async function waitingSizes(userId: Types.ObjectId, productId: string) {
  if (!OBJECT_ID.test(productId)) return [];
  await requireDatabase();
  const rows = await RestockRequestModel.find({ user: userId, product: productId, notifiedAt: { $exists: false } }, { size: 1 }).lean();
  return rows.map((row) => row.size);
}

export type RestockProblem = { status: number; reason: string; error: string };

// The product and size a customer can wait for: one the shop sells, with its stock counted and none
// left. A problem otherwise.
async function soldOutSize(productId: string, size: string): Promise<RestockProblem | null> {
  const product = OBJECT_ID.test(productId)
    ? await ProductModel.findOne({ _id: productId, visible: true }, { sizes: 1, trackStock: 1, stock: 1 }).lean()
    : null;
  if (!product) return { status: 404, reason: "not-found", error: "This product isn't on sale any more." };
  if (!product.sizes.includes(size)) return { status: 404, reason: "no-size", error: `This product doesn't come in size ${size} any more.` };
  const left = readStock(product, product.sizes)?.[size] ?? null;
  if (left === null || left > 0) return { status: 409, reason: "in-stock", error: `Size ${size} is in stock. Add it to your bag.` };
  return null;
}

// Asks for an email when the size is back. Asking again for a size already emailed starts afresh.
export async function askForRestock(userId: Types.ObjectId, productId: string, size: string): Promise<RestockProblem | null> {
  await requireDatabase();
  const problem = await soldOutSize(productId, size);
  if (problem) return problem;
  const filter = { user: userId, product: productId, size };
  if (await RestockRequestModel.exists({ ...filter, notifiedAt: { $exists: false } })) return null;
  if ((await RestockRequestModel.countDocuments({ user: userId, notifiedAt: { $exists: false } })) >= MAX_WAITING) {
    return {
      status: 409,
      reason: "too-many",
      error: `You're waiting for ${MAX_WAITING} sizes already. Turn some off on their product pages to add more.`,
    };
  }
  try {
    await RestockRequestModel.updateOne(filter, { $set: { requestedAt: new Date() }, $unset: { notifiedAt: "", purgeAt: "" } }, { upsert: true });
  } catch (error) {
    // The same request at the same moment, such as a double click: that one made it
    if (!isDuplicateKeyError(error)) throw error;
  }
  return null;
}

// Calls off the email for this size, when there is one
export async function cancelRestock(userId: Types.ObjectId, productId: string, size: string) {
  if (!OBJECT_ID.test(productId)) return;
  await requireDatabase();
  await RestockRequestModel.deleteOne({ user: userId, product: productId, size, notifiedAt: { $exists: false } });
}

// The most emails one click sends; the button asks again until everyone waiting has been emailed
const EMAILS_AT_ONCE = 20;

const problem = (status: number, reason: string, error: string) => Response.json({ error, reason }, { status });

// Emails the customers waiting for a size that's back, when the shop sends them from the Insights
// page: up to EMAILS_AT_ONCE, oldest request first. Each request is claimed first, so two clicks at
// the same moment can't both email it, and freed again when its email can't be sent. Answers
// { sent, waiting }: how many went, and how many still wait.
export async function sendBackInStock(productId: unknown, size: unknown): Promise<Response> {
  if (typeof productId !== "string" || !OBJECT_ID.test(productId) || typeof size !== "string") {
    return problem(400, "invalid", "Choose a product and size.");
  }
  await requireDatabase();
  const product = await ProductModel.findById(productId, {
    name: 1,
    slug: 1,
    colour: 1,
    price: 1,
    images: 1,
    sizes: 1,
    trackStock: 1,
    stock: 1,
    visible: 1,
  }).lean();
  if (!product?.sizes.includes(size)) return problem(404, "not-found", "This product or size is gone.");
  if (!product.visible) return problem(409, "hidden", "Show this product in the shop first.");
  // Pieces left of the size: null when they aren't counted
  const left = readStock(product, product.sizes)?.[size] ?? null;
  if (left !== null && left <= 0) return problem(409, "sold-out", `Size ${size} is still sold out.`);

  const filter = { product: product._id, size, notifiedAt: { $exists: false } };
  const waiting = await RestockRequestModel.find(filter).sort({ requestedAt: 1 }).limit(EMAILS_AT_ONCE).lean();
  const customers = new Map(
    (await UserModel.find({ _id: { $in: waiting.map((request) => request.user) } }, { name: 1, email: 1 }).lean()).map((user) => [
      String(user._id),
      user,
    ]),
  );
  const origin = await siteOrigin();
  const from = senderAddress() ?? `Kritayum <${SUPPORT_EMAIL}>`;
  let sent = 0;
  let failed = false;
  for (const request of waiting) {
    const customer = customers.get(String(request.user));
    // An account deleted since has no one to write to
    if (!customer?.email) {
      await RestockRequestModel.deleteOne({ _id: request._id });
      continue;
    }
    const now = new Date();
    const claimed = await RestockRequestModel.updateOne(
      { _id: request._id, notifiedAt: { $exists: false } },
      { $set: { notifiedAt: now, purgeAt: new Date(now.getTime() + KEEP_NOTIFIED_DAYS * DAY_MS) } },
    );
    if (claimed.modifiedCount === 0) continue;
    const email = renderBackInStockEmail({
      product: { name: product.name, colour: product.colour ?? null, image: firstPhoto(product.images ?? []), price: product.price },
      size,
      left,
      name: customer.name ?? null,
      productUrl: origin ? `${origin}${productPath(product.slug)}` : null,
      supportEmail: SUPPORT_EMAIL,
    });
    try {
      await sendEmail(
        { from, to: customer.email, replyTo: SUPPORT_EMAIL, ...email },
        `back-in-stock-${String(request._id)}-${request.requestedAt.getTime()}`,
      );
      sent += 1;
    } catch (error) {
      await RestockRequestModel.updateOne({ _id: request._id }, { $unset: { notifiedAt: "", purgeAt: "" } });
      console.error(`Couldn't email ${customer.email} that ${product.name} is back in size ${size}:`, error);
      // The rest would most likely fail the same way, like when the day's sending limit is used up
      failed = true;
      break;
    }
  }
  const still = await RestockRequestModel.countDocuments(filter);
  if (failed) {
    return Response.json(
      { error: "The email service couldn't send them all. Try again later.", reason: "email-failed", sent, waiting: still },
      { status: 502 },
    );
  }
  return Response.json({ sent, waiting: still });
}

// Called when an account is deleted
export async function deleteAccountRestocks(userId: Types.ObjectId) {
  await RestockRequestModel.deleteMany({ user: userId });
}

// Called when a product is deleted
export async function deleteProductRestocks(productId: string) {
  await RestockRequestModel.deleteMany({ product: productId });
}
