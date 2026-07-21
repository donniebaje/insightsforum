const fs = require("fs");
const path = require("path");

const STORE_PATH = path.join(__dirname, "..", "data", "store.json");

const DEFAULTS = {
  facebook: null, // { userAccessToken, userName, pages: [{ id, name, accessToken }] }
  linkedin: null, // { accessToken, expiresAt, personUrn, name, organizations: [{ id, urn, name }] }
  google: null, // { accessToken, refreshToken, expiresAt, accounts: [...], locations: [{ name, locationId, title, accountName }] }
};

function readStore() {
  if (!fs.existsSync(STORE_PATH)) return { ...DEFAULTS };
  try {
    const raw = fs.readFileSync(STORE_PATH, "utf8");
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2));
}

function updateStore(patch) {
  const current = readStore();
  const next = { ...current, ...patch };
  writeStore(next);
  return next;
}

module.exports = { readStore, writeStore, updateStore };
