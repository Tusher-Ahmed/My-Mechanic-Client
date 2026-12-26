import mongoose from "mongoose";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { runReminders } from "./services/subscriptions.js";

try {
  await connectDB(env.mongoUrl);
} catch (err) {
  console.error("Could not connect to MongoDB:", err.message);
  process.exit(1);
}

createApp().listen(env.port, () => {
  console.log(`API listening on http://localhost:${env.port}`);
});

// subscription expiry reminders – on start and then every hour
const reminders = () => runReminders().catch((err) => console.error("Reminder job failed:", err.message));
reminders();
setInterval(reminders, 60 * 60 * 1000).unref();

// keep-alive – every 5 minutes the API calls its own public /api/health URL.
// Render's free plan sleeps after 15 minutes without *incoming* HTTP traffic, and a request to the
// public URL goes through Render's proxy, so it counts as traffic. /api/health also runs a database
// ping (the "SELECT 1" of MongoDB), which keeps Atlas active too.
// Render sets RENDER_EXTERNAL_URL automatically; SELF_PING_URL can override it elsewhere.
const selfUrl = (process.env.SELF_PING_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
const keepAlive = async () => {
  if (selfUrl) {
    try {
      const res = await fetch(`${selfUrl}/api/health`, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) console.error(`Keep-alive ping returned ${res.status}`);
    } catch (err) {
      console.error("Keep-alive ping failed:", err.message);
    }
  } else {
    // no public URL (local development) – just keep the database connection active
    await mongoose.connection.db
      .admin()
      .ping()
      .catch((err) => console.error("DB keep-alive ping failed:", err.message));
  }
};
setInterval(keepAlive, 5 * 60 * 1000).unref();
