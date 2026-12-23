// Copies the built-in menu (app/lib/default-categories.ts) into MongoDB's categories collection,
// so the menu can be changed there from then on.
//
//   npm run categories:seed          Only fills an empty collection; nothing saved is changed.
//   npm run categories:seed -- --replace Deletes the saved categories first, then copies the built-in menu.
//
// The site shows the saved categories within 5 minutes.
import mongoose from "mongoose";
import { DEFAULT_CATEGORIES } from "../app/lib/default-categories.ts";

const replace = process.argv.includes("--replace");
const uri = process.env.MONGO;
if (!uri) {
  console.error("MONGO isn't set. Add the MongoDB connection string to .env.local.");
  process.exit(1);
}
// Which database server this writes to, without the user name or password
const host = (() => {
  try {
    return new URL(uri).host;
  } catch {
    return "the database in MONGO";
  }
})();

await mongoose.connect(uri, { dbName: "kritayum", serverSelectionTimeoutMS: 10_000 });
try {
  const categories = mongoose.connection.collection("categories");
  const saved = await categories.countDocuments();
  if (saved > 0 && !replace) {
    console.log(
      `${host} already has ${saved} categories, so nothing was changed.\n` +
        "To delete them and start again from the built-in menu, run: npm run categories:seed -- --replace",
    );
    process.exitCode = 0;
  } else {
    if (saved > 0) {
      await categories.deleteMany({});
      console.log(`Deleted the ${saved} saved categories.`);
    }
    // Two categories under one parent can't share a slug (the app's model sets this up too)
    await categories.createIndex({ parent: 1, slug: 1 }, { unique: true });

    let count = 0;
    const insert = async (seeds, parent) => {
      for (const [order, seed] of seeds.entries()) {
        const now = new Date();
        const { insertedId } = await categories.insertOne({
          name: seed.name,
          slug: seed.slug,
          parent,
          order,
          visible: true,
          ...(seed.description ? { description: seed.description } : {}),
          createdAt: now,
          updatedAt: now,
        });
        count++;
        if (seed.children) await insert(seed.children, insertedId);
      }
    };
    await insert(DEFAULT_CATEGORIES, null);
    console.log(`Saved ${count} categories to ${host}. The site shows them within 5 minutes.`);
  }
} finally {
  await mongoose.disconnect();
}
