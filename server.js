// server.js — your web server (stage 3: accounts, login, and each player's own games)
// Run it with:  npm start

// Load secret settings (DATABASE_URL, SESSION_SECRET) from the .env file
require("dotenv").config({ quiet: true });

const express = require("express");
const { Pool } = require("pg");                    // talks to PostgreSQL
const bcrypt = require("bcryptjs");                // hashes passwords
const session = require("express-session");        // remembers who is logged in
const PgSession = require("connect-pg-simple")(session); // stores sessions in Postgres
const { rateLimit } = require("express-rate-limit");    // slows down password guessing

const app = express();
const PORT = process.env.PORT || 3000;

// ---------- Check the secrets are there ----------
for (const name of ["DATABASE_URL", "SESSION_SECRET"]) {
  if (!process.env[name]) {
    console.error(`❌ ${name} is missing. Add it to your .env file.`);
    process.exit(1);
  }
}

// ---------- Database ----------
const db = new Pool({ connectionString: process.env.DATABASE_URL });

async function setupDatabase() {
  // Users: the password is NEVER stored — only a one-way hash of it
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id            SERIAL PRIMARY KEY,
      username      TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Games (from stage 2)
  await db.query(`
    CREATE TABLE IF NOT EXISTS games (
      id        SERIAL PRIMARY KEY,
      result    TEXT NOT NULL CHECK (result IN ('gray', 'red', 'tie')),
      played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // NEW: link each game to the user who played it (a foreign key)
  await db.query(`
    ALTER TABLE games
    ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS games_user_id_idx ON games (user_id)`);
}

// ---------- Middleware (runs on every request) ----------
app.set("trust proxy", 1);           // Codespaces and Render sit behind one proxy
app.use(express.json());
app.use(express.static("public"));

// Sessions: after login, the browser gets a cookie holding a random session ID.
// The server looks that ID up (in the "session" table) to know who you are.
app.use(session({
  store: new PgSession({ pool: db, createTableIfMissing: true }),
  name: "husky.sid",
  secret: process.env.SESSION_SECRET,   // signs the cookie so it can't be forged
  resave: false,
  saveUninitialized: false,             // no cookie until someone logs in
  cookie: {
    httpOnly: true,                     // page JavaScript can't read the cookie
    sameSite: "lax",                    // other websites can't send it in their forms
    secure: process.env.NODE_ENV === "production", // HTTPS-only once live
    maxAge: 7 * 24 * 60 * 60 * 1000     // stay logged in for 7 days
  }
}));

// Only 10 login/sign-up attempts per 15 minutes from the same address
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again in 15 minutes." }
});

// Use this on any route that needs a logged-in user
function requireLogin(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Please log in." });
  }
  next();
}

// ---------- Input rules ----------
const USERNAME_RULE = /^[a-z0-9_]{3,20}$/;   // 3–20 letters, numbers or _
const VALID_RESULTS = ["gray", "red", "tie"];

function cleanUsername(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function checkPassword(value) {
  if (typeof value !== "string" || value.length < 8) return "Password must be at least 8 characters.";
  if (value.length > 72) return "Password must be 72 characters or fewer.";
  return null;
}

// Log someone in: make a fresh session (blocks "session fixation" attacks)
function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) return reject(err);
      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.save(err2 => (err2 ? reject(err2) : resolve()));
    });
  });
}

// ---------- Account routes ----------

// Create an account.  Browser sends: { "username": "rayan", "password": "..." }
app.post("/api/signup", authLimiter, async (req, res) => {
  const username = cleanUsername(req.body && req.body.username);
  const password = req.body && req.body.password;

  if (!USERNAME_RULE.test(username)) {
    return res.status(400).json({ error: "Username must be 3–20 letters, numbers or _." });
  }
  const passwordProblem = checkPassword(password);
  if (passwordProblem) return res.status(400).json({ error: passwordProblem });

  try {
    const passwordHash = await bcrypt.hash(password, 12);   // one-way scramble, slow on purpose
    const { rows } = await db.query(
      "INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username",
      [username, passwordHash]
    );
    await startSession(req, rows[0]);
    console.log(`New account: ${username}`);
    res.status(201).json({ username: rows[0].username });
  } catch (err) {
    if (err.code === "23505") {   // Postgres code for "UNIQUE rule broken"
      return res.status(409).json({ error: "That username is taken." });
    }
    console.error(err);
    res.status(500).json({ error: "Couldn't create the account." });
  }
});

// A hash of a random password, used so wrong usernames take as long as wrong passwords
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);

// Log in.  Browser sends: { "username": "rayan", "password": "..." }
app.post("/api/login", authLimiter, async (req, res) => {
  const username = cleanUsername(req.body && req.body.username);
  const password = req.body && req.body.password;

  if (!username || typeof password !== "string") {
    return res.status(400).json({ error: "Enter a username and password." });
  }

  try {
    const { rows } = await db.query(
      "SELECT id, username, password_hash FROM users WHERE username = $1",
      [username]
    );
    const user = rows[0];

    // Compare the typed password with the stored hash
    const matches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

    if (!user || !matches) {
      // Same message either way, so nobody can tell which usernames exist
      return res.status(401).json({ error: "Wrong username or password." });
    }

    await startSession(req, user);
    console.log(`Logged in: ${user.username}`);
    res.json({ username: user.username });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Couldn't log in." });
  }
});

// Log out: delete the session on the server and clear the cookie
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("husky.sid");
    res.json({ ok: true });
  });
});

// Who am I?  The page asks this when it first opens.
app.get("/api/me", (req, res) => {
  if (!req.session.userId) return res.json({ user: null });
  res.json({ user: { username: req.session.username } });
});

// ---------- Game routes (now login-only, and per user) ----------

// Save one finished game for the logged-in user
app.post("/api/games", requireLogin, async (req, res) => {
  const result = req.body && req.body.result;
  if (!VALID_RESULTS.includes(result)) {
    return res.status(400).json({ error: "Result must be gray, red or tie." });
  }

  try {
    // The user ID comes from the SESSION, never from what the browser sends
    const { rows } = await db.query(
      "INSERT INTO games (result, user_id) VALUES ($1, $2) RETURNING id, result, played_at",
      [result, req.session.userId]
    );
    console.log(`Saved game #${rows[0].id} for ${req.session.username}: ${result}`);
    res.status(201).json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Couldn't save the game." });
  }
});

// Send back ONLY this user's totals and 10 most recent games
app.get("/api/games", requireLogin, async (req, res) => {
  try {
    const totals = await db.query(
      "SELECT result, COUNT(*)::int AS count FROM games WHERE user_id = $1 GROUP BY result",
      [req.session.userId]
    );
    const recent = await db.query(
      "SELECT id, result, played_at FROM games WHERE user_id = $1 ORDER BY played_at DESC LIMIT 10",
      [req.session.userId]
    );

    const counts = { gray: 0, red: 0, tie: 0 };
    for (const row of totals.rows) counts[row.result] = row.count;

    res.json({ totals: counts, recent: recent.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Couldn't load games." });
  }
});

// ---------- Start ----------
setupDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log("✅ Connected to the database");
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch(err => {
    console.error("❌ Couldn't connect to the database:", err.message);
    process.exit(1);
  });
