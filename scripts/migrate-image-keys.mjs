// Saves product photos as their keys in the R2 bucket ("products/<id>.png") instead of full
// addresses, so every environment shows them from its own bucket address (NEXT_PUBLIC_R2_PUBLIC_URL).
// The site already reads full addresses as keys; this tidies what's saved.
//
//   npm run images:keys                  Lists what would change. Nothing is saved.
//   npm run images:keys -- --write       Saves the changes.
//   add --orders                         Also the photos copied onto orders (the item's main photo).
//
// Only addresses that stand for a key in the bucket change; anything else is listed and left alone.
import mongoose from "mongoose";
import { imageKey } from "../app/lib/product-view.ts";

const write = process.argv.includes("--write");
const withOrders = process.argv.includes("--orders");
const uri = process.env.MONGO;
if (!uri) {
  console.error("MONGO isn't set. Add the MongoDB connection string to .env.local.");
  process.exit(1);
}

await mongoose.connect(uri, { dbName: "kritayum", serverSelectionTimeoutMS: 10_000 });
const db = mongoose.connection.db;
const isAddress = (saved) => typeof saved === "string" && /^https?:\/\//i.test(saved);
let changes = 0;
let skipped = 0;

try {
  for (const product of await db.collection("products").find({ images: { $regex: /^https?:\/\//i } }, { projection: { slug: 1, images: 1 } }).toArray()) {
    const images = product.images.map((saved) => (isAddress(saved) ? (imageKey(saved) ?? saved) : saved));
    const left = images.filter(isAddress);
    skipped += left.length;
    if (left.length) console.log(`product ${product.slug}: ${left.length} address(es) that aren't in the bucket, left as they are`);
    const changed = images.filter((key, index) => key !== product.images[index]).length;
    if (!changed) continue;
    changes += changed;
    console.log(`product ${product.slug}: ${changed} photo(s) to keys`);
    // Only if nobody changed the photos since they were read
    if (write) await db.collection("products").updateOne({ _id: product._id, images: product.images }, { $set: { images: [...new Set(images)] } });
  }

  if (withOrders) {
    for (const order of await db.collection("orders").find({ "items.image": { $regex: /^https?:\/\//i } }, { projection: { number: 1, items: 1 } }).toArray()) {
      const set = {};
      const filter = { _id: order._id };
      order.items.forEach((item, index) => {
        if (!isAddress(item.image)) return;
        const key = imageKey(item.image);
        if (!key) return void skipped++;
        set[`items.${index}.image`] = key;
        filter[`items.${index}.image`] = item.image;
      });
      const changed = Object.keys(set).length;
      if (!changed) continue;
      changes += changed;
      console.log(`order ${order.number}: ${changed} item photo(s) to keys`);
      if (write) await db.collection("orders").updateOne(filter, { $set: set });
    }
  }

  console.log(
    `${changes} photo(s) ${write ? "saved as keys" : "would be saved as keys (dry run: add --write to save)"}` +
      (skipped ? `; ${skipped} left alone` : "") +
      (withOrders ? "" : ". Orders weren't looked at (add --orders)."),
  );
} finally {
  await mongoose.disconnect();
}
