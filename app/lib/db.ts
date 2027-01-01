import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import mongoose from "mongoose";
import { io } from "next/cache";

// The longest the first connection may take to find the database, and the longest a query
// sent just as the connection drops waits for it to come back
const DATABASE_TIMEOUT_MS = 5_000;
// The driver checks the database every second. Mongoose treats it as down after two missed
// checks, and the driver cuts off queries still waiting once a check gets no answer within
// 3 seconds. So a database that stops answering costs a customer at most about 4 seconds, once.
const CHECK_EVERY_MS = 1_000;
const CHECK_TIMEOUT_MS = 3_000;
// While the database can't be reached at all, the server tries to connect again this often
const RETRY_EVERY_MS = 10_000;
// A connection left unused this long is closed. On Vercel, attachDatabasePool keeps the function
// awake that long after a request, so sleeping copies of the site don't hold Atlas connections
// open (the free cluster allows 500 at once).
const IDLE_CONNECTION_MS = 5_000;

// The database the site's data is in: the live shop's, "kritayum", unless MONGO_DB_NAME names
// another, like a separate one for development
const LIVE_DATABASE = "kritayum";
export const DATABASE_NAME = process.env.MONGO_DB_NAME?.trim() || LIVE_DATABASE;
// Whether this is the live shop's database. Off it, files in R2 are never deleted (see r2.ts).
export const onLiveDatabase = DATABASE_NAME === LIVE_DATABASE;

type DatabaseState = {
  // The first connection attempt of this server. Only requests that arrive before it ends wait for it.
  firstAttempt?: Promise<void>;
  // Whether the log already says the database is down, so an outage is logged once, not per request
  isDown: boolean;
};

// Kept on globalThis so dev hot reloads reuse one connection instead of opening a new one each time
const globalForDatabase = globalThis as typeof globalThis & {
  kritayumDatabase?: DatabaseState;
};
const state = (globalForDatabase.kritayumDatabase ??= { isDown: false });

class DatabaseUnavailableError extends Error {
  name = "DatabaseUnavailableError";
  constructor() {
    super("The database isn't connected");
  }
}

// True when a request failed because the database is down or stopped answering
export function isDatabaseUnavailable(error: unknown) {
  return (
    (error instanceof Error && error.name === "DatabaseUnavailableError") ||
    // Covers a query cut off because the connection broke, and one that got no answer in time
    error instanceof mongoose.mongo.MongoNetworkError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    error instanceof mongoose.mongo.MongoNotConnectedError ||
    error instanceof mongoose.mongo.MongoTopologyClosedError ||
    error instanceof mongoose.mongo.MongoOperationTimeoutError ||
    error instanceof mongoose.Error.MongooseServerSelectionError ||
    // The connection dropped after requireDatabase() checked it, so Mongoose held the query for
    // bufferTimeoutMS and gave up. Mongoose marks this only in the message.
    (error instanceof mongoose.Error && /buffering timed out/.test(error.message))
  );
}

function markDown(details: unknown) {
  if (state.isDown) return;
  state.isDown = true;
  console.error(
    "MongoDB can't be reached. Requests that need it get an error at once until it's back.",
    details,
  );
}

function markUp() {
  if (!state.isDown) return;
  state.isDown = false;
  console.info("Connected to MongoDB again");
}

async function attemptConnection(): Promise<void> {
  const uri = process.env.MONGO;
  if (!uri) {
    markDown(
      "MONGO is not set. Add the MongoDB connection string to .env.local",
    );
    return;
  }

  mongoose.set("bufferTimeoutMS", DATABASE_TIMEOUT_MS);
  try {
    await mongoose.connect(uri, {
      // The connection string doesn't name a database
      dbName: DATABASE_NAME,
      serverSelectionTimeoutMS: DATABASE_TIMEOUT_MS,
      heartbeatFrequencyMS: CHECK_EVERY_MS,
      connectTimeoutMS: CHECK_TIMEOUT_MS,
      // The driver opens 2 connections at a time by default. When the database stops answering, a
      // request queued behind 2 hanging attempts would wait for one to time out before its own did.
      maxConnecting: 10,
      // A retry would wait up to DATABASE_TIMEOUT_MS more for a database that just went away.
      // Without it the customer gets an answer at once and can try again.
      retryReads: false,
      retryWrites: false,
      maxIdleTimeMS: IDLE_CONNECTION_MS,
    });
    // Does nothing outside Vercel
    attachDatabasePool(mongoose.connection.getClient());
    // From here on the MongoDB driver reconnects by itself whenever the database comes back
    if (state.isDown) markUp();
    else console.info("Connected to MongoDB");
  } catch (error) {
    markDown(error);
    // unref() lets the server shut down without waiting for the next attempt
    setTimeout(() => void attemptConnection(), RETRY_EVERY_MS).unref();
  }
}

// instrumentation.ts calls this when the server starts, so the database's state is known before the first request
export function startDatabaseConnection(): Promise<void> {
  state.firstAttempt ??= attemptConnection();
  return state.firstAttempt;
}

// Returns the connected database, or throws at once when it's down, so customers get an answer
// straight away instead of waiting for a connection that won't come
export async function requireDatabase(): Promise<typeof mongoose> {
  // Tells Next.js a database read follows, so it happens per request and never in a prerendered
  // page. (Mongoose's connection check reads the clock, which Next.js would flag otherwise.)
  await io();
  await startDatabaseConnection();
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    markDown("The connection to the database is down.");
    throw new DatabaseUnavailableError();
  }
  markUp();
  return mongoose;
}

// True when a write broke a unique index, e.g. a second account with the same email
export function isDuplicateKeyError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}
