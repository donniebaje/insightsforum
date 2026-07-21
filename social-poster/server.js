require("dotenv").config();
const path = require("path");
const fs = require("fs");
const express = require("express");
const multer = require("multer");

const store = require("./lib/store");
const facebook = require("./lib/facebook");
const linkedin = require("./lib/linkedin");
const google = require("./lib/google");

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

const uploadDir = path.join(__dirname, "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname) || "";
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
});

app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadDir));
app.use(express.json());

function requireEnv(res, keys) {
  const missing = keys.filter((k) => !process.env[k]);
  if (missing.length) {
    res.status(500).send(
      `Missing configuration: ${missing.join(", ")}. Add them to your .env file (see README.md) and restart the server.`
    );
    return false;
  }
  return true;
}

// ---------- Facebook OAuth ----------

app.get("/auth/facebook", (req, res) => {
  if (!requireEnv(res, ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"])) return;
  res.redirect(facebook.getAuthUrl(BASE_URL));
});

app.get("/auth/facebook/callback", async (req, res) => {
  try {
    const { code, error_description } = req.query;
    if (error_description) throw new Error(error_description);
    const accessToken = await facebook.exchangeCodeForToken(code, BASE_URL);
    const [userName, pages] = await Promise.all([
      facebook.getUserName(accessToken),
      facebook.getPages(accessToken),
    ]);
    store.updateStore({ facebook: { userAccessToken: accessToken, userName, pages } });
    res.redirect("/?connected=facebook");
  } catch (err) {
    res.status(500).send(`Facebook connection failed: ${err.message}`);
  }
});

// ---------- LinkedIn OAuth ----------

app.get("/auth/linkedin", (req, res) => {
  if (!requireEnv(res, ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"])) return;
  res.redirect(linkedin.getAuthUrl(BASE_URL));
});

app.get("/auth/linkedin/callback", async (req, res) => {
  try {
    const { code, error_description } = req.query;
    if (error_description) throw new Error(error_description);
    const { accessToken, expiresIn } = await linkedin.exchangeCodeForToken(code, BASE_URL);
    const [profile, organizations] = await Promise.all([
      linkedin.getProfile(accessToken),
      linkedin.getOrganizations(accessToken).catch(() => []),
    ]);
    store.updateStore({
      linkedin: {
        accessToken,
        expiresAt: Date.now() + expiresIn * 1000,
        personUrn: profile.urn,
        name: profile.name,
        organizations,
      },
    });
    res.redirect("/?connected=linkedin");
  } catch (err) {
    res.status(500).send(`LinkedIn connection failed: ${err.message}`);
  }
});

// ---------- Google Business Profile OAuth ----------

app.get("/auth/google", (req, res) => {
  if (!requireEnv(res, ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"])) return;
  res.redirect(google.getAuthUrl(BASE_URL));
});

app.get("/auth/google/callback", async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error) throw new Error(error);
    const { accessToken, refreshToken, expiresAt } = await google.exchangeCodeForToken(code, BASE_URL);
    const accounts = await google.getAccounts(accessToken);
    const locations = [];
    for (const account of accounts) {
      const accountLocations = await google.getLocations(accessToken, account.name);
      for (const loc of accountLocations) {
        locations.push({
          accountName: account.name,
          accountTitle: account.accountName,
          locationName: loc.name,
          title: loc.title,
        });
      }
    }
    store.updateStore({ google: { accessToken, refreshToken, expiresAt, accounts, locations } });
    res.redirect("/?connected=google");
  } catch (err) {
    res.status(500).send(
      `Google connection failed: ${err.message}. Note: Google Business Profile API access must be requested and approved separately - see README.md.`
    );
  }
});

// ---------- Destinations + posting ----------

app.get("/api/destinations", (req, res) => {
  const data = store.readStore();
  res.json({
    facebook: data.facebook
      ? { connected: true, userName: data.facebook.userName, pages: data.facebook.pages }
      : { connected: false },
    linkedin: data.linkedin
      ? {
          connected: true,
          name: data.linkedin.name,
          personUrn: data.linkedin.personUrn,
          organizations: data.linkedin.organizations || [],
        }
      : { connected: false },
    google: data.google
      ? { connected: true, locations: data.google.locations || [] }
      : { connected: false },
  });
});

async function ensureGoogleToken(googleData) {
  if (Date.now() < googleData.expiresAt - 60000) return googleData.accessToken;
  const refreshed = await google.refreshAccessToken(googleData.refreshToken);
  const updated = { ...googleData, accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt };
  store.updateStore({ google: updated });
  return updated.accessToken;
}

app.post("/api/post", upload.single("photo"), async (req, res) => {
  const file = req.file;
  const caption = (req.body.caption || "").trim();
  let destinations = [];
  try {
    destinations = JSON.parse(req.body.destinations || "[]");
  } catch {
    return res.status(400).json({ error: "Invalid destinations" });
  }

  if (!file) return res.status(400).json({ error: "A photo is required" });
  if (!destinations.length) return res.status(400).json({ error: "Select at least one destination" });

  const data = store.readStore();
  const fileBuffer = fs.readFileSync(file.path);
  const publicImageUrl = `${BASE_URL}/uploads/${path.basename(file.path)}`;

  const results = [];

  for (const dest of destinations) {
    const colonIndex = dest.indexOf(":");
    const platform = dest.slice(0, colonIndex);
    const id = dest.slice(colonIndex + 1);

    try {
      if (platform === "facebook") {
        const page = data.facebook?.pages.find((p) => p.id === id);
        if (!page) throw new Error("Page not found - reconnect Facebook");
        await facebook.postPhoto(page.id, page.accessToken, fileBuffer, file.originalname, file.mimetype, caption);
        results.push({ platform, name: page.name, success: true });
      } else if (platform === "linkedin") {
        if (!data.linkedin) throw new Error("LinkedIn not connected");
        const authorUrn = id === "profile" ? data.linkedin.personUrn : id;
        const name =
          id === "profile"
            ? data.linkedin.name
            : data.linkedin.organizations.find((o) => o.urn === id)?.name || id;
        await linkedin.postImage(data.linkedin.accessToken, authorUrn, fileBuffer, file.mimetype, caption);
        results.push({ platform, name, success: true });
      } else if (platform === "google") {
        if (!data.google) throw new Error("Google Business Profile not connected");
        const [accountName, locationName] = id.split("::");
        const loc = data.google.locations.find(
          (l) => l.accountName === accountName && l.locationName === locationName
        );
        if (!loc) throw new Error("Location not found - reconnect Google");
        const accessToken = await ensureGoogleToken(data.google);
        await google.createLocalPost(accessToken, accountName, locationName, caption, publicImageUrl);
        results.push({ platform, name: loc.title, success: true });
      } else {
        results.push({ platform, name: id, success: false, error: "Unknown platform" });
      }
    } catch (err) {
      results.push({ platform, name: id, success: false, error: err.message });
    }
  }

  res.json({ results });
});

app.listen(PORT, () => {
  console.log(`Social poster running at ${BASE_URL}`);
});
