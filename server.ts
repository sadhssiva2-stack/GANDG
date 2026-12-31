import express, { NextFunction, Request, Response } from "express";
import crypto from "crypto";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "10mb" }));

// Strict CORS allowlist for GitHub Pages / configured frontend origins (never wildcard '*')
const ALLOWED_CORS_ORIGINS = new Set<string>([
  "https://sadhssiva2-stack.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);
if (process.env.APP_URL) {
  try {
    ALLOWED_CORS_ORIGINS.add(new URL(process.env.APP_URL).origin);
  } catch {
    // Ignore invalid APP_URL
  }
}
if (process.env.ALLOWED_ORIGINS) {
  for (const entry of process.env.ALLOWED_ORIGINS.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      ALLOWED_CORS_ORIGINS.add(new URL(trimmed).origin);
    } catch {
      // Ignore invalid origin entry
    }
  }
}

app.use("/api", (req: Request, res: Response, next: NextFunction) => {
  const origin = String(req.headers.origin || "").trim();
  if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  return next();
});

// ==================== AUTHENTICATION & CATEGORY RBAC ====================
interface StoredUserRecord {
  id: string;
  username: string;
  fullName: string;
  category: string;
  passwordHash: string;
  allowedTabs: string[];
  active: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

const USERS_DATA_DIR = path.join(process.cwd(), ".data");
const USERS_FILE = path.join(USERS_DATA_DIR, "users.json");
const AUTH_TOKEN_SECRET = process.env.AUTH_TOKEN_SECRET
  ? Buffer.from(process.env.AUTH_TOKEN_SECRET, "utf-8")
  : crypto.randomBytes(32);
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const revokedTokenSids = new Set<string>();

const BUILT_IN_USER_CATEGORIES = [
  "Super Admin",
  "Admin",
  "Manager",
  "Supervisor",
  "Accounts",
  "Operations",
  "Data Entry"
];

const ALL_NON_ADMIN_TABS = [
  "overview",
  "attendance",
  "data_entry",
  "daily_tapping_entry",
  "tapping_planner",
  "latex_purchase",
  "tapping_report",
  "reports",
  "task_management",
  "purchase_analysis",
  "site_wise_works",
  "sheet2",
  "site_block",
  "report",
  "tapper",
  "date",
  "ledger"
];

function getDefaultTabsForUserCategory(category: string): string[] {
  const norm = String(category || "").trim().toLowerCase();
  if (norm === "super admin" || norm === "admin") {
    return [...ALL_NON_ADMIN_TABS, "user_management"];
  }
  if (norm === "manager") {
    return [
      "overview",
      "attendance",
      "reports",
      "site_wise_works",
      "purchase_analysis",
      "task_management",
      "tapping_report",
      "site_block",
      "report",
      "tapper",
      "date",
      "ledger",
      "sheet2"
    ];
  }
  if (norm === "supervisor") {
    return [
      "overview",
      "attendance",
      "daily_tapping_entry",
      "tapping_planner",
      "tapping_report",
      "task_management",
      "site_block",
      "tapper",
      "date",
      "site_wise_works"
    ];
  }
  if (norm === "accounts") {
    return [
      "overview",
      "attendance",
      "latex_purchase",
      "purchase_analysis",
      "reports",
      "tapping_report",
      "task_management",
      "site_wise_works",
      "ledger",
      "report",
      "tapper",
      "date"
    ];
  }
  if (norm === "operations") {
    return [
      "overview",
      "attendance",
      "daily_tapping_entry",
      "tapping_planner",
      "latex_purchase",
      "tapping_report",
      "task_management",
      "site_wise_works",
      "site_block",
      "tapper",
      "date"
    ];
  }
  if (norm === "data entry") {
    return [
      "attendance",
      "data_entry",
      "daily_tapping_entry",
      "tapping_planner",
      "latex_purchase",
      "task_management",
      "ledger"
    ];
  }
  return ["overview", "attendance", "task_management", "reports"];
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const da = crypto.createHash("sha256").update(a).digest();
  const db = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

function normalizeCategoryLabel(raw: string): string {
  const clean = String(raw || "").trim().replace(/\s+/g, " ");
  const matched = BUILT_IN_USER_CATEGORIES.find(c => c.toLowerCase() === clean.toLowerCase());
  return matched || clean;
}

function sanitizeAllowedTabs(category: string, rawTabs: unknown): string[] {
  const normCat = normalizeCategoryLabel(category).toLowerCase();
  if (normCat === "super admin") {
    return [...ALL_NON_ADMIN_TABS, "user_management"];
  }
  const allowedSet = new Set([...ALL_NON_ADMIN_TABS, ...(normCat === "admin" ? ["user_management"] : [])]);
  if (!Array.isArray(rawTabs) || rawTabs.length === 0) {
    return getDefaultTabsForUserCategory(category);
  }
  const filtered = Array.from(
    new Set(
      rawTabs
        .map(t => String(t || "").trim())
        .filter(t => allowedSet.has(t))
    )
  );
  if (normCat === "admin") {
    if (!filtered.includes("user_management")) filtered.push("user_management");
  }
  return filtered.length > 0 ? filtered : getDefaultTabsForUserCategory(category);
}

function loadUsersStore(): StoredUserRecord[] {
  let users: StoredUserRecord[] = [];
  try {
    if (fs.existsSync(USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, "utf-8"));
      if (Array.isArray(parsed?.users)) {
        users = parsed.users;
      }
    }
  } catch (err) {
    console.warn("Failed to read users store:", err);
  }

  // If SUPER_ADMIN_PASSWORD env secret is explicitly set, ensure Super Admin record exists
  const envUser = (process.env.SUPER_ADMIN_USERNAME || "sadh").trim();
  const envPass = process.env.SUPER_ADMIN_PASSWORD || "";
  if (envUser && envPass) {
    const existingSuper = users.find(u => u.category.toLowerCase() === "super admin");
    if (!existingSuper) {
      const seeded: StoredUserRecord = {
        id: "usr-super-admin-env",
        username: envUser,
        fullName: `${envUser} (Super Admin)`,
        category: "Super Admin",
        passwordHash: hashPassword(envPass),
        allowedTabs: getDefaultTabsForUserCategory("Super Admin"),
        active: true,
        createdBy: "env",
        createdAt: new Date().toISOString()
      };
      users = [seeded, ...users];
      saveUsersStore(users);
    }
  }

  return users;
}

function saveUsersStore(users: StoredUserRecord[]): void {
  if (!fs.existsSync(USERS_DATA_DIR)) {
    fs.mkdirSync(USERS_DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(USERS_FILE, JSON.stringify({ users }, null, 2), "utf-8");
}

function toPublicUser(user: StoredUserRecord) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    category: user.category,
    allowedTabs: sanitizeAllowedTabs(user.category, user.allowedTabs),
    active: user.active !== false,
    createdBy: user.createdBy,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

function toUserRegiSheetPayload(user: StoredUserRecord) {
  const pub = toPublicUser(user);
  return {
    id: pub.id,
    username: pub.username,
    fullName: pub.fullName || pub.username,
    category: pub.category,
    status: pub.active ? "Active" : "Disabled",
    allowedTabs: pub.allowedTabs,
    allowedTabsText: pub.allowedTabs.join(", "),
    modulesCount: pub.allowedTabs.length,
    createdBy: pub.createdBy || "",
    createdAt: pub.createdAt || new Date().toISOString(),
    updatedAt: pub.updatedAt || ""
  };
}

function scheduleUserRegiAppsScriptSync(
  action: "append" | "update" | "delete",
  target: StoredUserRecord | string
) {
  const cfgCheck = loadAppsScriptConfig();
  if (!cfgCheck.autoSync || !cfgCheck.url) return;

  setTimeout(() => {
    void enqueueAppsScriptSync(async () => {
      const cfg = loadAppsScriptConfig();
      if (!cfg.url) return;
      const bodyPayload =
        action === "delete"
          ? { action: "delete", sheet: "userRegi", id: String(target) }
          : { action, sheet: "userRegi", record: toUserRegiSheetPayload(target as StoredUserRecord) };
      const res = await callAppsScriptEndpoint(cfg.url, "POST", bodyPayload, 20000);
      if (res.ok) {
        const nowIso = new Date().toISOString();
        if (action === "delete") {
          delete cfg.syncedRecordIds[`userRegi:${String(target)}`];
        } else {
          const rec = target as StoredUserRecord;
          cfg.syncedRecordIds[`userRegi:${rec.id}`] = nowIso;
        }
        cfg.lastSyncedAt = nowIso;
        cfg.lastSyncStatus = "connected";
        cfg.lastSyncMessage = `Synced user regi (${action}) to Google Sheets via Apps Script.`;
        saveAppsScriptConfig(cfg);
      }
    }).catch(err => {
      console.warn("Background user regi Apps Script sync notice:", err);
    });
  }, 50);
}

function signSessionToken(user: StoredUserRecord): string {
  const now = Date.now();
  const payload = {
    sid: crypto.randomBytes(16).toString("hex"),
    uid: user.id,
    cat: user.category,
    iat: now,
    exp: now + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", AUTH_TOKEN_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): { sid: string; uid: string; exp: number } | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  try {
    const expectedSig = crypto.createHmac("sha256", AUTH_TOKEN_SECRET).update(encoded).digest();
    const actualSig = Buffer.from(sig, "base64url");
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8"));
    if (!payload?.uid || !payload?.sid || typeof payload?.exp !== "number") return null;
    if (Date.now() > payload.exp) return null;
    if (revokedTokenSids.has(payload.sid)) return null;
    return { sid: payload.sid, uid: payload.uid, exp: payload.exp };
  } catch {
    return null;
  }
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUserRecord;
  authSid?: string;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = String(req.headers.authorization || "");
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim() || "";
  const verified = verifySessionToken(token);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required. Please sign in." });
  }
  const users = loadUsersStore();
  const user = users.find(u => u.id === verified.uid);
  if (!user || user.active === false) {
    return res.status(401).json({ success: false, error: "Session is invalid or account is disabled." });
  }
  req.authUser = user;
  req.authSid = verified.sid;
  return next();
}

function requireAdminOrSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const cat = String(req.authUser?.category || "").toLowerCase();
  if (cat !== "super admin" && cat !== "admin") {
    return res.status(403).json({ success: false, error: "Only Super Admin or Admin can manage user accounts." });
  }
  return next();
}

// Public Auth Endpoints
app.get("/api/auth/status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const users = loadUsersStore();
  const hasSuperAdmin = users.some(u => u.category.toLowerCase() === "super admin");
  return res.json({ success: true, initialized: hasSuperAdmin });
});

app.post("/api/auth/bootstrap", (req, res) => {
  const users = loadUsersStore();
  const hasSuperAdmin = users.some(u => u.category.toLowerCase() === "super admin");
  if (hasSuperAdmin || Boolean(process.env.SUPER_ADMIN_PASSWORD)) {
    return res.status(403).json({ success: false, error: "Super Admin account is already configured." });
  }
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const fullName = String(req.body?.fullName || "").trim() || `${username} (Super Admin)`;
  if (!/^[a-zA-Z0-9._-]{2,40}$/.test(username)) {
    return res.status(400).json({ success: false, error: "Username must be 2–40 characters (letters, numbers, ., _, -)." });
  }
  if (password.length < 4) {
    return res.status(400).json({ success: false, error: "Password must be at least 4 characters." });
  }
  const newUser: StoredUserRecord = {
    id: `usr-super-admin-${Date.now()}`,
    username,
    fullName,
    category: "Super Admin",
    passwordHash: hashPassword(password),
    allowedTabs: getDefaultTabsForUserCategory("Super Admin"),
    active: true,
    createdBy: "bootstrap",
    createdAt: new Date().toISOString()
  };
  saveUsersStore([newUser, ...users]);
  const token = signSessionToken(newUser);
  return res.status(201).json({ success: true, token, user: toPublicUser(newUser) });
});

app.post("/api/auth/login", (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const requestedCategory = String(req.body?.category || "").trim();

  if (!username || !password) {
    return res.status(400).json({ success: false, error: "Username and password are required." });
  }

  const users = loadUsersStore();
  let matchedUser = users.find(u => u.username.trim().toLowerCase() === username.toLowerCase());

  // Optional environment override for Super Admin credentials
  const envSuperUser = (process.env.SUPER_ADMIN_USERNAME || "sadh").trim();
  const envSuperPass = process.env.SUPER_ADMIN_PASSWORD || "";
  const isEnvSuperLogin =
    Boolean(envSuperPass) &&
    username.toLowerCase() === envSuperUser.toLowerCase() &&
    constantTimeStringMatch(password, envSuperPass);

  if (isEnvSuperLogin) {
    if (!matchedUser) {
      matchedUser = {
        id: "usr-super-admin-env",
        username: envSuperUser,
        fullName: `${envSuperUser} (Super Admin)`,
        category: "Super Admin",
        passwordHash: hashPassword(envSuperPass),
        allowedTabs: getDefaultTabsForUserCategory("Super Admin"),
        active: true,
        createdBy: "env",
        createdAt: new Date().toISOString()
      };
      saveUsersStore([matchedUser, ...users]);
    }
  } else {
    if (!matchedUser || !verifyPassword(password, matchedUser.passwordHash)) {
      return res.status(401).json({ success: false, error: "Invalid username or password." });
    }
  }

  if (matchedUser.active === false) {
    return res.status(403).json({ success: false, error: "This account is currently disabled. Contact an Admin." });
  }

  if (
    requestedCategory &&
    requestedCategory.toLowerCase() !== "all" &&
    matchedUser.category.trim().toLowerCase() !== requestedCategory.toLowerCase()
  ) {
    return res.status(403).json({
      success: false,
      error: `Account "${matchedUser.username}" belongs to category "${matchedUser.category}", not "${requestedCategory}".`
    });
  }

  const token = signSessionToken(matchedUser);
  return res.json({
    success: true,
    token,
    user: toPublicUser(matchedUser)
  });
});

// Protect all other /api/* routes server-side with Bearer token authentication
app.use("/api", requireAuth);

app.get("/api/auth/me", (req: AuthenticatedRequest, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  return res.json({ success: true, user: toPublicUser(req.authUser!) });
});

app.get("/api/auth/categories", (_req: AuthenticatedRequest, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const users = loadUsersStore();
  const seen = new Set(BUILT_IN_USER_CATEGORIES.map(c => c.toLowerCase()));
  const custom: string[] = [];
  users.forEach(u => {
    const clean = normalizeCategoryLabel(u.category);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      custom.push(clean);
    }
  });
  return res.json({
    success: true,
    categories: [...BUILT_IN_USER_CATEGORIES, ...custom.sort()]
  });
});

app.post("/api/auth/logout", (req: AuthenticatedRequest, res: Response) => {
  if (req.authSid) {
    revokedTokenSids.add(req.authSid);
  }
  return res.json({ success: true });
});

app.post("/api/auth/change-password", (req: AuthenticatedRequest, res: Response) => {
  const currentPassword = String(req.body?.currentPassword || "");
  const newPassword = String(req.body?.newPassword || "");
  if (!currentPassword || newPassword.length < 4) {
    return res.status(400).json({ success: false, error: "Current password and a new password (min 4 characters) are required." });
  }
  const users = loadUsersStore();
  const idx = users.findIndex(u => u.id === req.authUser!.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: "User account not found." });
  }
  if (!verifyPassword(currentPassword, users[idx].passwordHash)) {
    return res.status(401).json({ success: false, error: "Current password is incorrect." });
  }
  users[idx] = {
    ...users[idx],
    passwordHash: hashPassword(newPassword),
    updatedAt: new Date().toISOString()
  };
  saveUsersStore(users);
  return res.json({ success: true });
});

app.get("/api/users", requireAdminOrSuperAdmin, (req: AuthenticatedRequest, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const callerCat = req.authUser!.category.toLowerCase();
  const users = loadUsersStore().map(u => {
    const targetCat = u.category.toLowerCase();
    const isSuperTarget = targetCat === "super admin";
    const canEdit = callerCat === "super admin" ? true : !isSuperTarget;
    const canDelete = !isSuperTarget && u.id !== req.authUser!.id && (callerCat === "super admin" || callerCat === "admin");
    return {
      ...toPublicUser(u),
      canEdit,
      canDelete
    };
  });
  return res.json({ success: true, users });
});

app.post("/api/users", requireAdminOrSuperAdmin, (req: AuthenticatedRequest, res: Response) => {
  const caller = req.authUser!;
  const callerCat = caller.category.toLowerCase();
  const username = String(req.body?.username || "").trim();
  const fullName = String(req.body?.fullName || "").trim() || username;
  const password = String(req.body?.password || "");
  const category = normalizeCategoryLabel(String(req.body?.category || ""));
  const active = req.body?.active !== false;

  if (!/^[a-zA-Z0-9._-]{2,40}$/.test(username)) {
    return res.status(400).json({
      success: false,
      error: "Username must be 2–40 characters using letters, numbers, dots, underscores, or hyphens."
    });
  }
  if (password.length < 4) {
    return res.status(400).json({ success: false, error: "Password must be at least 4 characters." });
  }
  if (!category || category.length > 40) {
    return res.status(400).json({ success: false, error: "Please select or enter a valid category." });
  }

  const targetCat = category.toLowerCase();
  if (targetCat === "super admin") {
    return res.status(403).json({
      success: false,
      error: "Additional Super Admin accounts cannot be created."
    });
  }
  if (callerCat !== "super admin" && callerCat !== "admin") {
    return res.status(403).json({ success: false, error: "Permission denied." });
  }

  const users = loadUsersStore();
  if (users.some(u => u.username.trim().toLowerCase() === username.toLowerCase())) {
    return res.status(409).json({ success: false, error: `Username "${username}" already exists.` });
  }

  const newUser: StoredUserRecord = {
    id: `usr-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    username,
    fullName,
    category,
    passwordHash: hashPassword(password),
    allowedTabs: sanitizeAllowedTabs(category, req.body?.allowedTabs),
    active,
    createdBy: caller.username,
    createdAt: new Date().toISOString()
  };

  saveUsersStore([newUser, ...users]);
  const skipAutoSync =
    req.body?.skipAutoSync === true ||
    req.query.skipAutoSync === "1" ||
    req.headers["x-skip-autosync"] === "1";
  if (!skipAutoSync) {
    scheduleUserRegiAppsScriptSync("append", newUser);
  }
  return res.status(201).json({
    success: true,
    user: {
      ...toPublicUser(newUser),
      canEdit: true,
      canDelete: true
    }
  });
});

app.put("/api/users/:id", requireAdminOrSuperAdmin, (req: AuthenticatedRequest, res: Response) => {
  const caller = req.authUser!;
  const callerCat = caller.category.toLowerCase();
  const targetId = String(req.params.id || "").trim();
  const users = loadUsersStore();
  const idx = users.findIndex(u => u.id === targetId);
  if (idx === -1) {
    return res.status(404).json({ success: false, error: "User account not found." });
  }

  const target = users[idx];
  const targetCat = target.category.toLowerCase();
  if (targetCat === "super admin" && callerCat !== "super admin") {
    return res.status(403).json({ success: false, error: "Only Super Admin can update the Super Admin account." });
  }

  const nextCategory =
    req.body?.category !== undefined ? normalizeCategoryLabel(String(req.body.category)) : target.category;
  if (!nextCategory || nextCategory.length > 40) {
    return res.status(400).json({ success: false, error: "Invalid category." });
  }
  if (targetCat === "super admin" && nextCategory.toLowerCase() !== "super admin") {
    return res.status(403).json({ success: false, error: "Super Admin category cannot be changed." });
  }
  if (target.id === caller.id && nextCategory.toLowerCase() !== callerCat) {
    return res.status(400).json({ success: false, error: "You cannot change your own role category." });
  }
  if (targetCat !== "super admin" && nextCategory.toLowerCase() === "super admin") {
    return res.status(403).json({ success: false, error: "Cannot promote a user to Super Admin." });
  }

  let nextActive = req.body?.active !== undefined ? Boolean(req.body.active) : target.active;
  if (targetCat === "super admin") {
    nextActive = true;
  }
  if (target.id === caller.id && nextActive === false) {
    return res.status(400).json({ success: false, error: "You cannot disable your own active account." });
  }

  let nextPasswordHash = target.passwordHash;
  if (typeof req.body?.password === "string" && req.body.password.length > 0) {
    if (req.body.password.length < 4) {
      return res.status(400).json({ success: false, error: "Password must be at least 4 characters." });
    }
    nextPasswordHash = hashPassword(req.body.password);
  }

  const nextFullName =
    req.body?.fullName !== undefined ? String(req.body.fullName).trim() || target.username : target.fullName;

  const updated: StoredUserRecord = {
    ...target,
    fullName: nextFullName,
    category: nextCategory,
    passwordHash: nextPasswordHash,
    allowedTabs:
      req.body?.allowedTabs !== undefined
        ? sanitizeAllowedTabs(nextCategory, req.body.allowedTabs)
        : sanitizeAllowedTabs(nextCategory, target.allowedTabs),
    active: nextActive,
    updatedAt: new Date().toISOString()
  };

  users[idx] = updated;
  saveUsersStore(users);
  const skipAutoSync =
    req.body?.skipAutoSync === true ||
    req.query.skipAutoSync === "1" ||
    req.headers["x-skip-autosync"] === "1";
  if (!skipAutoSync) {
    scheduleUserRegiAppsScriptSync("update", updated);
  }
  return res.json({
    success: true,
    user: {
      ...toPublicUser(updated),
      canEdit: callerCat === "super admin" || updated.category.toLowerCase() !== "super admin",
      canDelete: updated.category.toLowerCase() !== "super admin" && updated.id !== caller.id
    }
  });
});

app.delete("/api/users/:id", requireAdminOrSuperAdmin, (req: AuthenticatedRequest, res: Response) => {
  const caller = req.authUser!;
  const targetId = String(req.params.id || "").trim();
  if (targetId === caller.id) {
    return res.status(400).json({ success: false, error: "You cannot delete your own active account." });
  }
  const users = loadUsersStore();
  const target = users.find(u => u.id === targetId);
  if (!target) {
    return res.status(404).json({ success: false, error: "User account not found." });
  }
  if (target.category.toLowerCase() === "super admin") {
    return res.status(403).json({ success: false, error: "Super Admin account cannot be deleted." });
  }
  saveUsersStore(users.filter(u => u.id !== targetId));
  const skipAutoSync =
    req.query.skipAutoSync === "1" ||
    req.headers["x-skip-autosync"] === "1";
  if (!skipAutoSync) {
    scheduleUserRegiAppsScriptSync("delete", targetId);
  }
  return res.json({ success: true });
});

const DEFAULT_SPREADSHEET_ID = "1fP398BA_uS896Gj1z-_GfLU9YNSadgNQ1EzSX6E64mE";
const DEFAULT_SHEET1_GID = "0";
const DEFAULT_SHEET2_GID = "1010856880";
const DEFAULT_SHEET3_GID = "2089918536";
const DEFAULT_SHEET4_GID = "288897007";

const MONTH_MAP: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12"
};

function parseDateToIso(rawDate: string): string {
  if (!rawDate) return "";
  const clean = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(clean)) {
    if (/(Z|[+-]\d{2}:?\d{2})$/i.test(clean)) {
      const dt = new Date(clean);
      if (!Number.isNaN(dt.getTime())) {
        const ist = new Date(dt.getTime() + 330 * 60 * 1000);
        const y = ist.getUTCFullYear();
        const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
        const d = String(ist.getUTCDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      }
    }
    return clean.slice(0, 10);
  }
  if (clean.includes("-")) {
    const parts = clean.split("-");
    if (parts.length === 3) {
      const p0 = parts[0];
      const p1 = parts[1];
      const p2 = parts[2];
      const monthLower = p1.toLowerCase().substring(0, 3);
      if (MONTH_MAP[monthLower]) {
        let year = p2;
        if (year.length === 2) year = "20" + year;
        return `${year}-${MONTH_MAP[monthLower]}-${p0.padStart(2, "0")}`;
      } else if (p2.length === 4) {
        const n0 = parseInt(p0, 10);
        const n1 = parseInt(p1, 10);
        if (n0 > 12) {
          return `${p2}-${p1.padStart(2, "0")}-${p0.padStart(2, "0")}`;
        }
        return `${p2}-${p0.padStart(2, "0")}-${p1.padStart(2, "0")}`;
      } else if (p0.length === 4) {
        return `${p0}-${p1.padStart(2, "0")}-${p2.padStart(2, "0")}`;
      }
    }
  } else if (clean.includes("/")) {
    const parts = clean.split("/");
    if (parts.length === 3) {
      const n0 = parseInt(parts[0], 10);
      const n1 = parseInt(parts[1], 10);
      let y = parts[2];
      if (y.length === 2) y = "20" + y;
      if (n0 > 12 && n1 <= 12) {
        return `${y}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
      }
      return `${y}-${parts[0].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
    }
  }
  return clean;
}

// Helper to convert Google Sheet view/edit URL to CSV export URL
function getCsvExportUrl(url: string, targetSheetType: "sheet1" | "sheet2" | "sheet3" | "sheet4" = "sheet1"): string {
  const defaultGid = targetSheetType === "sheet2" ? DEFAULT_SHEET2_GID : targetSheetType === "sheet3" ? DEFAULT_SHEET3_GID : targetSheetType === "sheet4" ? DEFAULT_SHEET4_GID : DEFAULT_SHEET1_GID;
  
  if (!url) {
    return `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/export?format=csv&gid=${defaultGid}`;
  }
  
  if (url.includes("docs.google.com/spreadsheets")) {
    const sheetIdMatch = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
    if (sheetIdMatch && sheetIdMatch[1]) {
      const sheetId = sheetIdMatch[1];
      
      // If it's our master target spreadsheet, route to exact GID for that sheet type
      if (sheetId === DEFAULT_SPREADSHEET_ID) {
        return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${defaultGid}`;
      }

      const gidMatch = url.match(/[?&#]gid=([0-9]+)/);
      const gidParam = gidMatch ? gidMatch[1] : defaultGid;
      return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gidParam}`;
    }
  }
  return url;
}

// Helper to strip UTF-8 BOM, leading blank lines or empty comma-only lines from Google Sheet export
function cleanCsvText(csvText: string): string {
  if (!csvText) return "";
  const withoutBom = csvText.replace(/^\uFEFF/, "");
  const lines = withoutBom.split(/\r?\n/);
  while (lines.length > 0) {
    const line = lines[0].trim();
    if (!line) {
      lines.shift();
      continue;
    }
    const nonComma = line.replace(/,/g, "").trim();
    if (!nonComma) {
      lines.shift();
      continue;
    }
    break;
  }
  return lines.join("\n");
}

// CSV line splitter respecting quotes
function splitCsvLine(text: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += char;
    }
  }
  result.push(cur.trim());
  return result;
}

// Simple CSV parser for Tapping / Main Sheet Data
function parseCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toUpperCase().replace(/\s+/g, ' '));
  
  const getIndex = (possibleNames: string[]) => {
    for (const name of possibleNames) {
      const upper = name.toUpperCase();
      const exactIdx = rawHeaders.findIndex(h => h === upper);
      if (exactIdx >= 0) return exactIdx;
    }
    for (const name of possibleNames) {
      const upper = name.toUpperCase();
      const incIdx = rawHeaders.findIndex(h => h.includes(upper));
      if (incIdx >= 0) return incIdx;
    }
    return -1;
  };

  const idxDate = getIndex(["DATE"]);
  const idxTapper = getIndex(["NAME OF TAPPER", "TAPPER"]);
  const idxSite = getIndex(["SITE//BLOCK", "SITE", "BLOCK", "LOCATION"]);
  const idxTrees = getIndex(["NO OF TREES", "TREES", "NO. BRLS", "BRLS"]);
  const idxLatex = getIndex(["LATEX", "DRY WT", "DRY.WT", "WET.WT", "WET WT"]);
  const idxScrap = getIndex(["SCRAP"]);
  const idxSalary = getIndex(["SALARY", "PAY", "AMOUNT", "TOTAL"]);
  const idxIncentive = getIndex(["INCENTIVE"]);
  const idxRemark = getIndex(["REMARK", "REMARKS", "CROPE"]);
  const idxSupervisor = getIndex(["SUPERVISOR"]);
  const idxArea = getIndex(["AREA"]);
  const idxTapping = getIndex(["TAPPING"]);
  const idxScheme = getIndex(["SCHEME"]);
  const idxDistrict = getIndex(["DISTRICT"]);

  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

    const rawDate = idxDate >= 0 ? cols[idxDate] || "" : "";
    if (!rawDate && cols.every(c => !c)) continue;
    
    const isoDate = parseDateToIso(rawDate);

    const toNum = (val: string) => {
      if (!val) return 0;
      const clean = val.replace(/[^0-9.-]/g, "");
      const n = parseFloat(clean);
      return isNaN(n) ? 0 : n;
    };

    const toInt = (val: string) => Math.round(toNum(val));

    const rec = {
      id: `row-${i}`,
      date: rawDate,
      isoDate: isoDate,
      tapper: idxTapper >= 0 ? cols[idxTapper] || "Unknown" : "Unknown",
      siteBlock: idxSite >= 0 ? cols[idxSite] || "Unspecified" : "Unspecified",
      noOfTrees: idxTrees >= 0 ? toInt(cols[idxTrees]) : 0,
      latex: idxLatex >= 0 ? toNum(cols[idxLatex]) : 0,
      scrap: idxScrap >= 0 ? toNum(cols[idxScrap]) : 0,
      salary: idxSalary >= 0 ? toNum(cols[idxSalary]) : 0,
      incentive: idxIncentive >= 0 ? toNum(cols[idxIncentive]) : 0,
      remark: idxRemark >= 0 ? cols[idxRemark] || "" : "",
      supervisor: idxSupervisor >= 0 ? cols[idxSupervisor] || "SUBASH" : "SUBASH",
      area: idxArea >= 0 ? cols[idxArea] || "" : "",
      tapping: idxTapping >= 0 ? cols[idxTapping] || "" : "D3",
      scheme: idxScheme >= 0 ? cols[idxScheme] || "" : "ADOPTION",
      district: idxDistrict >= 0 ? cols[idxDistrict] || "" : "KOLLAM"
    };

    records.push(rec);
  }

  return records;
}

// CSV parser for Purchase Data (Sheet 2)
function parsePurchaseCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toUpperCase().replace(/\s+/g, ' '));
  const getIndex = (possibleNames: string[]) => {
    for (const name of possibleNames) {
      const upper = name.toUpperCase();
      const exactIdx = rawHeaders.findIndex(h => h === upper);
      if (exactIdx >= 0) return exactIdx;
    }
    for (const name of possibleNames) {
      const upper = name.toUpperCase();
      const incIdx = rawHeaders.findIndex(h => h.includes(upper));
      if (incIdx >= 0) return incIdx;
    }
    return -1;
  };

  const idxId = getIndex(["ID"]);
  const idxDate = getIndex(["DATE"]);
  const idxSite = getIndex(["SITE", "SUPPLIER", "LOCATION", "BLOCK"]);
  const idxBarrels = getIndex(["NO. BRLS", "BRLS", "BARRELS", "NO OF BRLS"]);
  const idxWetWt = getIndex(["WET.WT", "WET WT", "WET WEIGHT", "WET"]);
  const idxDrc = getIndex(["DRC", "DRC %"]);
  const idxDryWt = getIndex(["DRY WT", "DRY.WT", "DRY WEIGHT", "DRY"]);
  const idxRate = getIndex(["RATE", "PRICE"]);
  const idxAmount = getIndex(["AMOUNT", "TOTAL AMOUNT", "TOTAL"]);

  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

    const rawDate = idxDate >= 0 ? cols[idxDate] || "" : "";
    const site = idxSite >= 0 ? cols[idxSite] || "" : "";
    if (!rawDate && !site && cols.every(c => !c)) continue;

    const isoDate = parseDateToIso(rawDate);

    const toNum = (val: string) => {
      if (!val) return 0;
      const clean = val.replace(/[^0-9.-]/g, "");
      const n = parseFloat(clean);
      return isNaN(n) ? 0 : n;
    };

    const rawId = idxId >= 0 && cols[idxId] ? cols[idxId] : (i);
    const noOfBarrels = idxBarrels >= 0 ? toNum(cols[idxBarrels]) : 0;
    const wetWeight = idxWetWt >= 0 ? toNum(cols[idxWetWt]) : 0;
    const drc = idxDrc >= 0 ? toNum(cols[idxDrc]) : 0;
    const dryWeight = idxDryWt >= 0 ? toNum(cols[idxDryWt]) : 0;
    const rate = idxRate >= 0 ? toNum(cols[idxRate]) : 0;
    const amount = idxAmount >= 0 ? toNum(cols[idxAmount]) : 0;

    records.push({
      id: `pur-${rawId}-${i}`,
      rawId,
      date: rawDate || "05-05-2026",
      isoDate: isoDate || "2026-05-05",
      site: site || "Unspecified Site",
      noOfBarrels,
      wetWeight,
      drc,
      dryWeight,
      rate,
      amount
    });
  }

  return records;
}

// CSV parser for Job Work Data (Sheet 3)
function parseJobWorkCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, ' '));

  const idxId = rawHeaders.findIndex(h => h === 'id' || h === 'job id' || h === 'sl no');
  const idxDate = rawHeaders.findIndex(h => h === 'date');
  const idxSite = rawHeaders.findIndex(h => h === 'site' || h.includes('site') || h.includes('block') || h.includes('location'));
  const idxJobType = rawHeaders.findIndex(h => h === 'job' || h.includes('job type') || h.includes('work type'));
  const idxWorker = rawHeaders.findIndex(h => h.includes('employe') || h.includes('employee') || h.includes('worker') || h.includes('contractor') || h.includes('name'));
  const idxMatUsed = rawHeaders.findIndex(h => h === 'material used' || (h.includes('material') && h.includes('used')));
  const idxMatQty = rawHeaders.findIndex(h => h === 'quantity' || h === 'qty' || (h.includes('material') && h.includes('qty')));
  const idxMatCost = rawHeaders.findIndex(h => h === 'material cost' || h === 'mat cost' || (h.includes('material') && h.includes('cost')));
  const idxLabor = rawHeaders.findIndex(h => h === 'salary' || h === 'salaries' || h.includes('wages') || h.includes('labor cost') || h.includes('labour'));
  const idxOtherExp = rawHeaders.findIndex(h => h === 'other exp' || h.includes('other exp') || h === 'other');
  const idxUnits = rawHeaders.findIndex(h => h === 'units done' || h.includes('units done') || h.includes('no of trees') || h.includes('trees done'));
  const idxTotal = rawHeaders.findIndex(h => h === 'total' || h === 'total amount' || h === 'cost');
  const idxMonitoring = rawHeaders.findIndex(h => h.includes('monitoring'));
  const idxAccounting = rawHeaders.findIndex(h => h.includes('accounting') || h === 'accountant');

  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

    const rawDate = idxDate >= 0 ? cols[idxDate] || "" : "";
    const site = idxSite >= 0 ? cols[idxSite] || "" : "";
    if (!rawDate && !site && cols.every(c => !c)) continue;

    const isoDate = parseDateToIso(rawDate);

    const toNum = (val: string) => {
      if (!val) return 0;
      const clean = val.replace(/[^0-9.-]/g, "");
      const n = parseFloat(clean);
      return isNaN(n) ? 0 : n;
    };

    const rawId = idxId >= 0 && cols[idxId] ? cols[idxId] : i;
    const jobType = idxJobType >= 0 && cols[idxJobType] ? cols[idxJobType].trim() : "Job Work";
    const worker = idxWorker >= 0 && cols[idxWorker] ? cols[idxWorker].trim() : "General Worker";
    const materialUsed = idxMatUsed >= 0 && cols[idxMatUsed] ? cols[idxMatUsed].trim() : "";
    const materialQty = idxMatQty >= 0 ? toNum(cols[idxMatQty]) : 0;
    const materialCost = idxMatCost >= 0 ? toNum(cols[idxMatCost]) : 0; // Col H
    const laborCost = idxLabor >= 0 ? toNum(cols[idxLabor]) : 0; // Col I (SALARY)
    const otherExp = idxOtherExp >= 0 ? toNum(cols[idxOtherExp]) : 0; // Col J
    const unitsDone = idxUnits >= 0 ? toNum(cols[idxUnits]) : 0; // Col K (UNITS DONE)
    
    let totalAmount = idxTotal >= 0 ? toNum(cols[idxTotal]) : 0;
    if (totalAmount === 0) {
      totalAmount = materialCost + laborCost + otherExp;
    }

    const ratePerUnit = unitsDone > 0 
      ? Math.round((laborCost / unitsDone) * 100) / 100 
      : 0;

    const remarks = materialUsed 
      ? `Material: ${materialUsed}${materialQty > 0 ? ` (${materialQty})` : ''}` 
      : '';

    const monitoringStaff = idxMonitoring >= 0 && cols[idxMonitoring] ? cols[idxMonitoring].trim() : "";
    const accountingStaff = idxAccounting >= 0 && cols[idxAccounting] ? cols[idxAccounting].trim() : "";

    records.push({
      id: `job-${rawId}-${i}`,
      rawId,
      date: rawDate || "05-05-2026",
      isoDate: isoDate || "2026-05-05",
      site: site.trim() || "Unspecified Site",
      jobType,
      worker,
      materialUsed,
      materialQty,
      unitsDone,
      unitType: "Trees",
      ratePerUnit,
      laborCost,
      materialCost,
      otherExp,
      totalAmount,
      status: "Completed" as const,
      monitoringStaff: monitoringStaff || undefined,
      accountingStaff: accountingStaff || undefined,
      remarks
    });
  }

  return records;
}

// Endpoint to fetch and parse Google Sheet CSV (Sheet 1)
app.get("/api/sheet-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?gid=0#gid=0`;
  const csvUrl = getCsvExportUrl(reqUrl, "sheet1");

  try {
    let csvText = "";
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      },
      signal: AbortSignal.timeout(15000)
    });

    if (fetchRes.ok) {
      csvText = await fetchRes.text();
    } else if (reqUrl.includes("docs.google.com/spreadsheets")) {
      const sheetIdMatch = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
      if (sheetIdMatch?.[1]) {
        const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetIdMatch[1]}/gviz/tq?tqx=out:csv&gid=0`;
        const gvizRes = await fetch(gvizUrl, { signal: AbortSignal.timeout(15000) });
        if (gvizRes.ok) csvText = await gvizRes.text();
      }
    }

    if (!csvText) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const records = parseCsvRows(csvText);

    if (!records || records.length === 0) {
      throw new Error("No valid rows parsed from Google Sheet CSV");
    }

    return res.json({
      success: true,
      source: "live_google_sheet",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.warn("Live fetch warning, falling back to local dataset:", err?.message || err);
    
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultSheetData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString(),
          notice: "Using cached Google Sheet dataset due to live fetch timeout or network restriction."
        });
      }
    } catch (fallbackErr) {
      console.error("Fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Google Sheet data"
    });
  }
});

// Endpoint to fetch and parse Google Sheet 2 (Purchase Data)
app.get("/api/purchase-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?gid=${DEFAULT_SHEET2_GID}#gid=${DEFAULT_SHEET2_GID}`;
  const csvUrl = getCsvExportUrl(reqUrl, "sheet2");

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();
    const records = parsePurchaseCsvRows(csvText);

    if (records.length > 0) {
      return res.json({
        success: true,
        source: "live_google_sheet2",
        totalCount: records.length,
        data: records,
        fetchedAt: new Date().toISOString()
      });
    }

    // Read local fallback json if parsed records empty
    const fallbackPath = path.join(process.cwd(), "src/data/defaultPurchaseData.json");
    let fallbackData = [];
    if (fs.existsSync(fallbackPath)) {
      fallbackData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
    }

    return res.json({
      success: true,
      source: "cached_purchase_fallback",
      data: fallbackData,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultPurchaseData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_purchase_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch (fallbackErr) {
      console.error("Purchase fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Purchase data"
    });
  }
});

// Endpoint to fetch and parse Google Sheet 3 (Site wise Works / Job Work Data)
app.get("/api/jobwork-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?gid=${DEFAULT_SHEET3_GID}#gid=${DEFAULT_SHEET3_GID}`;
  const csvUrl = getCsvExportUrl(reqUrl, "sheet3");

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();
    const records = parseJobWorkCsvRows(csvText);

    if (records.length > 0) {
      return res.json({
        success: true,
        source: "live_google_sheet3",
        totalCount: records.length,
        data: records,
        fetchedAt: new Date().toISOString()
      });
    }

    const fallbackPath = path.join(process.cwd(), "src/data/defaultJobWorkData.json");
    let fallbackData = [];
    if (fs.existsSync(fallbackPath)) {
      fallbackData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
    }

    return res.json({
      success: true,
      source: "cached_jobwork_fallback",
      data: fallbackData,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    try {
      const fallbackPath = path.join(process.cwd(), "src/data/defaultJobWorkData.json");
      if (fs.existsSync(fallbackPath)) {
        const localData = JSON.parse(fs.readFileSync(fallbackPath, "utf-8"));
        return res.json({
          success: true,
          source: "cached_jobwork_fallback",
          totalCount: localData.length,
          data: localData,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch (fallbackErr) {
      console.error("Job work fallback error:", fallbackErr);
    }

    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Job work data"
    });
  }
});

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatIsoDisplayDash(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const mon = SHORT_MONTHS[m - 1] || String(m).padStart(2, "0");
  return `${String(d).padStart(2, "0")}-${mon}-${String(y).slice(-2)}`;
}

// CSV parser for Advance Data (Sheet 4)
function parseAdvanceCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxDate = findCol(["date"], 1);
  const idxWorker = findCol(["worker", "tapper", "employee", "name"], 2);
  const idxSite = findCol(["site", "block"], 3);
  const idxType = findCol(["type"], 4);
  const idxAmount = findCol(["amount", "amt"], 5);
  const idxMode = findCol(["mode", "payment"], 6);
  const idxNote = findCol(["note", "remark", "reason"], 7);
  const idxCreated = findCol(["created"], 8);
  const idxUpdated = findCol(["updated"], 9);

  const records = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;

    const rawDate = idxDate >= 0 ? (cols[idxDate] || "").trim() : "";
    const workerName = idxWorker >= 0 ? (cols[idxWorker] || "").trim() : "";
    const rawAmount = idxAmount >= 0 ? (cols[idxAmount] || "").replace(/[^0-9.-]/g, "") : "";
    const amount = parseFloat(rawAmount) || 0;

    if (!rawDate && !workerName && amount === 0) continue;

    const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? rawDate
      : parseDateToIso(rawDate) || new Date().toISOString().slice(0, 10);

    const rawType = (idxType >= 0 ? cols[idxType] || "" : "").toLowerCase();
    const type = (rawType.includes("repay") || rawType.includes("deduct") || rawType.includes("settle") || rawType.includes("return"))
      ? "repayment"
      : "advance";

    const rawMode = (idxMode >= 0 ? cols[idxMode] || "" : "").toLowerCase();
    let paymentMode = "Cash";
    if (rawMode.includes("upi")) paymentMode = "UPI";
    else if (rawMode.includes("bank")) paymentMode = "Bank Transfer";
    else if (rawMode.includes("salary") || rawMode.includes("deduct")) paymentMode = "Salary Deduction";

    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `sheet4-row-${i + 1}`),
      date: formatIsoDisplayDash(isoDate) || rawDate,
      isoDate,
      workerName: workerName || "Unknown Worker",
      site: idxSite >= 0 ? (cols[idxSite] || "").trim() : "",
      type,
      amount,
      paymentMode,
      note: idxNote >= 0 ? (cols[idxNote] || "").trim() : "",
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString()),
      updatedAt: (idxUpdated >= 0 && cols[idxUpdated] ? cols[idxUpdated].trim() : undefined),
      source: "sheet4"
    });
  }

  return records.reverse();
}

// Endpoint to fetch and parse Google Sheet 4 (Advance Data)
app.get("/api/advance-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || `https://docs.google.com/spreadsheets/d/${DEFAULT_SPREADSHEET_ID}/edit?gid=${DEFAULT_SHEET4_GID}#gid=${DEFAULT_SHEET4_GID}`;
  const csvUrl = getCsvExportUrl(reqUrl, "sheet4");

  try {
    const fetchRes = await fetch(csvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
      }
    });

    if (!fetchRes.ok) {
      throw new Error(`Failed to fetch Sheet4 CSV, status: ${fetchRes.status}`);
    }

    const csvText = await fetchRes.text();
    const records = parseAdvanceCsvRows(csvText);

    return res.json({
      success: true,
      source: "live_google_sheet4",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    console.warn("Sheet4 advance fetch notice:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load Sheet 4 Advance data"
    });
  }
});

// CSV parser for Supervisor page
function parseSupervisorCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["supervisor name", "supervisor", "name"], 1);
  const idxParent = findCol(["address", "area", "sector", "parent"], 2);
  const idxCode = findCol(["phone", "staff", "code", "mobile"], 3);
  const idxExtra = findCol(["remark", "note", "extra"], 4);
  const idxCreated = findCol(["created"], 5);

  const records: Array<{
    id: string;
    category: "supervisor";
    name: string;
    parentName?: string;
    codeOrPhone?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `sup-sheet-row-${i + 1}`),
      category: "supervisor",
      name,
      parentName: idxParent >= 0 ? (cols[idxParent] || "").trim() || undefined : undefined,
      codeOrPhone: idxCode >= 0 ? (cols[idxCode] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Supervisor page from Google Sheet
app.get("/api/supervisor-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=supervisor`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Supervisor Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Supervisor Name"] ?? row["Supervisor"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `sup-sheet-row-${idx + 2}`).trim(),
                  category: "supervisor" as const,
                  name,
                  parentName: String(row["Address"] ?? row["Assigned Area / Sector"] ?? row["Area"] ?? row["Parent"] ?? "").trim() || undefined,
                  codeOrPhone: String(row["Phone / Staff ID"] ?? row["Phone"] ?? row["Mobile"] ?? row["Code"] ?? "").trim() || undefined,
                  extraInfo: String(row["Remarks"] ?? row["Remark"] ?? row["Note"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_supervisor",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Supervisor`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseSupervisorCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_supervisor",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Supervisor tab not available yet"
    });
  }
});

// CSV parser for Tapper page
function parseTapperCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["tapper name", "tapper", "name"], 1);
  const idxParent = findCol(["address", "area", "sector", "parent"], 2);
  const idxCode = findCol(["phone", "mobile", "contact", "code"], 3);
  const idxExtra = findCol(["remark", "note", "extra"], 4);
  const idxCreated = findCol(["created"], 5);

  const records: Array<{
    id: string;
    category: "tapper";
    name: string;
    parentName?: string;
    codeOrPhone?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `tap-sheet-row-${i + 1}`),
      category: "tapper",
      name,
      parentName: idxParent >= 0 ? (cols[idxParent] || "").trim() || undefined : undefined,
      codeOrPhone: idxCode >= 0 ? (cols[idxCode] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Tapper page from Google Sheet
app.get("/api/tapper-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=tapper`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Tapper Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Tapper Name"] ?? row["Tapper"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `tap-sheet-row-${idx + 2}`).trim(),
                  category: "tapper" as const,
                  name,
                  parentName: String(row["Address"] ?? row["Area"] ?? row["Parent"] ?? "").trim() || undefined,
                  codeOrPhone: String(row["Phone"] ?? row["Mobile"] ?? row["Code"] ?? "").trim() || undefined,
                  extraInfo: String(row["Remark"] ?? row["Remarks"] ?? row["Note"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_tapper",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Tapper`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseTapperCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_tapper",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Tapper tab not available yet"
    });
  }
});

// CSV parser for State page
function parseStateCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["state name", "state", "name"], 1);
  const idxCreated = findCol(["created"], 2);

  const records: Array<{
    id: string;
    category: "state";
    name: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `state-sheet-row-${i + 1}`),
      category: "state",
      name,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch State page from Google Sheet
app.get("/api/state-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=State`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseStateCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_state",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "State tab not available yet"
    });
  }
});

// CSV parser for Scheme page
function parseSchemeCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["scheme name", "scheme", "name"], 1);
  const idxExtra = findCol(["remarks", "remark", "description", "note"], 2);
  const idxCreated = findCol(["created"], 3);

  const records: Array<{
    id: string;
    category: "scheme";
    name: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `scheme-sheet-row-${i + 1}`),
      category: "scheme",
      name,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Scheme page from Google Sheet
app.get("/api/scheme-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=scheme`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Scheme Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Scheme Name"] ?? row["Scheme"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `scheme-sheet-row-${idx + 2}`).trim(),
                  category: "scheme" as const,
                  name,
                  extraInfo: String(row["Remarks"] ?? row["Remark"] ?? row["Description"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_scheme",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Scheme`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseSchemeCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_scheme",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Scheme tab not available yet"
    });
  }
});

// CSV parser for District page
function parseDistrictCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["district name", "district", "name"], 1);
  const idxParent = findCol(["state", "parent"], 2);
  const idxExtra = findCol(["remarks", "remark", "description", "note"], 3);
  const idxCreated = findCol(["created"], 4);

  const records: Array<{
    id: string;
    category: "district";
    name: string;
    parentName?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `district-sheet-row-${i + 1}`),
      category: "district",
      name,
      parentName: idxParent >= 0 ? (cols[idxParent] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch District page from Google Sheet
app.get("/api/district-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  // Try live Apps Script ?sheet=district first for the active spreadsheet (zero GViz cache delay)
  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=district`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const records = rows
            .map((row, idx) => {
              const name = String(row["District Name"] ?? row["District"] ?? row["Name"] ?? "").trim();
              if (!name) return null;
              return {
                id: String(row["ID"] || `district-sheet-row-${idx + 2}`).trim(),
                category: "district" as const,
                name,
                parentName: String(row["State"] ?? row["Parent"] ?? "").trim() || undefined,
                extraInfo: String(row["Remarks"] ?? row["Remark"] ?? "").trim() || undefined,
                createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
              };
            })
            .filter((r): r is NonNullable<typeof r> => r !== null)
            .reverse();
          return res.json({
            success: true,
            source: "live_apps_script_district",
            totalCount: records.length,
            data: records,
            fetchedAt: new Date().toISOString()
          });
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=District`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseDistrictCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_district",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "District tab not available yet"
    });
  }
});

// CSV parser for Sector page
function parseSectorCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["sector name", "sector", "name"], 1);
  const idxState = findCol(["state"], 2);
  const idxParent = findCol(["district", "parent"], 3);
  const idxExtra = findCol(["remarks", "remark", "description", "note"], 4);
  const idxCreated = findCol(["created"], 5);

  const records: Array<{
    id: string;
    category: "sector";
    name: string;
    stateName?: string;
    parentName?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `sector-sheet-row-${i + 1}`),
      category: "sector",
      name,
      stateName: idxState >= 0 ? (cols[idxState] || "").trim() || undefined : undefined,
      parentName: idxParent >= 0 ? (cols[idxParent] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Sector page from Google Sheet
app.get("/api/sector-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;
  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Sector`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseSectorCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_sector",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Sector tab not available yet"
    });
  }
});

// CSV parser for Area page
function parseAreaCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["area name", "area", "name"], 1);
  const idxState = findCol(["state"], 2);
  const idxDistrict = findCol(["district"], 3);
  const idxParent = findCol(["sector", "parent"], 4);
  const idxExtra = findCol(["remarks", "remark", "description", "note"], 5);
  const idxCreated = findCol(["created"], 6);

  const records: Array<{
    id: string;
    category: "area";
    name: string;
    stateName?: string;
    districtName?: string;
    parentName?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `area-sheet-row-${i + 1}`),
      category: "area",
      name,
      stateName: idxState >= 0 ? (cols[idxState] || "").trim() || undefined : undefined,
      districtName: idxDistrict >= 0 ? (cols[idxDistrict] || "").trim() || undefined : undefined,
      parentName: idxParent >= 0 ? (cols[idxParent] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Area page from Google Sheet
app.get("/api/area-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=area`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Area Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Area Name"] ?? row["Area"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `area-sheet-row-${idx + 2}`).trim(),
                  category: "area" as const,
                  name,
                  stateName: String(row["State"] ?? "").trim() || undefined,
                  districtName: String(row["District"] ?? "").trim() || undefined,
                  parentName: String(row["Sector"] ?? row["Parent"] ?? "").trim() || undefined,
                  extraInfo: String(row["Remarks"] ?? row["Remark"] ?? row["Description"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_area",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Area`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseAreaCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_area",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Area tab not available yet"
    });
  }
});

// CSV parser for Tapping page
function parseTappingCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["tapping name", "tapping", "name"], 1);
  const idxNext = rawHeaders.findIndex(h => h.includes("next tapping") || h === "next" || h === "parent");
  const idxExtra = findCol(["remarks", "remark", "description", "note"], idxNext >= 0 ? 3 : 2);
  const idxCreated = findCol(["created"], idxNext >= 0 ? 4 : 3);

  const records: Array<{
    id: string;
    category: "tapping";
    name: string;
    parentName?: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `tapping-sheet-row-${i + 1}`),
      category: "tapping",
      name,
      parentName: idxNext >= 0 ? (cols[idxNext] || "").trim() || undefined : undefined,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Tapping page from Google Sheet
app.get("/api/tapping-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=tapping`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Tapping Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Tapping Name"] ?? row["Tapping"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `tapping-sheet-row-${idx + 2}`).trim(),
                  category: "tapping" as const,
                  name,
                  parentName: String(row["Next Tapping Day"] ?? row["Next Tapping"] ?? row["Next"] ?? row["Parent"] ?? "").trim() || undefined,
                  extraInfo: String(row["Remarks"] ?? row["Remark"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_tapping",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Tapping`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseTappingCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_tapping",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Tapping tab not available yet"
    });
  }
});

// CSV parser for Site page
function parseSiteCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const hasSiteMasterHeader =
    rawHeaders.some(h => h === "site / block name" || h === "site/block name" || h === "first day of tapping" || h === "tapping charges per tree") ||
    (rawHeaders.includes("address") && rawHeaders.some(h => h.includes("site") || h.includes("phone")));
  const looksLikeDailySheet1 =
    rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges");
  if (!hasSiteMasterHeader || looksLikeDailySheet1) {
    return [];
  }

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = rawHeaders.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = rawHeaders.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["site / block name", "site/block name", "site name", "site", "name"], 1);
  const idxAddress = findCol(["address"], 2);
  const idxPhone = findCol(["phone number", "phone", "mobile"], 3);
  const idxScheme = findCol(["scheme"], 4);
  const idxTapping = findCol(["tapping"], 5);
  const idxTypeOfTapping = findCol(["type of tapping", "tapping type"], -1);
  const idxTapper = findCol(["tapper"], 6);
  const idxFirstDay = findCol(["first day of tapping", "first day"], 7);
  const idxTrees = findCol(["trees", "no of trees"], 8);
  const idxCharge = findCol(["tapping charges per tree", "charges per tree", "charge"], 9);
  const idxSupervisor = findCol(["supervisor"], 10);
  const idxState = findCol(["state"], 11);
  const idxDistrict = findCol(["district"], 12);
  const idxSector = findCol(["sector"], 13);
  const idxArea = findCol(["area"], 14);
  const idxCreated = findCol(["created at", "created"], 15);

  const records: Array<{
    id: string;
    category: "site";
    name: string;
    address?: string;
    codeOrPhone?: string;
    scheme?: string;
    tapping?: string;
    typeOfTapping?: string;
    tapper?: string;
    firstDayOfTapping?: string;
    trees?: number;
    tappingChargePerTree?: number;
    supervisor?: string;
    stateName?: string;
    districtName?: string;
    sectorName?: string;
    parentName?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    const rawTrees = idxTrees >= 0 ? (cols[idxTrees] || "").trim() : "";
    const parsedTrees = rawTrees ? Number(rawTrees) : NaN;
    const rawCharge = idxCharge >= 0 ? (cols[idxCharge] || "").trim() : "";
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id: idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `site-sheet-row-${i + 1}`,
      category: "site",
      name,
      address: idxAddress >= 0 ? (cols[idxAddress] || "").trim() || undefined : undefined,
      codeOrPhone: idxPhone >= 0 ? (cols[idxPhone] || "").trim() || undefined : undefined,
      scheme: idxScheme >= 0 ? (cols[idxScheme] || "").trim() || undefined : undefined,
      tapping: idxTapping >= 0 ? (cols[idxTapping] || "").trim() || undefined : undefined,
      typeOfTapping: idxTypeOfTapping >= 0 ? (cols[idxTypeOfTapping] || "").trim() || undefined : undefined,
      tapper: idxTapper >= 0 ? (cols[idxTapper] || "").trim() || undefined : undefined,
      firstDayOfTapping: idxFirstDay >= 0 ? (cols[idxFirstDay] || "").trim() || undefined : undefined,
      trees: !Number.isNaN(parsedTrees) ? parsedTrees : undefined,
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      supervisor: idxSupervisor >= 0 ? (cols[idxSupervisor] || "").trim() || undefined : undefined,
      stateName: idxState >= 0 ? (cols[idxState] || "").trim() || undefined : undefined,
      districtName: idxDistrict >= 0 ? (cols[idxDistrict] || "").trim() || undefined : undefined,
      sectorName: idxSector >= 0 ? (cols[idxSector] || "").trim() || undefined : undefined,
      parentName: idxArea >= 0 ? (cols[idxArea] || "").trim() || undefined : undefined,
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString()
    });
  }
  return records.reverse();
}

// Endpoint to fetch Site page from Google Sheet
app.get("/api/site-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=site`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Site / Block Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Site Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Site / Block Name"] ?? row["Site/Block Name"] ?? row["Site Name"] ?? row["Site"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                const rawTrees = String(row["Trees"] ?? row["No of Trees"] ?? "").trim();
                const parsedTrees = rawTrees ? Number(rawTrees) : NaN;
                const rawCharge = String(row["Tapping Charges Per Tree"] ?? row["Charges Per Tree"] ?? row["Charge"] ?? "").trim();
                const parsedCharge = rawCharge ? Number(rawCharge) : NaN;
                return {
                  id: String(row["ID"] || `site-sheet-row-${idx + 2}`).trim(),
                  category: "site" as const,
                  name,
                  address: String(row["Address"] ?? "").trim() || undefined,
                  codeOrPhone: String(row["Phone Number"] ?? row["Phone"] ?? row["Mobile"] ?? "").trim() || undefined,
                  scheme: String(row["Scheme"] ?? "").trim() || undefined,
                  tapping: String(row["Tapping"] ?? "").trim() || undefined,
                  typeOfTapping: String(row["Type of Tapping"] ?? row["Tapping Type"] ?? "").trim() || undefined,
                  tapper: String(row["Tapper"] ?? "").trim() || undefined,
                  firstDayOfTapping: String(row["First Day of Tapping"] ?? row["First Day"] ?? "").trim() || undefined,
                  trees: !Number.isNaN(parsedTrees) ? parsedTrees : undefined,
                  tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
                  supervisor: String(row["Supervisor"] ?? "").trim() || undefined,
                  stateName: String(row["State"] ?? "").trim() || undefined,
                  districtName: String(row["District"] ?? "").trim() || undefined,
                  sectorName: String(row["Sector"] ?? "").trim() || undefined,
                  parentName: String(row["Area"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_site",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=Site`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseSiteCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_site",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Site tab not available yet"
    });
  }
});

// CSV parser for Type of Tapping page
function parseTypeOfTappingCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  if (rawHeaders.some(h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "no of trees" || h === "incentive" || h === "liters" || h === "drc%" || h === "drc" || h === "kg" || h === "dry rubber" || h === "tapping charges")) {
    return [];
  }
  const findCol = (candidates: string[], fallbackIdx: number) => {
    const idx = rawHeaders.findIndex(h => candidates.some(c => h === c || h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["type of tapping name", "type of tapping", "tapping type", "name"], 1);
  const idxExtra = findCol(["remarks", "remark", "description", "note"], 2);
  const idxCreated = findCol(["created"], 3);

  const records: Array<{
    id: string;
    category: "typeOfTapping";
    name: string;
    extraInfo?: string;
    createdAt: string;
  }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `type-of-tapping-sheet-row-${i + 1}`),
      category: "typeOfTapping",
      name,
      extraInfo: idxExtra >= 0 ? (cols[idxExtra] || "").trim() || undefined : undefined,
      createdAt: (idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString())
    });
  }
  return records.reverse();
}

// Endpoint to fetch Type of Tapping page from Google Sheet
app.get("/api/type-of-tapping-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=typeOfTapping`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Type of Tapping Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(row["Type of Tapping Name"] ?? row["Type of Tapping"] ?? row["Tapping Type"] ?? row["Name"] ?? "").trim();
                if (!name) return null;
                return {
                  id: String(row["ID"] || `type-of-tapping-sheet-row-${idx + 2}`).trim(),
                  category: "typeOfTapping" as const,
                  name,
                  extraInfo: String(row["Remarks"] ?? row["Remark"] ?? row["Description"] ?? "").trim() || undefined,
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_type_of_tapping",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Type of Tapping")}`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseTypeOfTappingCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_type_of_tapping",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Type of Tapping tab not available yet"
    });
  }
});

// CSV parser for Daily Tapping Entry page
function parseDailyTappingEntryCsvRows(csvContent: string) {
  const cleaned = cleanCsvText(csvContent);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const rawHeaders = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const looksLikeDailyTappingEntry =
    rawHeaders.some(h => h === "site / block name" || h === "site/block name" || h === "site//block" || h === "tapper name") &&
    rawHeaders.some(h => h.includes("latex") || h.includes("scrap") || h.includes("payout"));
  if (!looksLikeDailyTappingEntry) return [];

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = rawHeaders.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = rawHeaders.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxDate = findCol(["date"], 1);
  const idxSite = findCol(["site / block name", "site/block name", "site//block", "site"], 2);
  const idxTapper = findCol(["tapper name", "tapper"], 3);
  const idxTrees = findCol(["no. of trees", "no of trees", "trees"], 4);
  const idxLatex = findCol(["latex (kg)", "latex"], 5);
  const idxScrap = findCol(["scrap (kg)", "scrap"], 6);
  const idxSalary = findCol(["base salary", "salary"], 7);
  const idxIncentive = findCol(["incentive"], 8);
  const idxProductionIncentive = findCol(["production incentive"], -1);
  const idxBata = findCol(["bata"], -1);
  const idxGroupTappingIncentive = findCol(["group tapping incentive"], -1);
  const idxStandByTappingIncentive = findCol(["stand by tapping incentive", "standby tapping incentive"], -1);
  const idxTotalPayout = findCol(["total payout", "total"], 9);
  const idxTapping = findCol(["tapping"], 10);
  const idxTypeOfTapping = findCol(["type of tapping", "tapping type"], 11);
  const idxScheme = findCol(["scheme"], 12);
  const idxSupervisor = findCol(["supervisor"], 13);
  const idxState = findCol(["state"], 14);
  const idxDistrict = findCol(["district"], 15);
  const idxSector = findCol(["sector"], 16);
  const idxArea = findCol(["area"], 17);
  const idxAddress = findCol(["address"], 18);
  const idxPhone = findCol(["phone number", "phone", "mobile"], 19);
  const idxFirstDay = findCol(["first day of tapping", "first day"], 20);
  const idxCharge = findCol(["tapping charges per tree", "charges per tree"], 21);
  const idxRemark = findCol(["remark", "remarks"], 22);
  const idxCreated = findCol(["created at", "created"], 23);

  const cleanNum = (v: string) => {
    if (!v) return 0;
    const n = parseFloat(String(v).replace(/[^0-9.-]/g, ""));
    return Number.isNaN(n) ? 0 : n;
  };

  const records: Array<Record<string, any>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const siteBlock = idxSite >= 0 ? (cols[idxSite] || "").trim() : "";
    const tapper = idxTapper >= 0 ? (cols[idxTapper] || "").trim() : "";
    if (!siteBlock && !tapper) continue;

    const rawDate = idxDate >= 0 ? (cols[idxDate] || "").trim() : "";
    const isoDate = parseDateToIso(rawDate) || rawDate;
    const salary = idxSalary >= 0 ? cleanNum(cols[idxSalary] || "") : 0;
    const incentive = idxIncentive >= 0 ? cleanNum(cols[idxIncentive] || "") : 0;
    const productionIncentive = idxProductionIncentive >= 0 ? cleanNum(cols[idxProductionIncentive] || "") : 0;
    const bata = idxBata >= 0 ? cleanNum(cols[idxBata] || "") : 0;
    const groupTappingIncentive = idxGroupTappingIncentive >= 0 ? cleanNum(cols[idxGroupTappingIncentive] || "") : 0;
    const standByTappingIncentive = idxStandByTappingIncentive >= 0 ? cleanNum(cols[idxStandByTappingIncentive] || "") : 0;
    const rawCharge = idxCharge >= 0 ? (cols[idxCharge] || "").trim() : "";
    const parsedCharge = rawCharge ? Number(rawCharge) : NaN;

    records.push({
      id: idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `dte-sheet-row-${i + 1}`,
      date: rawDate,
      isoDate,
      siteBlock,
      tapper,
      noOfTrees: idxTrees >= 0 ? Math.round(cleanNum(cols[idxTrees] || "")) : 0,
      latex: idxLatex >= 0 ? cleanNum(cols[idxLatex] || "") : 0,
      scrap: idxScrap >= 0 ? cleanNum(cols[idxScrap] || "") : 0,
      salary,
      incentive,
      productionIncentive,
      bata,
      groupTappingIncentive,
      standByTappingIncentive,
      totalPayout:
        (idxTotalPayout >= 0 ? cleanNum(cols[idxTotalPayout] || "") : 0) ||
        salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive,
      tapping: idxTapping >= 0 ? (cols[idxTapping] || "").trim() : "",
      typeOfTapping: idxTypeOfTapping >= 0 ? (cols[idxTypeOfTapping] || "").trim() : "",
      scheme: idxScheme >= 0 ? (cols[idxScheme] || "").trim() : "",
      supervisor: idxSupervisor >= 0 ? (cols[idxSupervisor] || "").trim() : "",
      stateName: idxState >= 0 ? (cols[idxState] || "").trim() : "",
      district: idxDistrict >= 0 ? (cols[idxDistrict] || "").trim() : "",
      sectorName: idxSector >= 0 ? (cols[idxSector] || "").trim() : "",
      area: idxArea >= 0 ? (cols[idxArea] || "").trim() : "",
      address: idxAddress >= 0 ? (cols[idxAddress] || "").trim() : "",
      phoneNumber: idxPhone >= 0 ? (cols[idxPhone] || "").trim() : "",
      firstDayOfTapping: idxFirstDay >= 0 ? (cols[idxFirstDay] || "").trim() : "",
      tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
      remark: idxRemark >= 0 ? (cols[idxRemark] || "").trim() : "",
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString()
    });
  }
  return records.reverse();
}

// Endpoint to fetch Daily Tapping Entry page from Google Sheet
app.get("/api/daily-tapping-entry-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=dailyTappingEntry`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Site / Block Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const siteBlock = String(row["Site / Block Name"] ?? row["Site/Block Name"] ?? row["Site//Block"] ?? row["Site"] ?? "").trim();
                const tapper = String(row["Tapper Name"] ?? row["Tapper"] ?? "").trim();
                if (!siteBlock && !tapper) return null;
                const rawDate = String(row["Date"] ?? "").trim();
                const isoDate = parseDateToIso(rawDate) || rawDate;
                const salary = Number(row["Base Salary"] ?? row["Salary"] ?? 0) || 0;
                const incentive = Number(row["Incentive"] ?? 0) || 0;
                const productionIncentive = Number(row["Production Incentive"] ?? 0) || 0;
                const bata = Number(row["Bata"] ?? 0) || 0;
                const groupTappingIncentive = Number(row["Group Tapping Incentive"] ?? 0) || 0;
                const standByTappingIncentive = Number(row["Stand By Tapping Incentive"] ?? row["Standby Tapping Incentive"] ?? 0) || 0;
                const rawCharge = String(row["Tapping Charges Per Tree"] ?? row["Charges Per Tree"] ?? "").trim();
                const parsedCharge = rawCharge ? Number(rawCharge) : NaN;
                return {
                  id: String(row["ID"] || `dte-sheet-row-${idx + 2}`).trim(),
                  date: rawDate,
                  isoDate,
                  siteBlock,
                  tapper,
                  noOfTrees: Math.round(Number(row["No. of Trees"] ?? row["No of Trees"] ?? row["Trees"] ?? 0) || 0),
                  latex: Number(row["Latex (Kg)"] ?? row["Latex"] ?? 0) || 0,
                  scrap: Number(row["Scrap (Kg)"] ?? row["Scrap"] ?? 0) || 0,
                  salary,
                  incentive,
                  productionIncentive,
                  bata,
                  groupTappingIncentive,
                  standByTappingIncentive,
                  totalPayout:
                    Number(row["Total Payout"] ?? row["Total"] ?? 0) ||
                    salary + incentive + productionIncentive + bata + groupTappingIncentive + standByTappingIncentive,
                  tapping: String(row["Tapping"] ?? "").trim(),
                  typeOfTapping: String(row["Type of Tapping"] ?? row["Tapping Type"] ?? "").trim(),
                  scheme: String(row["Scheme"] ?? "").trim(),
                  supervisor: String(row["Supervisor"] ?? "").trim(),
                  stateName: String(row["State"] ?? "").trim(),
                  district: String(row["District"] ?? "").trim(),
                  sectorName: String(row["Sector"] ?? "").trim(),
                  area: String(row["Area"] ?? "").trim(),
                  address: String(row["Address"] ?? "").trim(),
                  phoneNumber: String(row["Phone Number"] ?? row["Phone"] ?? row["Mobile"] ?? "").trim(),
                  firstDayOfTapping: String(row["First Day of Tapping"] ?? row["First Day"] ?? "").trim(),
                  tappingChargePerTree: !Number.isNaN(parsedCharge) ? parsedCharge : undefined,
                  remark: String(row["Remark"] ?? row["Remarks"] ?? "").trim(),
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_daily_tapping_entry",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Daily Tapping Entry")}`;

  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseDailyTappingEntryCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_daily_tapping_entry",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Daily Tapping Entry tab not available yet"
    });
  }
});

function parseLatexPurchaseCsvRows(csvText: string) {
  const cleaned = cleanCsvText(csvText);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const looksLikeLatexPurchase =
    headers.some(h => h.includes("site")) &&
    headers.some(h => h.includes("wet") || h.includes("drc") || h.includes("dry"));
  if (!looksLikeLatexPurchase) return [];

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxDate = findCol(["date"], 1);
  const idxSite = findCol(["site / supplier", "site/supplier", "site"], 2);
  const idxBarrels = findCol(["no. of barrels", "barrels", "no of barrels"], 3);
  const idxWet = findCol(["wet weight (kg)", "wet weight", "wet"], 4);
  const idxDrc = findCol(["drc (%)", "drc"], 5);
  const idxDry = findCol(["dry weight (kg)", "dry weight", "dry"], 6);
  const idxRate = findCol(["rate (inr/kg)", "rate"], 7);
  const idxAmount = findCol(["total amount (inr)", "total amount", "amount"], 8);
  const idxAddBal = findCol(["add balance stock (kg)", "add balance stock", "added balance"], 9);
  const idxSiteBal = findCol(["site balance stock (kg)", "site balance stock", "balance stock"], 10);
  const idxRemarks = findCol(["remarks", "remark", "note"], 11);
  const idxCreated = findCol(["created at", "created"], 12);

  const records: any[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const site = (cols[idxSite] || "").trim();
    const rawDate = (cols[idxDate] || "").trim();
    if (!site && !rawDate) continue;
    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: (cols[idxId] || `lp-sheet-row-${i + 1}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBarrels: Number(cols[idxBarrels]) || 0,
      wetWeight: Number(cols[idxWet]) || 0,
      drc: Number(cols[idxDrc]) || 0,
      dryWeight: Number(cols[idxDry]) || 0,
      rate: Number(cols[idxRate]) || 0,
      amount: Number(cols[idxAmount]) || 0,
      addedBalanceStock: idxAddBal >= 0 ? Number(cols[idxAddBal]) || 0 : 0,
      siteBalanceStock: idxSiteBal >= 0 ? Number(cols[idxSiteBal]) || 0 : 0,
      remarks: idxRemarks >= 0 ? (cols[idxRemarks] || "").trim() : "",
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString()
    });
  }
  return records.reverse();
}

function parseScrapPurchaseCsvRows(csvText: string) {
  const cleaned = cleanCsvText(csvText);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const looksLikeScrapPurchase =
    headers.some(h => h.includes("site")) &&
    headers.some(h => h.includes("scrap"));
  if (!looksLikeScrapPurchase) return [];

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxDate = findCol(["date"], 1);
  const idxSite = findCol(["site / supplier", "site/supplier", "site"], 2);
  const idxBags = findCol(["no. of bags", "bags", "lots"], 3);
  const idxWeight = findCol(["scrap weight (kg)", "scrap weight", "weight"], 4);
  const idxRate = findCol(["rate (inr/kg)", "rate"], 5);
  const idxAmount = findCol(["total amount (inr)", "total amount", "amount"], 6);
  const idxAddBal = findCol(["add balance stock (kg)", "add balance stock", "added balance"], 7);
  const idxSiteBal = findCol(["site balance stock (kg)", "site balance stock", "balance stock"], 8);
  const idxRemarks = findCol(["remarks", "remark", "note"], 9);
  const idxCreated = findCol(["created at", "created"], 10);

  const records: any[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const site = (cols[idxSite] || "").trim();
    const rawDate = (cols[idxDate] || "").trim();
    if (!site && !rawDate) continue;
    const isoDate = parseDateToIso(rawDate) || rawDate;
    records.push({
      id: (cols[idxId] || `sp-sheet-row-${i + 1}`).trim(),
      date: rawDate,
      isoDate,
      site,
      noOfBags: Number(cols[idxBags]) || 0,
      scrapWeight: Number(cols[idxWeight]) || 0,
      rate: Number(cols[idxRate]) || 0,
      amount: Number(cols[idxAmount]) || 0,
      addedBalanceStock: idxAddBal >= 0 ? Number(cols[idxAddBal]) || 0 : 0,
      siteBalanceStock: idxSiteBal >= 0 ? Number(cols[idxSiteBal]) || 0 : 0,
      remarks: idxRemarks >= 0 ? (cols[idxRemarks] || "").trim() : "",
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString()
    });
  }
  return records.reverse();
}

app.get("/api/latex-purchase-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=latexPurchase`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Wet Weight (Kg)");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const site = String(row["Site / Supplier"] ?? row["Site/Supplier"] ?? row["Site"] ?? "").trim();
                const rawDate = String(row["Date"] ?? "").trim();
                if (!site && !rawDate) return null;
                return {
                  id: String(row["ID"] || `lp-sheet-row-${idx + 2}`).trim(),
                  date: rawDate,
                  isoDate: parseDateToIso(rawDate) || rawDate,
                  site,
                  noOfBarrels: Number(row["No. of Barrels"] ?? row["Barrels"] ?? 0) || 0,
                  wetWeight: Number(row["Wet Weight (Kg)"] ?? row["Wet Weight"] ?? 0) || 0,
                  drc: Number(row["DRC (%)"] ?? row["DRC"] ?? 0) || 0,
                  dryWeight: Number(row["Dry Weight (Kg)"] ?? row["Dry Weight"] ?? 0) || 0,
                  rate: Number(row["Rate (INR/Kg)"] ?? row["Rate"] ?? 0) || 0,
                  amount: Number(row["Total Amount (INR)"] ?? row["Total Amount"] ?? row["Amount"] ?? 0) || 0,
                  addedBalanceStock: Number(row["Add Balance Stock (Kg)"] ?? row["Add Balance Stock"] ?? 0) || 0,
                  siteBalanceStock: Number(row["Site Balance Stock (Kg)"] ?? row["Site Balance Stock"] ?? 0) || 0,
                  remarks: String(row["Remarks"] ?? row["Remark"] ?? "").trim(),
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_latex_purchase",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Latex Purchase")}`;
  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseLatexPurchaseCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_latex_purchase",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Latex Purchase tab not available yet"
    });
  }
});

app.get("/api/scrap-purchase-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=scrapPurchase`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Scrap Weight (Kg)");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const site = String(row["Site / Supplier"] ?? row["Site/Supplier"] ?? row["Site"] ?? "").trim();
                const rawDate = String(row["Date"] ?? "").trim();
                if (!site && !rawDate) return null;
                return {
                  id: String(row["ID"] || `sp-sheet-row-${idx + 2}`).trim(),
                  date: rawDate,
                  isoDate: parseDateToIso(rawDate) || rawDate,
                  site,
                  noOfBags: Number(row["No. of Bags"] ?? row["Bags"] ?? 0) || 0,
                  scrapWeight: Number(row["Scrap Weight (Kg)"] ?? row["Scrap Weight"] ?? 0) || 0,
                  rate: Number(row["Rate (INR/Kg)"] ?? row["Rate"] ?? 0) || 0,
                  amount: Number(row["Total Amount (INR)"] ?? row["Total Amount"] ?? row["Amount"] ?? 0) || 0,
                  addedBalanceStock: Number(row["Add Balance Stock (Kg)"] ?? row["Add Balance Stock"] ?? 0) || 0,
                  siteBalanceStock: Number(row["Site Balance Stock (Kg)"] ?? row["Site Balance Stock"] ?? 0) || 0,
                  remarks: String(row["Remarks"] ?? row["Remark"] ?? "").trim(),
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString()
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_scrap_purchase",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Scrap Purchase")}`;
  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseScrapPurchaseCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_scrap_purchase",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Scrap Purchase tab not available yet"
    });
  }
});

const OFFICE_ALLOWED_OFF_EXACT = [
  "allowed off days", "allowed off", "allowed off days / month", "allowed off / month",
  "paid off days", "paid off", "off days / month", "off days/month",
  "off / month", "off/month", "off days", "off day", "monthly off",
  "no. of off", "no of off", "no. of off days", "no of off days",
  "off limit", "allowed leave", "allowed leaves", "paid leave", "paid leaves",
  "leave allowed", "off"
];

const OFFICE_ALLOWED_OFF_CONTAINS = [
  "allowed off", "paid off", "off days", "off day", "off / month", "off/month",
  "monthly off", "no. of off", "no of off", "off limit", "allowed leave", "paid leave", "leave allowed"
];

function parseOfficeStaffCsvRows(csvText: string) {
  const cleaned = cleanCsvText(csvText);
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const looksLikeOtherSheet = headers.some(
    h => h === "latex" || h === "scrap" || h === "name of tapper" || h === "site//block" || h === "wet weight (kg)" || h === "scrap weight (kg)"
  );
  if (looksLikeOtherSheet) return [];
  const looksLikeOffice =
    headers.some(
      h =>
        h.includes("employee name") ||
        h.includes("staff name") ||
        h.includes("designation") ||
        h.includes("department") ||
        h.includes("joining date")
    ) ||
    (headers.some(h => h === "name" || h.includes("employee")) &&
      headers.some(h => h.includes("salary") || h.includes("wage")));
  if (!looksLikeOffice) return [];

  const findCol = (candidates: string[], fallbackIdx: number, exactOnly: string[] = []) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c) || exactOnly.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxName = findCol(["employee name", "staff name", "name"], 1);
  const idxRole = findCol(["role / designation", "designation", "role", "position"], 2);
  const idxDept = findCol(["department", "dept"], 3);
  const idxPhone = findCol(["phone number", "phone", "mobile", "contact"], 4);
  const idxEmail = findCol(["email", "e-mail"], 5);
  const idxAddress = findCol(["address"], 6);
  const idxJoiningDate = findCol(["joining date", "join date", "doj"], 7);
  const idxSalary = findCol(["salary", "total salary", "monthly salary", "basic salary", "gross salary", "wage", "pay"], 8);
  const idxStatus = findCol(["status"], 9);
  const idxRemarks = findCol(["remarks", "remark", "note", "notes"], 10);
  const idxCreated = findCol(["created at", "created"], 11);
  const idxUpdated = findCol(["updated at", "updated"], 12);
  const idxAllowedOff = findCol(OFFICE_ALLOWED_OFF_CONTAINS, -1, OFFICE_ALLOWED_OFF_EXACT);

  const records: any[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const name = idxName >= 0 ? (cols[idxName] || "").trim() : "";
    if (!name) continue;
    const rawJoining = idxJoiningDate >= 0 ? (cols[idxJoiningDate] || "").trim() : "";
    const joiningDate = rawJoining ? (parseDateToIso(rawJoining) || rawJoining) : "";
    const rawSalary = idxSalary >= 0 ? (cols[idxSalary] || "").replace(/[^0-9.-]/g, "") : "";
    const rawAllowedOff = idxAllowedOff >= 0 ? (cols[idxAllowedOff] || "").replace(/[^0-9.-]/g, "") : "";
    const parsedAllowedOff = rawAllowedOff ? parseFloat(rawAllowedOff) : NaN;
    const rawStatus = idxStatus >= 0 ? (cols[idxStatus] || "").trim().toLowerCase() : "";

    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `office-row-${i + 1}`),
      name,
      role: idxRole >= 0 ? (cols[idxRole] || "").trim() : "",
      department: idxDept >= 0 ? (cols[idxDept] || "").trim() : "",
      phone: idxPhone >= 0 ? (cols[idxPhone] || "").trim() : "",
      email: idxEmail >= 0 ? (cols[idxEmail] || "").trim() : "",
      address: idxAddress >= 0 ? (cols[idxAddress] || "").trim() : "",
      joiningDate,
      salary: parseFloat(rawSalary) || 0,
      ...(Number.isFinite(parsedAllowedOff) ? { allowedOffDays: Math.max(0, parsedAllowedOff) } : {}),
      status: rawStatus.includes("inactive") ? "Inactive" : "Active",
      remarks: idxRemarks >= 0 ? (cols[idxRemarks] || "").trim() : "",
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString(),
      updatedAt: idxUpdated >= 0 && cols[idxUpdated] ? cols[idxUpdated].trim() : undefined,
      source: "office"
    });
  }
  return records.reverse();
}

function pickOfficeRowField(row: Record<string, any>, candidates: string[], exactOnly: string[] = []): any {
  const keys = Object.keys(row || {});
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  for (const c of [...candidates, ...exactOnly]) {
    const cLower = c.toLowerCase();
    const exactKey = keys.find(k => norm(k) === cLower);
    if (exactKey !== undefined && row[exactKey] !== undefined && row[exactKey] !== null && String(row[exactKey]).trim() !== "") {
      return row[exactKey];
    }
  }
  for (const c of candidates) {
    const cLower = c.toLowerCase();
    const incKey = keys.find(k => norm(k).includes(cLower));
    if (incKey !== undefined && row[incKey] !== undefined && row[incKey] !== null && String(row[incKey]).trim() !== "") {
      return row[incKey];
    }
  }
  return "";
}

function parseOfficeSalaryValue(rawVal: any): number {
  if (typeof rawVal === "number") {
    return Number.isFinite(rawVal) ? rawVal : 0;
  }
  const cleaned = String(rawVal ?? "").replace(/[^0-9.-]/g, "");
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

app.get("/api/office-staff-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=office`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows) && scriptRes.data.rows.length > 0) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Employee Name");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const name = String(pickOfficeRowField(row, ["Employee Name", "Staff Name", "Name"])).trim();
                if (!name) return null;
                const rawJoining = String(pickOfficeRowField(row, ["Joining Date", "Join Date", "DOJ"])).trim();
                const rawStatus = String(pickOfficeRowField(row, ["Status"])).trim().toLowerCase();
                const rawSalary = pickOfficeRowField(row, ["Salary", "Total Salary", "Monthly Salary", "Basic Salary", "Gross Salary", "Wage", "Pay"]);
                const rawAllowedOff = String(pickOfficeRowField(row, OFFICE_ALLOWED_OFF_CONTAINS, OFFICE_ALLOWED_OFF_EXACT) || "").replace(/[^0-9.-]/g, "");
                const parsedAllowedOff = rawAllowedOff ? parseFloat(rawAllowedOff) : NaN;
                const rawId = String(pickOfficeRowField(row, ["ID"]) || `office-row-${idx + 2}`).trim();
                return {
                  id: rawId,
                  name,
                  role: String(pickOfficeRowField(row, ["Role / Designation", "Designation", "Role", "Position"])).trim(),
                  department: String(pickOfficeRowField(row, ["Department", "Dept"])).trim(),
                  phone: String(pickOfficeRowField(row, ["Phone Number", "Phone", "Mobile", "Contact"])).trim(),
                  email: String(pickOfficeRowField(row, ["Email", "E-mail"])).trim(),
                  address: String(pickOfficeRowField(row, ["Address"])).trim(),
                  joiningDate: rawJoining ? (parseDateToIso(rawJoining) || rawJoining) : "",
                  salary: parseOfficeSalaryValue(rawSalary),
                  ...(Number.isFinite(parsedAllowedOff) ? { allowedOffDays: Math.max(0, parsedAllowedOff) } : {}),
                  status: rawStatus.includes("inactive") ? "Inactive" : "Active",
                  remarks: String(pickOfficeRowField(row, ["Remarks", "Remark", "Note", "Notes"])).trim(),
                  createdAt: String(pickOfficeRowField(row, ["Created At", "Created"])).trim() || new Date().toISOString(),
                  updatedAt: String(pickOfficeRowField(row, ["Updated At", "Updated"])).trim() || undefined,
                  source: "office"
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            if (records.length > 0) {
              return res.json({
                success: true,
                source: "live_apps_script_office",
                totalCount: records.length,
                data: records,
                fetchedAt: new Date().toISOString()
              });
            }
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  for (const tabTitle of ["Office", "Office Staff"]) {
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabTitle)}`;
    try {
      const fetchRes = await fetch(gvizUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
      });
      if (!fetchRes.ok) continue;
      const csvText = await fetchRes.text();
      const records = parseOfficeStaffCsvRows(csvText);
      if (records.length > 0) {
        return res.json({
          success: true,
          source: "live_google_sheet_office",
          totalCount: records.length,
          data: records,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch {
      // Try next candidate tab title
    }
  }
  return res.json({ success: true, source: "none", totalCount: 0, data: [] });
});

function calcAttendanceWorkedMinutes(inTime: string, outTime: string): number {
  const parseM = (hhmm: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
  };
  const s = parseM(inTime);
  const e = parseM(outTime);
  if (s === null || e === null) return 0;
  return e >= s ? e - s : 24 * 60 - s + e;
}

function formatAttendanceDuration(totalMinutes: number): string {
  if (!totalMinutes || totalMinutes <= 0) return "—";
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  return `${hrs}h ${String(mins).padStart(2, "0")}m`;
}

function parseAttendanceRowsMatrix(rows: string[][]) {
  const attendanceRecords: any[] = [];
  const attendanceAdvances: any[] = [];
  const attendanceIncentives: any[] = [];
  const attendanceProfiles: Record<string, any> = {};

  if (!rows || rows.length < 2) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }

  const headers = (rows[0] || []).map(h => String(h || "").trim().toLowerCase());
  if (headers.some(h => h === "worker name" || h === "name of tapper" || h === "site//block")) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }
  const looksLikeAttendance =
    headers.some(h => h === "entry type" || h === "record type") &&
    headers.some(h => h === "employee name" || h === "staff name" || h === "in time");
  if (!looksLikeAttendance) {
    return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
  }

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxEntryType = findCol(["entry type", "record type", "type"], 1);
  const idxDate = findCol(["date"], 2);
  const idxMonth = findCol(["month"], 3);
  const idxEmpId = findCol(["employee id", "emp id"], 4);
  const idxEmpName = findCol(["employee name", "staff name", "name"], 5);
  const idxStatus = findCol(["status"], 6);
  const idxInTime = findCol(["in time", "in"], 7);
  const idxOutTime = findCol(["out time", "out"], 8);
  const idxWorkedMins = findCol(["worked minutes", "minutes"], 9);
  const idxAmount = findCol(["amount", "salary"], 11);
  const idxModeOrRole = findCol(["payment mode / role", "payment mode", "mode", "role"], 12);
  const idxAllowedOff = findCol(["allowed off days", "allowed off", "paid off"], 13);
  const idxRemarks = findCol(["remarks / reason", "remarks", "reason", "note"], 14);
  const idxUpdatedBy = findCol(["updated by", "created by"], 15);
  const idxCreated = findCol(["created at", "created"], 16);
  const idxUpdated = findCol(["updated at", "updated"], 17);

  const fmtDisp = (iso: string) => {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  };
  const normStatus = (raw: string) => {
    const s = raw.trim().toLowerCase();
    if (s === "half day" || s === "half-day" || s === "half") return "Half Day";
    if (s === "off" || s === "leave" || s === "week off") return "Off";
    if (s === "absent" || s === "ab") return "Absent";
    return "Present";
  };
  const normPayMode = (raw: string) => {
    const s = raw.trim().toLowerCase();
    if (s === "upi") return "UPI";
    if (s.includes("bank")) return "Bank Transfer";
    if (s.includes("deduct") || s.includes("salary")) return "Salary Deduction";
    return "Cash";
  };

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i] || [];
    const id = String(cols[idxId] || "").trim();
    const entryTypeRaw = String(cols[idxEntryType] || "").trim().toLowerCase();
    const empName = String(cols[idxEmpName] || "").trim();
    if (!empName && !id) continue;

    const rawDate = String(cols[idxDate] || "").trim();
    const isoDate = rawDate ? parseDateToIso(rawDate) || rawDate : "";
    const rawMonth = String(cols[idxMonth] || "").trim() || (isoDate ? isoDate.slice(0, 7) : "");
    const empId = String(cols[idxEmpId] || "").trim() || `staff-sheet-${empName.toLowerCase().replace(/\s+/g, "-")}`;
    const statusRaw = String(cols[idxStatus] || "").trim();
    const amountNum = parseFloat(String(cols[idxAmount] || "").replace(/[^0-9.-]/g, "")) || 0;
    const modeOrRole = String(cols[idxModeOrRole] || "").trim();
    const remarks = String(cols[idxRemarks] || "").trim();
    const updatedBy = String(cols[idxUpdatedBy] || "").trim();
    const createdAt = String(cols[idxCreated] || "").trim() || new Date().toISOString();
    const updatedAt = String(cols[idxUpdated] || "").trim() || createdAt;

    if (entryTypeRaw.includes("monthly payroll") || id.startsWith("pay-")) {
      continue;
    }

    if (entryTypeRaw.includes("advance") || id.startsWith("adv-")) {
      const isRepayment =
        entryTypeRaw.includes("repayment") || statusRaw.toLowerCase().includes("repayment");
      attendanceAdvances.push({
        id: id || `adv-att-row-${i + 1}`,
        date: fmtDisp(isoDate) || rawDate,
        isoDate,
        workerName: empName,
        site: "Office / Payroll",
        type: isRepayment ? "repayment" : "advance",
        amount: amountNum,
        paymentMode: normPayMode(modeOrRole),
        note: remarks,
        createdAt,
        updatedAt,
        source: "attendance"
      });
      continue;
    }

    if (entryTypeRaw.includes("incentive") || id.startsWith("inc-")) {
      attendanceIncentives.push({
        id: id || `inc-row-${i + 1}`,
        employeeId: empId,
        employeeName: empName,
        month: rawMonth || (isoDate ? isoDate.slice(0, 7) : ""),
        date: isoDate,
        amount: amountNum,
        reason: remarks || "Monthly Performance Incentive",
        createdAt,
        createdBy: updatedBy || undefined
      });
      continue;
    }

    if (entryTypeRaw.includes("profile") || id.startsWith("prof-")) {
      const [rolePart, deptPart] = modeOrRole.split("|").map(s => s.trim());
      const rawAllowed = String(cols[idxAllowedOff] || "").trim();
      const parsedAllowed = parseFloat(rawAllowed.replace(/[^0-9.-]/g, ""));
      const allowedOff = rawAllowed !== "" && Number.isFinite(parsedAllowed) ? Math.max(0, parsedAllowed) : 2;
      const rawAmount = String(cols[idxAmount] || "").trim();
      attendanceProfiles[empId] = {
        employeeId: empId,
        employeeName: empName,
        ...(rawAmount !== "" ? { monthlySalary: amountNum } : {}),
        allowedOffDays: allowedOff,
        role: rolePart || "",
        department: deptPart || "",
        status: statusRaw.toLowerCase().includes("inactive") ? "Inactive" : "Active",
        updatedAt
      };
      continue;
    }

    if (isoDate && empName) {
      const status = normStatus(statusRaw);
      const inTime = String(cols[idxInTime] || "").trim();
      const outTime = String(cols[idxOutTime] || "").trim();
      const rawWorked = parseFloat(String(cols[idxWorkedMins] || "").replace(/[^0-9.-]/g, ""));
      const workedMinutes = Number.isFinite(rawWorked)
        ? rawWorked
        : status === "Present" || status === "Half Day"
        ? calcAttendanceWorkedMinutes(inTime, outTime)
        : 0;
      attendanceRecords.push({
        id: id || `att-${isoDate}-${empId}`,
        employeeId: empId,
        employeeName: empName,
        date: isoDate,
        status,
        inTime,
        outTime,
        workedMinutes,
        remarks,
        updatedAt,
        updatedBy: updatedBy || undefined
      });
    }
  }

  return { attendanceRecords, attendanceAdvances, attendanceIncentives, attendanceProfiles };
}

function parseAttendanceCsvRows(csvText: string) {
  const withoutBom = (csvText || "").replace(/^\uFEFF/, "");
  const lines = withoutBom.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      attendanceRecords: [],
      attendanceAdvances: [],
      attendanceIncentives: [],
      attendanceProfiles: {}
    };
  }
  const matrix = lines.map(l => splitCsvLine(l));
  return parseAttendanceRowsMatrix(matrix);
}

app.get("/api/attendance-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=attendance`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Entry Type") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Employee Name");
          if (!isSheet4Fallback) {
            if (rows.length === 0) {
              return res.json({
                success: true,
                source: "live_apps_script_attendance",
                attendanceRecords: [],
                attendanceAdvances: [],
                attendanceIncentives: [],
                attendanceProfiles: {},
                fetchedAt: new Date().toISOString()
              });
            }
            const headers = Object.keys(rows[0]);
            const matrix: string[][] = [
              headers,
              ...rows.map(r => headers.map(h => String(r[h] ?? "")))
            ];
            const parsed = parseAttendanceRowsMatrix(matrix);
            return res.json({
              success: true,
              source: "live_apps_script_attendance",
              ...parsed,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  for (const tabTitle of ["Attendance", "Attendance & Payroll"]) {
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tabTitle)}`;
    try {
      const fetchRes = await fetch(gvizUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; Win64)" }
      });
      if (!fetchRes.ok) continue;
      const csvText = await fetchRes.text();
      const parsed = parseAttendanceCsvRows(csvText);
      const hasAny =
        parsed.attendanceRecords.length > 0 ||
        parsed.attendanceAdvances.length > 0 ||
        parsed.attendanceIncentives.length > 0 ||
        Object.keys(parsed.attendanceProfiles).length > 0;
      if (hasAny) {
        return res.json({
          success: true,
          source: "live_google_sheet_attendance",
          ...parsed,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch {
      // Try next candidate tab title
    }
  }

  return res.json({
    success: true,
    source: "none",
    attendanceRecords: [],
    attendanceAdvances: [],
    attendanceIncentives: [],
    attendanceProfiles: {}
  });
});

function parseTaskManagementCsvRows(csvText: string) {
  const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]).map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const looksLikeTaskManagement =
    headers.some(h => h === "task title" || h === "title") &&
    headers.some(h => h === "assigned to" || h === "priority" || h === "status");
  if (!looksLikeTaskManagement) return [];

  const findCol = (candidates: string[], fallbackIdx: number) => {
    const exact = headers.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    const inc = headers.findIndex(h => candidates.some(c => h.includes(c)));
    return inc >= 0 ? inc : fallbackIdx;
  };

  const idxId = findCol(["id"], 0);
  const idxTitle = findCol(["task title", "title", "task"], 1);
  const idxAssignee = findCol(["assigned to", "assignee", "employee name"], 2);
  const idxDueDate = findCol(["due date", "date"], 3);
  const idxPriority = findCol(["priority"], 4);
  const idxStatus = findCol(["status"], 5);
  const idxNotes = findCol(["instructions / notes", "instructions", "notes", "note"], 6);
  const idxReplyNote = findCol(["reply note", "reply", "replay note"], 7);
  const idxCreated = findCol(["created at", "created"], 8);
  const idxUpdated = findCol(["updated at", "updated"], 9);
  const idxSite = findCol(["place of work", "site // block", "site", "work place", "location"], -1);
  const idxSalary = findCol(["salary", "labour cost", "labor cost", "wages"], -1);
  const idxExpenses = findCol(["expenses", "expense", "other exp", "other expenses"], -1);

  const parseOptNum = (v: unknown): number | undefined => {
    const cleaned = String(v ?? "").replace(/[₹,\s]/g, "").trim();
    if (!cleaned) return undefined;
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? num : undefined;
  };

  const normPriority = (val: string) => {
    const s = val.trim().toLowerCase();
    if (s === "urgent") return "Urgent";
    if (s === "high") return "High";
    if (s === "low") return "Low";
    return "Medium";
  };

  const normStatus = (val: string) => {
    const s = val.trim().toLowerCase();
    if (s === "completed" || s === "done") return "Completed";
    if (s === "in progress" || s === "progress") return "In Progress";
    return "Pending";
  };

  const records: any[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length === 0 || (cols.length === 1 && !cols[0])) continue;
    const title = idxTitle >= 0 ? (cols[idxTitle] || "").trim() : "";
    if (!title) continue;
    const rawDue = idxDueDate >= 0 ? (cols[idxDueDate] || "").trim() : "";
    const dueDate = rawDue ? (parseDateToIso(rawDue) || rawDue) : "";
    const site = idxSite >= 0 ? (cols[idxSite] || "").trim() : "";
    const salary = idxSalary >= 0 ? parseOptNum(cols[idxSalary]) : undefined;
    const expenses = idxExpenses >= 0 ? parseOptNum(cols[idxExpenses]) : undefined;

    records.push({
      id: (idxId >= 0 && cols[idxId] ? cols[idxId].trim() : `task-sheet-row-${i + 1}`),
      title,
      ...(site ? { site } : {}),
      assignee: (idxAssignee >= 0 && cols[idxAssignee] ? cols[idxAssignee].trim() : "") || "Unassigned",
      dueDate,
      priority: normPriority(idxPriority >= 0 ? (cols[idxPriority] || "") : ""),
      status: normStatus(idxStatus >= 0 ? (cols[idxStatus] || "") : ""),
      ...(salary !== undefined ? { salary } : {}),
      ...(expenses !== undefined ? { expenses } : {}),
      notes: idxNotes >= 0 ? (cols[idxNotes] || "").trim() : "",
      replyNote: idxReplyNote >= 0 ? (cols[idxReplyNote] || "").trim() : "",
      createdAt: idxCreated >= 0 && cols[idxCreated] ? cols[idxCreated].trim() : new Date().toISOString(),
      updatedAt: idxUpdated >= 0 && cols[idxUpdated] ? cols[idxUpdated].trim() : undefined
    });
  }
  return records.reverse();
}

app.get("/api/task-management-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=taskManagement`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Task Title");
          if (!isSheet4Fallback) {
            const records = rows
              .map((row, idx) => {
                const title = String(row["Task Title"] ?? row["Title"] ?? row["Task"] ?? "").trim();
                if (!title) return null;
                const rawDue = String(row["Due Date"] ?? row["Date"] ?? "").trim();
                const prioRaw = String(row["Priority"] ?? "").trim().toLowerCase();
                const statusRaw = String(row["Status"] ?? "").trim().toLowerCase();
                const parseOptNum = (v: unknown): number | undefined => {
                  const cleaned = String(v ?? "").replace(/[₹,\s]/g, "").trim();
                  if (!cleaned) return undefined;
                  const num = Number(cleaned);
                  return Number.isFinite(num) && num >= 0 ? num : undefined;
                };
                const site = String(row["Place of Work"] ?? row["Site // Block"] ?? row["Site"] ?? row["Location"] ?? "").trim();
                const salary = parseOptNum(row["Salary"] ?? row["Labour Cost"] ?? row["Labor Cost"] ?? row["Wages"]);
                const expenses = parseOptNum(row["Expenses"] ?? row["Expense"] ?? row["Other Exp"] ?? row["Other Expenses"]);
                return {
                  id: String(row["ID"] || `task-sheet-row-${idx + 2}`).trim(),
                  title,
                  ...(site ? { site } : {}),
                  assignee: String(row["Assigned To"] ?? row["Assignee"] ?? "").trim() || "Unassigned",
                  dueDate: rawDue ? (parseDateToIso(rawDue) || rawDue) : "",
                  priority: prioRaw === "urgent" ? "Urgent" : prioRaw === "high" ? "High" : prioRaw === "low" ? "Low" : "Medium",
                  status: statusRaw === "completed" || statusRaw === "done" ? "Completed" : statusRaw === "in progress" ? "In Progress" : "Pending",
                  ...(salary !== undefined ? { salary } : {}),
                  ...(expenses !== undefined ? { expenses } : {}),
                  notes: String(row["Instructions / Notes"] ?? row["Instructions"] ?? row["Notes"] ?? "").trim(),
                  replyNote: String(row["Reply Note"] ?? row["Reply"] ?? "").trim(),
                  createdAt: String(row["Created At"] ?? row["Created"] ?? "").trim() || new Date().toISOString(),
                  updatedAt: String(row["Updated At"] ?? row["Updated"] ?? "").trim() || undefined
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_task_management",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Task Management")}`;
  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
    });
    if (!fetchRes.ok) {
      return res.json({ success: true, source: "none", totalCount: 0, data: [] });
    }
    const csvText = await fetchRes.text();
    const records = parseTaskManagementCsvRows(csvText);
    return res.json({
      success: true,
      source: "live_google_sheet_task_management",
      totalCount: records.length,
      data: records,
      fetchedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.json({
      success: true,
      source: "none",
      totalCount: 0,
      data: [],
      notice: err?.message || "Task Management tab not available yet"
    });
  }
});

function parseJobSheetCsvRows(csvContent: string): { jobTypes: string[]; materials: any[] } {
  const withoutBom = (csvContent || "").replace(/^\uFEFF/, "");
  if (!withoutBom.trim()) return { jobTypes: [], materials: [] };

  const lines = withoutBom.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return { jobTypes: [], materials: [] };

  const firstCols = splitCsvLine(lines[0]).map(c => c.trim().toLowerCase());
  if (firstCols.some(h => h === "name of tapper" || h === "site//block" || h === "latex" || h === "scrap")) {
    return { jobTypes: [], materials: [] };
  }

  const c0 = firstCols[0] || "";
  const c1 = firstCols[1] || "";
  const c2 = firstCols[2] || "";
  const c3 = firstCols[3] || "";
  const hasHeader =
    c0 === "id" ||
    c1 === "job type" ||
    c1 === "job" ||
    c2 === "entry type" ||
    c3 === "material name" ||
    c3 === "material";

  const startIdx = hasHeader ? 1 : 0;
  let colId = 0;
  let colJobType = 1; // Column B
  let colMaterialName = 3; // Column D
  let colUnit = 5;
  let colRate = 6;
  let colCreatedAt = 7;

  if (hasHeader) {
    const foundId = firstCols.findIndex(h => h === "id");
    const foundJob = firstCols.findIndex(h => h === "job type" || h === "job" || h.includes("job type"));
    const foundMat = firstCols.findIndex(h => h === "material name" || h === "material" || h.includes("material"));
    const foundUnit = firstCols.findIndex(h => h === "unit");
    const foundRate = firstCols.findIndex(h => h.includes("rate") || h.includes("cost"));
    const foundCreated = firstCols.findIndex(h => h.includes("created"));
    if (foundId >= 0) colId = foundId;
    if (foundJob >= 0) colJobType = foundJob;
    if (foundMat >= 0) colMaterialName = foundMat;
    if (foundUnit >= 0) colUnit = foundUnit;
    if (foundRate >= 0) colRate = foundRate;
    if (foundCreated >= 0) colCreatedAt = foundCreated;
  }

  const jobTypeMap = new Map<string, string>();
  const materialMap = new Map<string, any>();

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const jobVal = String(cols[colJobType] ?? "").trim();
    if (jobVal && jobVal.toLowerCase() !== "job type") {
      if (!jobTypeMap.has(jobVal.toLowerCase())) {
        jobTypeMap.set(jobVal.toLowerCase(), jobVal);
      }
    }

    const matVal = String(cols[colMaterialName] ?? "").trim();
    if (matVal && matVal.toLowerCase() !== "material name") {
      const key = matVal.toLowerCase();
      if (!materialMap.has(key)) {
        const rawRate = String(cols[colRate] ?? "").replace(/[^0-9.-]/g, "");
        const unitCost = parseFloat(rawRate) || 0;
        const idVal = String(cols[colId] ?? "").trim() || `job-mat-row-${i + 1}`;
        materialMap.set(key, {
          id: idVal,
          name: matVal,
          category: "",
          unit: String(cols[colUnit] ?? "").trim() || "Kg",
          stockQty: 0,
          reorderLevel: 5,
          unitCost,
          supplier: "",
          notes: "Loaded from job sheet",
          createdAt: String(cols[colCreatedAt] ?? "").trim() || new Date().toISOString()
        });
      }
    }
  }

  return {
    jobTypes: Array.from(jobTypeMap.values()),
    materials: Array.from(materialMap.values()).reverse()
  };
}

app.get("/api/job-sheet-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=job`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Job Type") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Material Name");
          if (!isSheet4Fallback) {
            const jobTypeMap = new Map<string, string>();
            const materialMap = new Map<string, any>();
            rows.forEach((row, idx) => {
              const jt = String(row["Job Type"] ?? row["Job"] ?? "").trim();
              if (jt && !jobTypeMap.has(jt.toLowerCase())) {
                jobTypeMap.set(jt.toLowerCase(), jt);
              }
              const mat = String(row["Material Name"] ?? row["Material"] ?? "").trim();
              if (mat && !materialMap.has(mat.toLowerCase())) {
                const rawRate = String(row["Rate / Unit"] ?? row["Unit Cost"] ?? "0").replace(/[^0-9.-]/g, "");
                materialMap.set(mat.toLowerCase(), {
                  id: String(row["ID"] || `job-mat-row-${idx + 2}`).trim(),
                  name: mat,
                  category: "",
                  unit: String(row["Unit"] ?? "Kg").trim() || "Kg",
                  stockQty: 0,
                  reorderLevel: 5,
                  unitCost: parseFloat(rawRate) || 0,
                  supplier: "",
                  notes: "Loaded from job sheet",
                  createdAt: String(row["Created At"] ?? "").trim() || new Date().toISOString()
                });
              }
            });
            return res.json({
              success: true,
              source: "live_apps_script_job",
              data: {
                jobTypes: Array.from(jobTypeMap.values()),
                materials: Array.from(materialMap.values()).reverse()
              },
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to CSV export below
    }
  }

  const urls = [
    ...(sheetId === DEFAULT_SPREADSHEET_ID
      ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=164186319`]
      : []),
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("job")}`
  ];

  for (const url of urls) {
    try {
      const fetchRes = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; Win64) AppleWebKit/537.36" }
      });
      if (!fetchRes.ok) continue;
      const csvText = await fetchRes.text();
      const parsed = parseJobSheetCsvRows(csvText);
      if (parsed.jobTypes.length > 0 || parsed.materials.length > 0) {
        return res.json({
          success: true,
          source: "live_google_sheet_job",
          data: parsed,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch {
      // try next URL
    }
  }

  return res.json({
    success: true,
    source: "none",
    data: { jobTypes: [], materials: [] },
    fetchedAt: new Date().toISOString()
  });
});

function parseTaskTitlesCsvRows(csvContent: string): string[] {
  const withoutBom = (csvContent || "").replace(/^\uFEFF/, "");
  if (!withoutBom.trim()) return [];

  const lines = withoutBom.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map(c => c.trim().toLowerCase());
  if (
    firstCols.some(
      h =>
        h === "worker name" ||
        h === "name of tapper" ||
        h === "site//block" ||
        h === "latex" ||
        h === "scrap" ||
        h === "assigned to" ||
        h === "reply note"
    )
  ) {
    return [];
  }

  const hasHeader = firstCols.some(
    h => h === "task title" || h === "title" || h === "task name" || h.includes("task title")
  );
  const startIdx = hasHeader ? 1 : 0;

  let colTitle = 1;
  if (hasHeader) {
    const found = firstCols.findIndex(
      h => h === "task title" || h === "title" || h === "task name" || h.includes("task title")
    );
    if (found >= 0) colTitle = found;
  } else if (firstCols.length === 1) {
    colTitle = 0;
  }

  const map = new Map<string, string>();
  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const val = String(cols[colTitle] ?? "").trim();
    if (!val) continue;
    const lower = val.toLowerCase();
    if (lower === "task title" || lower === "title" || lower === "task name") continue;
    if (!map.has(lower)) {
      map.set(lower, val);
    }
  }
  return Array.from(map.values());
}

app.get("/api/task-titles-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=taskTitle`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isFallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Task Title");
          if (!isFallback) {
            const map = new Map<string, string>();
            rows.forEach(row => {
              const title = String(row["Task Title"] ?? row["Title"] ?? row["Task Name"] ?? "").trim();
              if (title && !map.has(title.toLowerCase())) {
                map.set(title.toLowerCase(), title);
              }
            });
            return res.json({
              success: true,
              source: "live_apps_script_task_titles",
              data: Array.from(map.values()),
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to GViz CSV below
    }
  }

  const gvizUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("Task Titles")}`;
  try {
    const fetchRes = await fetch(gvizUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; Win64) AppleWebKit/537.36" }
    });
    if (fetchRes.ok) {
      const csvText = await fetchRes.text();
      const parsed = parseTaskTitlesCsvRows(csvText);
      if (parsed.length > 0) {
        return res.json({
          success: true,
          source: "live_google_sheet_task_titles",
          data: parsed,
          fetchedAt: new Date().toISOString()
        });
      }
    }
  } catch {
    // Fall through to empty response
  }

  return res.json({
    success: true,
    source: "none",
    data: [],
    fetchedAt: new Date().toISOString()
  });
});

function parseMaterialsCsvRows(csvContent: string): any[] {
  const withoutBom = (csvContent || "").replace(/^\uFEFF/, "");
  if (!withoutBom.trim()) return [];

  const lines = withoutBom.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map(c => c.trim().toLowerCase());
  if (firstCols.some(h => h === "name of tapper" || h === "site//block" || h === "latex" || h === "scrap")) {
    return [];
  }

  const hasHeader = firstCols.some(
    h =>
      h === "id" ||
      h === "material name" ||
      h === "material" ||
      h === "name" ||
      h === "unit" ||
      h.includes("rate") ||
      h.includes("stock")
  );

  const startIdx = hasHeader ? 1 : 0;
  let colId = 0;
  let colName = 1;
  let colUnit = 2;
  let colStock = 3;
  let colReorder = 4;
  let colRate = 5;
  let colSupplier = 6;
  let colNotes = 7;
  let colCreated = 8;
  let colUpdated = 9;

  if (hasHeader) {
    const findCol = (candidates: string[], fallbackIdx: number) => {
      const idx = firstCols.findIndex(h => candidates.some(c => h === c || h.includes(c)));
      return idx >= 0 ? idx : fallbackIdx;
    };
    colId = findCol(["id"], 0);
    colName = findCol(["material name", "material", "name"], 1);
    colUnit = findCol(["unit"], 2);
    colStock = findCol(["current stock", "stock qty", "stock"], 3);
    colReorder = findCol(["reorder level", "reorder"], 4);
    colRate = findCol(["rate / unit", "unit cost", "rate", "cost"], 5);
    colSupplier = findCol(["supplier", "vendor"], 6);
    colNotes = findCol(["notes", "remark"], 7);
    colCreated = findCol(["created at", "created"], 8);
    colUpdated = findCol(["updated at", "updated"], 9);
  }

  const toNum = (val: unknown) => {
    const clean = String(val ?? "").replace(/[^0-9.-]/g, "");
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const materialMap = new Map<string, any>();
  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    let name = String(cols[colName] ?? "").trim();
    if (!name && !hasHeader && cols.length === 1) {
      name = String(cols[0] ?? "").trim();
    }
    if (!name || name.toLowerCase() === "material name") continue;
    const key = name.toLowerCase();
    if (materialMap.has(key)) continue;

    materialMap.set(key, {
      id: String(cols[colId] ?? "").trim() || `mat-sheet-row-${i + 1}`,
      name,
      category: "",
      unit: String(cols[colUnit] ?? "").trim() || "Kg",
      stockQty: toNum(cols[colStock]),
      reorderLevel: cols[colReorder] !== undefined && String(cols[colReorder]).trim() !== "" ? toNum(cols[colReorder]) : 5,
      unitCost: toNum(cols[colRate]),
      supplier: String(cols[colSupplier] ?? "").trim(),
      notes: String(cols[colNotes] ?? "").trim() || "Loaded from MATERIALS sheet",
      createdAt: String(cols[colCreated] ?? "").trim() || new Date().toISOString(),
      updatedAt: String(cols[colUpdated] ?? "").trim() || undefined
    });
  }

  return Array.from(materialMap.values()).reverse();
}

app.get("/api/materials-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=materials`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const isSheet4Fallback =
            rows.length > 0 &&
            Object.prototype.hasOwnProperty.call(rows[0], "Worker Name") &&
            !Object.prototype.hasOwnProperty.call(rows[0], "Material Name");
          if (!isSheet4Fallback) {
            const materialMap = new Map<string, any>();
            rows.forEach((row, idx) => {
              const name = String(row["Material Name"] ?? row["Material"] ?? row["Name"] ?? "").trim();
              if (!name || materialMap.has(name.toLowerCase())) return;
              const toNum = (v: unknown) => {
                const n = parseFloat(String(v ?? "0").replace(/[^0-9.-]/g, ""));
                return Number.isNaN(n) ? 0 : n;
              };
              materialMap.set(name.toLowerCase(), {
                id: String(row["ID"] || `mat-sheet-row-${idx + 2}`).trim(),
                name,
                category: "",
                unit: String(row["Unit"] ?? "Kg").trim() || "Kg",
                stockQty: toNum(row["Current Stock"] ?? row["Stock Qty"] ?? 0),
                reorderLevel: toNum(row["Reorder Level"] ?? 5),
                unitCost: toNum(row["Rate / Unit"] ?? row["Unit Cost"] ?? 0),
                supplier: String(row["Supplier"] ?? "").trim(),
                notes: String(row["Notes"] ?? "Loaded from MATERIALS sheet").trim(),
                createdAt: String(row["Created At"] ?? "").trim() || new Date().toISOString(),
                updatedAt: String(row["Updated At"] ?? "").trim() || undefined
              });
            });
            return res.json({
              success: true,
              source: "live_apps_script_materials",
              totalCount: materialMap.size,
              data: Array.from(materialMap.values()).reverse(),
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to CSV export below
    }
  }

  const urls = [
    ...(sheetId === DEFAULT_SPREADSHEET_ID
      ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=1627574466`]
      : []),
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("MATERIALS")}`
  ];

  for (const url of urls) {
    try {
      const fetchRes = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; Win64) AppleWebKit/537.36" }
      });
      if (!fetchRes.ok) continue;
      const csvText = await fetchRes.text();
      const parsed = parseMaterialsCsvRows(csvText);
      if (parsed.length > 0) {
        return res.json({
          success: true,
          source: "live_google_sheet_materials",
          totalCount: parsed.length,
          data: parsed,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch {
      // try next URL
    }
  }

  return res.json({
    success: true,
    source: "none",
    totalCount: 0,
    data: [],
    fetchedAt: new Date().toISOString()
  });
});

function parseJobWorkPageCsvRows(csvContent: string): any[] {
  const withoutBom = (csvContent || "").replace(/^\uFEFF/, "");
  if (!withoutBom.trim()) return [];

  const lines = withoutBom.split(/\r?\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) return [];

  const firstCols = splitCsvLine(lines[0]).map(c => c.trim().toLowerCase());
  if (firstCols.some(h => h === "name of tapper" || h === "site//block" || h === "latex" || h === "scrap")) {
    return [];
  }

  const hasHeader =
    firstCols.some(h => h === "date" || h === "id" || h === "sl no" || h === "job id") &&
    (firstCols.some(h => h.includes("job type") || h === "job" || h.includes("work type")) ||
      firstCols.some(h => h.includes("site") || h.includes("block")) ||
      firstCols.some(h => h.includes("worker") || h.includes("contractor") || h.includes("employe")));
  if (!hasHeader) return [];

  const findCol = (candidates: string[]) => {
    const exact = firstCols.findIndex(h => candidates.some(c => h === c));
    if (exact >= 0) return exact;
    return firstCols.findIndex(h => candidates.some(c => h.includes(c)));
  };

  const colId = findCol(["id", "job id", "sl no"]);
  const colDate = findCol(["date"]);
  const colSite = findCol(["site // block", "site / block", "site/block", "site", "block", "location"]);
  const colJobType = findCol(["job type", "job", "work type"]);
  const colWorker = findCol(["worker / contractor", "worker", "contractor", "employee name", "employe name"]);
  const colMon = findCol(["monitoring staff", "monitoring"]);
  const colAcc = findCol(["accounting staff", "accounting", "accountant"]);
  const colMatName = findCol(["material name", "material used", "material"]);
  const colMatQty = findCol(["material qty", "quantity", "qty"]);
  const colMatCost = findCol(["material cost (inr)", "material cost", "mat cost"]);
  const colUnitsDone = findCol(["units done", "no of trees", "trees done"]);
  const colUnitType = findCol(["unit"]);
  const colRate = findCol(["rate / unit", "rate/unit", "rate"]);
  const colLabor = findCol(["labour (inr)", "labor (inr)", "labor cost", "labour", "salary", "salaries", "wages"]);
  const colOther = findCol(["other (inr)", "other exp", "other"]);
  const colTotal = findCol(["total expense (inr)", "total amount", "total"]);
  const colStatus = findCol(["status"]);
  const colRemarks = findCol(["remarks", "remark", "notes"]);

  const cell = (cols: string[], idx: number) => (idx >= 0 ? String(cols[idx] ?? "").trim() : "");
  const toNum = (val: unknown) => {
    const clean = String(val ?? "").replace(/[^0-9.-]/g, "");
    const n = parseFloat(clean);
    return Number.isNaN(n) ? 0 : n;
  };

  const records: any[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const site = cell(cols, colSite);
    const jobType = cell(cols, colJobType);
    const worker = cell(cols, colWorker);
    const rawDate = cell(cols, colDate);
    if (!site && !jobType && !worker) continue;

    const isoDate = parseDateToIso(rawDate) || rawDate;
    const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? formatIsoDisplayDash(isoDate) : rawDate || isoDate;
    const unitsDone = colUnitsDone >= 0 ? toNum(cols[colUnitsDone]) : 0;
    const laborCost = colLabor >= 0 ? toNum(cols[colLabor]) : 0;
    const materialCost = colMatCost >= 0 ? toNum(cols[colMatCost]) : 0;
    const otherExp = colOther >= 0 ? toNum(cols[colOther]) : 0;
    let totalAmount = colTotal >= 0 ? toNum(cols[colTotal]) : 0;
    if (totalAmount === 0) totalAmount = Math.round((laborCost + materialCost + otherExp) * 100) / 100;
    let ratePerUnit = colRate >= 0 ? toNum(cols[colRate]) : 0;
    if (ratePerUnit === 0 && unitsDone > 0) ratePerUnit = Math.round((laborCost / unitsDone) * 100) / 100;
    const rawStatus = cell(cols, colStatus).toLowerCase();
    const status = rawStatus === "verified" ? "Verified" : rawStatus === "in progress" ? "In Progress" : "Completed";
    const id = cell(cols, colId) || `jobwork-sheet-row-${i + 1}`;

    records.push({
      id,
      rawId: id,
      date: displayDate,
      isoDate,
      site: site || "Unspecified Site",
      jobType: jobType || "Job Work",
      worker: worker || "General Worker",
      monitoringStaff: cell(cols, colMon) || undefined,
      accountingStaff: cell(cols, colAcc) || undefined,
      materialUsed: cell(cols, colMatName),
      materialQty: colMatQty >= 0 ? toNum(cols[colMatQty]) : 0,
      unitsDone,
      unitType: cell(cols, colUnitType) || "Trees",
      ratePerUnit,
      laborCost,
      materialCost,
      otherExp,
      totalAmount,
      status,
      remarks: cell(cols, colRemarks)
    });
  }

  return records.reverse();
}

app.get("/api/job-work-page-data", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  const reqUrl = (req.query.url as string) || "";
  const match = reqUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const sheetId = match?.[1] || DEFAULT_SPREADSHEET_ID;

  if (!match || sheetId === DEFAULT_SPREADSHEET_ID) {
    try {
      const cfg = loadAppsScriptConfig();
      if (cfg.url) {
        const sep = cfg.url.includes("?") ? "&" : "?";
        const scriptRes = await callAppsScriptEndpoint(`${cfg.url}${sep}sheet=jobWork`, "GET");
        if (scriptRes.ok && Array.isArray(scriptRes.data?.rows)) {
          const rows = scriptRes.data.rows as Array<Record<string, any>>;
          const firstRowKeys = rows.length > 0 ? Object.keys(rows[0] || {}).map(k => k.trim().toLowerCase()) : [];
          const isSheet4Fallback =
            rows.length > 0 &&
            firstRowKeys.includes("worker name") &&
            firstRowKeys.includes("payment mode") &&
            !firstRowKeys.some(
              k => k.includes("job type") || k === "job" || k.includes("site") || k.includes("monitoring")
            );
          if (!isSheet4Fallback) {
            const toNum = (v: unknown) => {
              const n = parseFloat(String(v ?? "0").replace(/[^0-9.-]/g, ""));
              return Number.isNaN(n) ? 0 : n;
            };
            const pickField = (row: Record<string, any>, candidates: string[]) => {
              for (const c of candidates) {
                if (Object.prototype.hasOwnProperty.call(row, c) && String(row[c] ?? "").trim() !== "") {
                  return String(row[c]).trim();
                }
              }
              const lowerEntries = Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v] as const);
              for (const c of candidates) {
                const lc = c.toLowerCase();
                const hit = lowerEntries.find(([k, v]) => k === lc && String(v ?? "").trim() !== "");
                if (hit) return String(hit[1]).trim();
              }
              return "";
            };
            const records = rows
              .map((row, idx) => {
                const site = pickField(row, ["Site // Block", "Site / Block", "Site/Block", "Site", "Block", "Location"]);
                const jobType = pickField(row, ["Job Type", "Job", "Work Type"]);
                const worker = pickField(row, ["Worker / Contractor", "Worker", "Contractor", "Employe Name", "Employee Name"]);
                if (!site && !jobType && !worker) return null;
                const rawDate = pickField(row, ["Date"]);
                const isoDate = parseDateToIso(rawDate) || rawDate;
                const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? formatIsoDisplayDash(isoDate) : rawDate || isoDate;
                const unitsDone = toNum(pickField(row, ["Units Done", "No of Trees", "Trees Done"]));
                const laborCost = toNum(pickField(row, ["Labour (INR)", "Labor (INR)", "Labor Cost", "Labour", "Salary", "Salaries", "Wages"]));
                const materialCost = toNum(pickField(row, ["Material Cost (INR)", "Material Cost", "Mat Cost"]));
                const otherExp = toNum(pickField(row, ["Other (INR)", "Other Exp", "Other"]));
                let totalAmount = toNum(pickField(row, ["Total Expense (INR)", "Total Amount", "Total"]));
                if (totalAmount === 0) totalAmount = Math.round((laborCost + materialCost + otherExp) * 100) / 100;
                let ratePerUnit = toNum(pickField(row, ["Rate / Unit", "Rate/Unit", "Rate"]));
                if (ratePerUnit === 0 && unitsDone > 0) ratePerUnit = Math.round((laborCost / unitsDone) * 100) / 100;
                const rawStatus = pickField(row, ["Status"]).toLowerCase();
                const status = rawStatus === "verified" ? "Verified" : rawStatus === "in progress" ? "In Progress" : "Completed";
                const id = pickField(row, ["ID", "Job ID", "Sl No"]) || `jobwork-sheet-row-${idx + 2}`;
                return {
                  id,
                  rawId: id,
                  date: displayDate,
                  isoDate,
                  site: site || "Unspecified Site",
                  jobType: jobType || "Job Work",
                  worker: worker || "General Worker",
                  monitoringStaff: pickField(row, ["Monitoring Staff", "Monitoring"]) || undefined,
                  accountingStaff: pickField(row, ["Accounting Staff", "Accounting", "Accountant"]) || undefined,
                  materialUsed: pickField(row, ["Material Name", "Material Used", "Material"]),
                  materialQty: toNum(pickField(row, ["Material Qty", "Quantity", "Qty"])),
                  unitsDone,
                  unitType: pickField(row, ["Unit"]) || "Trees",
                  ratePerUnit,
                  laborCost,
                  materialCost,
                  otherExp,
                  totalAmount,
                  status,
                  remarks: pickField(row, ["Remarks", "Remark", "Notes"])
                };
              })
              .filter((r): r is NonNullable<typeof r> => r !== null)
              .reverse();
            return res.json({
              success: true,
              source: "live_apps_script_job_work",
              totalCount: records.length,
              data: records,
              fetchedAt: new Date().toISOString()
            });
          }
        }
      }
    } catch {
      // Fall back to CSV export below
    }
  }

  const urls = [
    ...(sheetId === DEFAULT_SPREADSHEET_ID
      ? [`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=795050134`]
      : []),
    `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent("job work")}`
  ];

  for (const url of urls) {
    try {
      const fetchRes = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; Win64) AppleWebKit/537.36" }
      });
      if (!fetchRes.ok) continue;
      const csvText = await fetchRes.text();
      const parsed = parseJobWorkPageCsvRows(csvText);
      if (parsed.length > 0) {
        return res.json({
          success: true,
          source: "live_google_sheet_job_work",
          totalCount: parsed.length,
          data: parsed,
          fetchedAt: new Date().toISOString()
        });
      }
    } catch {
      // try next URL
    }
  }

  return res.json({
    success: true,
    source: "none",
    totalCount: 0,
    data: [],
    fetchedAt: new Date().toISOString()
  });
});

// Persistent Data Entry & Advance Store endpoints
const DATA_ENTRY_DIR = path.join(process.cwd(), ".data");
const DATA_ENTRY_FILE = path.join(DATA_ENTRY_DIR, "data-entry-store.json");
const APPS_SCRIPT_CONFIG_FILE = path.join(DATA_ENTRY_DIR, "apps-script-config.json");
const DEFAULT_APPS_SCRIPT_URL =
  "https://script.google.com/macros/s/AKfycbwl6R_vQMATyZjNy_RFm7kCqP1cXQqZ62KSUF_GxRbis7v4EnmobxDGuNILKa8s7TWG/exec";

interface AppsScriptConfigState {
  url: string;
  autoSync: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: "idle" | "connected" | "access_denied" | "error";
  lastSyncMessage: string | null;
  syncedRecordIds: Record<string, string>;
}

function getDefaultAppsScriptConfig(): AppsScriptConfigState {
  return {
    url: DEFAULT_APPS_SCRIPT_URL,
    autoSync: true,
    lastSyncedAt: null,
    lastSyncStatus: "idle",
    lastSyncMessage: null,
    syncedRecordIds: {}
  };
}

function loadAppsScriptConfig(): AppsScriptConfigState {
  try {
    if (fs.existsSync(APPS_SCRIPT_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(APPS_SCRIPT_CONFIG_FILE, "utf-8"));
      return { ...getDefaultAppsScriptConfig(), ...parsed };
    }
  } catch (err) {
    console.warn("Failed to read apps-script-config.json:", err);
  }
  return getDefaultAppsScriptConfig();
}

function saveAppsScriptConfig(cfg: AppsScriptConfigState) {
  if (!fs.existsSync(DATA_ENTRY_DIR)) {
    fs.mkdirSync(DATA_ENTRY_DIR, { recursive: true });
  }
  fs.writeFileSync(APPS_SCRIPT_CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf-8");
}

function toPublicAppsScriptConfig(cfg: AppsScriptConfigState) {
  return {
    url: cfg.url,
    autoSync: cfg.autoSync,
    lastSyncedAt: cfg.lastSyncedAt,
    lastSyncStatus: cfg.lastSyncStatus,
    lastSyncMessage: cfg.lastSyncMessage
  };
}

async function callAppsScriptEndpoint(
  targetUrl: string,
  method: "GET" | "POST",
  bodyPayload?: unknown,
  timeoutMs: number = 15000
): Promise<{
  ok: boolean;
  accessDenied: boolean;
  statusCode: number;
  data?: any;
  error?: string;
}> {
  if (!targetUrl || !targetUrl.startsWith("https://script.google.com/")) {
    return {
      ok: false,
      accessDenied: false,
      statusCode: 400,
      error: "Invalid Google Apps Script /exec URL."
    };
  }

  try {
    const res = await fetch(targetUrl, {
      method,
      redirect: "follow",
      headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify(bodyPayload ?? {}) : undefined,
      signal: AbortSignal.timeout(timeoutMs)
    });

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const rawText = await res.text();

    if (
      res.status === 401 ||
      res.status === 403 ||
      contentType.includes("text/html") ||
      rawText.includes("Access denied") ||
      rawText.includes("ServiceLogin")
    ) {
      return {
        ok: false,
        accessDenied: true,
        statusCode: res.status || 403,
        error:
          'Apps Script returned 403 Access Denied. In Google Apps Script, click Deploy -> Manage deployments -> Edit -> set "Who has access" to "Anyone" and deploy.'
      };
    }

    let parsed: any = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        accessDenied: false,
        statusCode: res.status,
        error: `Unexpected non-JSON response (${res.status}): ${rawText.slice(0, 180)}`
      };
    }

    if (!res.ok || parsed?.success === false) {
      return {
        ok: false,
        accessDenied: false,
        statusCode: res.status,
        data: parsed,
        error: parsed?.error || `Apps Script error (${res.status})`
      };
    }

    return { ok: true, accessDenied: false, statusCode: res.status, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      accessDenied: false,
      statusCode: 500,
      error: err?.message || "Failed to reach Apps Script Web App URL"
    };
  }
}

let appsScriptSyncQueue: Promise<unknown> = Promise.resolve();

function enqueueAppsScriptSync<T>(task: () => Promise<T>): Promise<T> {
  const next = appsScriptSyncQueue.then(task, task);
  appsScriptSyncQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

const APPS_SCRIPT_BATCH_KEY_BY_SHEET: Record<string, string> = {
  sheet1: "createdSheet1",
  sheet2: "createdSheet2",
  sheet3: "createdSheet3",
  sheet4: "advances",
  supervisor: "supervisors",
  tapper: "tappers",
  state: "states",
  scheme: "schemes",
  district: "districts",
  sector: "sectors",
  area: "areas",
  site: "sites",
  tapping: "tappings",
  typeOfTapping: "typeOfTappings",
  dailyTappingEntry: "dailyTappingEntries",
  latexPurchase: "latexPurchases",
  scrapPurchase: "scrapPurchases",
  office: "staffDetails",
  taskManagement: "tasks",
  taskTitle: "customTaskTitles",
  job: "customJobTypes",
  materials: "materials",
  jobWork: "jobWorks",
  attendance: "attendanceEntries",
  userRegi: "userRegistrations"
};

function serializePendingAttendanceEntries(
  store: ReturnType<typeof getEmptyDataEntryStore>,
  cfg: AppsScriptConfigState,
  forceResync: boolean
): any[] {
  const entries: any[] = [];
  const shouldInclude = (id?: string) => Boolean(id && (forceResync || !cfg.syncedRecordIds[id]));

  (store.attendanceRecords || []).forEach((rec: any) => {
    if (!shouldInclude(rec?.id)) return;
    const needsTime = rec.status === "Present" || rec.status === "Half Day";
    const mins = needsTime
      ? rec.workedMinutes ?? calcAttendanceWorkedMinutes(rec.inTime || "", rec.outTime || "")
      : 0;
    entries.push({
      id: rec.id,
      entryType: "Daily Attendance",
      date: rec.date || "",
      month: rec.date ? String(rec.date).slice(0, 7) : "",
      employeeId: rec.employeeId || "",
      employeeName: rec.employeeName || "",
      status: rec.status || "Present",
      inTime: needsTime ? rec.inTime || "" : "",
      outTime: needsTime ? rec.outTime || "" : "",
      workedMinutes: needsTime ? mins : 0,
      workedHours: needsTime ? formatAttendanceDuration(mins) : "—",
      amount: "",
      modeOrRole: "",
      allowedOffDays: "",
      remarks: rec.remarks || "",
      updatedBy: rec.updatedBy || "",
      createdAt: rec.updatedAt || new Date().toISOString(),
      updatedAt: rec.updatedAt || new Date().toISOString()
    });
  });

  (store.attendanceAdvances || []).forEach((adv: any) => {
    if (!shouldInclude(adv?.id)) return;
    const isoDate = adv.isoDate || (adv.date ? parseDateToIso(adv.date) || "" : "");
    entries.push({
      id: adv.id,
      entryType: adv.type === "repayment" ? "Advance Repayment" : "Advance",
      date: isoDate,
      month: isoDate ? isoDate.slice(0, 7) : "",
      employeeId: "",
      employeeName: adv.workerName || "",
      status: adv.type === "repayment" ? "Repayment" : "Advance",
      inTime: "",
      outTime: "",
      workedMinutes: "",
      workedHours: "",
      amount: Number(adv.amount) || 0,
      modeOrRole: adv.paymentMode || "Cash",
      allowedOffDays: "",
      remarks: adv.note || "",
      updatedBy: "",
      createdAt: adv.createdAt || new Date().toISOString(),
      updatedAt: adv.updatedAt || adv.createdAt || new Date().toISOString()
    });
  });

  (store.attendanceIncentives || []).forEach((inc: any) => {
    if (!shouldInclude(inc?.id)) return;
    const month = inc.month || (inc.date ? String(inc.date).slice(0, 7) : "");
    entries.push({
      id: inc.id,
      entryType: "Incentive",
      date: inc.date || "",
      month,
      employeeId: inc.employeeId || "",
      employeeName: inc.employeeName || "",
      status: "Incentive",
      inTime: "",
      outTime: "",
      workedMinutes: "",
      workedHours: "",
      amount: Number(inc.amount) || 0,
      modeOrRole: "Monthly Incentive",
      allowedOffDays: "",
      remarks: inc.reason || "",
      updatedBy: inc.createdBy || "",
      createdAt: inc.createdAt || new Date().toISOString(),
      updatedAt: inc.createdAt || new Date().toISOString()
    });
  });

  Object.values(store.attendanceProfiles || {}).forEach((prof: any) => {
    if (!prof?.employeeId) return;
    const profId = `prof-${prof.employeeId}`;
    if (!shouldInclude(profId)) return;
    const roleDept = [prof.role || "", prof.department || ""].filter(Boolean).join(" | ");
    entries.push({
      id: profId,
      entryType: "Payroll Profile",
      date: String(prof.updatedAt || new Date().toISOString()).slice(0, 10),
      month: "",
      employeeId: prof.employeeId,
      employeeName: prof.employeeName || "",
      status: prof.status || "Active",
      inTime: "",
      outTime: "",
      workedMinutes: "",
      workedHours: "",
      amount: prof.monthlySalary !== undefined ? Number(prof.monthlySalary) || 0 : "",
      modeOrRole: roleDept,
      allowedOffDays: prof.allowedOffDays !== undefined ? Number(prof.allowedOffDays) : 2,
      remarks: "Attendance & Payroll Profile",
      updatedBy: "",
      createdAt: prof.updatedAt || new Date().toISOString(),
      updatedAt: prof.updatedAt || new Date().toISOString()
    });
  });

  return entries;
}

function collectPendingAppsScriptBuckets(
  store: ReturnType<typeof getEmptyDataEntryStore>,
  cfg: AppsScriptConfigState,
  forceResync: boolean = false
) {
  const shouldPush = (r: any) => Boolean(r?.id && (forceResync || !cfg.syncedRecordIds[r.id]));
  const buckets: Array<{ key: string; items: any[]; isJobWork?: boolean; isUserRegi?: boolean }> = [
    { key: "createdSheet1", items: (store.createdSheet1 || []).filter(shouldPush) },
    { key: "createdSheet2", items: (store.createdSheet2 || []).filter(shouldPush) },
    { key: "createdSheet3", items: (store.createdSheet3 || []).filter(shouldPush) },
    { key: "advances", items: (store.advances || []).filter(shouldPush) },
    { key: "supervisors", items: (store.masters?.supervisor || []).filter(shouldPush) },
    { key: "tappers", items: (store.masters?.tapper || []).filter(shouldPush) },
    { key: "states", items: (store.masters?.state || []).filter(shouldPush) },
    { key: "schemes", items: (store.masters?.scheme || []).filter(shouldPush) },
    { key: "districts", items: (store.masters?.district || []).filter(shouldPush) },
    { key: "sectors", items: (store.masters?.sector || []).filter(shouldPush) },
    { key: "areas", items: (store.masters?.area || []).filter(shouldPush) },
    { key: "sites", items: (store.masters?.site || []).filter(shouldPush) },
    { key: "tappings", items: (store.masters?.tapping || []).filter(shouldPush) },
    { key: "typeOfTappings", items: (store.masters?.typeOfTapping || []).filter(shouldPush) },
    { key: "dailyTappingEntries", items: (store.dailyTappingEntries || []).filter(shouldPush) },
    { key: "latexPurchases", items: (store.latexPurchases || []).filter(shouldPush) },
    { key: "scrapPurchases", items: (store.scrapPurchases || []).filter(shouldPush) },
    { key: "staffDetails", items: (store.staffDetails || []).filter(shouldPush) },
    { key: "tasks", items: (store.tasks || []).filter(shouldPush) },
    {
      key: "customTaskTitles",
      items: ((store as any).customTaskTitles || [])
        .map((tt: string) => {
          const clean = String(tt || "").trim();
          if (!clean) return null;
          let hash = 0;
          for (let i = 0; i < clean.length; i++) {
            hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
          }
          const asciiSlug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
          const slug = asciiSlug || `ml-${Math.abs(hash).toString(36)}`;
          return { id: `tt-${slug}`, taskTitle: clean };
        })
        .filter((item: any) => item && (forceResync || !cfg.syncedRecordIds[item.id]))
    },
    {
      key: "customJobTypes",
      items: ((store as any).customJobTypes || [])
        .map((jt: string) => {
          const clean = String(jt || "").trim();
          if (!clean) return null;
          const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
          return { id: `jt-${slug}`, entryType: "jobType", jobType: clean };
        })
        .filter((item: any) => item && (forceResync || !cfg.syncedRecordIds[item.id]))
    },
    { key: "materials", items: ((store as any).materials || []).filter(shouldPush) },
    {
      key: "jobWorks",
      isJobWork: true,
      items: (store.createdSheet3 || []).filter(
        (r: any) => r?.id && (forceResync || !cfg.syncedRecordIds[`jobWork:${r.id}`])
      )
    },
    {
      key: "attendanceEntries",
      items: serializePendingAttendanceEntries(store, cfg, forceResync)
    },
    {
      key: "userRegistrations",
      isUserRegi: true,
      items: loadUsersStore()
        .filter(u => u?.id && (forceResync || !cfg.syncedRecordIds[`userRegi:${u.id}`]))
        .map(u => toUserRegiSheetPayload(u))
    }
  ];

  const totalCount = buckets.reduce((sum, b) => sum + b.items.length, 0);
  return { buckets, totalCount };
}

function buildAppsScriptBatchChunks(
  buckets: Array<{ key: string; items: any[]; isJobWork?: boolean; isUserRegi?: boolean }>,
  maxItemsPerChunk: number = 20
) {
  const flatItems: Array<{ key: string; item: any; isJobWork?: boolean; isUserRegi?: boolean }> = [];
  for (const b of buckets) {
    for (const item of b.items) {
      flatItems.push({ key: b.key, item, isJobWork: b.isJobWork, isUserRegi: b.isUserRegi });
    }
  }

  const chunks: Array<{
    payload: Record<string, any>;
    items: Array<{ item: any; isJobWork?: boolean; isUserRegi?: boolean }>;
  }> = [];

  for (let i = 0; i < flatItems.length; i += maxItemsPerChunk) {
    const slice = flatItems.slice(i, i + maxItemsPerChunk);
    const payload: Record<string, any> = { action: "syncBatch" };
    for (const entry of slice) {
      if (!Array.isArray(payload[entry.key])) payload[entry.key] = [];
      payload[entry.key].push(entry.item);
    }
    chunks.push({
      payload,
      items: slice.map(s => ({ item: s.item, isJobWork: s.isJobWork, isUserRegi: s.isUserRegi }))
    });
  }

  return chunks;
}

async function syncPendingStoreToAppsScript(
  store: ReturnType<typeof getEmptyDataEntryStore>,
  forceResync: boolean = false,
  options: { checkConnectionIfEmpty?: boolean } = {}
) {
  // Fast pre-check before hitting queue or network for background auto-syncs
  if (!forceResync && !options.checkConnectionIfEmpty) {
    const quickCfg = loadAppsScriptConfig();
    if (!quickCfg.url) {
      return { success: false, accessDenied: false, pushedCount: 0, message: "No Apps Script URL configured.", config: toPublicAppsScriptConfig(quickCfg) };
    }
    const { totalCount } = collectPendingAppsScriptBuckets(store, quickCfg, false);
    if (totalCount === 0) {
      return {
        success: true,
        accessDenied: false,
        pushedCount: 0,
        message: "All local records are already synced with Google Sheets.",
        config: toPublicAppsScriptConfig(quickCfg)
      };
    }
  }

  return enqueueAppsScriptSync(async () => {
    const cfg = loadAppsScriptConfig();
    if (!cfg.url) {
      return { success: false, accessDenied: false, pushedCount: 0, message: "No Apps Script URL configured.", config: toPublicAppsScriptConfig(cfg) };
    }

    const { buckets, totalCount } = collectPendingAppsScriptBuckets(store, cfg, forceResync);

    if (totalCount === 0) {
      if (!options.checkConnectionIfEmpty) {
        return {
          success: true,
          accessDenied: false,
          pushedCount: 0,
          message: "All local records are already synced with Google Sheets.",
          config: toPublicAppsScriptConfig(cfg)
        };
      }
      const testRes = await callAppsScriptEndpoint(`${cfg.url}${cfg.url.includes("?") ? "&" : "?"}sheet=sheet4`, "GET");
      cfg.lastSyncStatus = testRes.ok ? "connected" : testRes.accessDenied ? "access_denied" : "error";
      cfg.lastSyncMessage = testRes.ok
        ? "All local records are already synced with Google Sheets."
        : testRes.error || "Apps Script connection check failed.";
      if (testRes.ok) cfg.lastSyncedAt = new Date().toISOString();
      saveAppsScriptConfig(cfg);
      return {
        success: testRes.ok,
        accessDenied: testRes.accessDenied,
        pushedCount: 0,
        message: cfg.lastSyncMessage,
        config: toPublicAppsScriptConfig(cfg)
      };
    }

    const chunks = buildAppsScriptBatchChunks(buckets, 20);
    let totalPushed = 0;

    for (const chunk of chunks) {
      const batchResult = await callAppsScriptEndpoint(cfg.url, "POST", chunk.payload, 30000);

      if (batchResult.ok) {
        const nowIso = new Date().toISOString();
        const confirmedIds: string[] = Array.isArray(batchResult.data?.syncedIds)
          ? batchResult.data.syncedIds.filter((x: unknown) => typeof x === "string" && x.length > 0)
          : [];
        const pushedCount =
          typeof batchResult.data?.pushedCount === "number"
            ? batchResult.data.pushedCount
            : confirmedIds.length;

        if (confirmedIds.length > 0) {
          confirmedIds.forEach(id => {
            cfg.syncedRecordIds[id] = nowIso;
          });
        } else if (pushedCount > 0) {
          chunk.items.forEach(({ item, isJobWork, isUserRegi }) => {
            if (item?.id) {
              const trackKey = isJobWork
                ? `jobWork:${item.id}`
                : isUserRegi
                ? `userRegi:${item.id}`
                : item.id;
              cfg.syncedRecordIds[trackKey] = nowIso;
            }
          });
        } else {
          cfg.lastSyncStatus = "error";
          cfg.lastSyncMessage =
            "Pending records (such as Scheme, State, District, Sector, Area, Site, Tapping, or Type of Tapping) were not saved by the deployed Apps Script. Copy updated Code.gs from Live Google Sheet -> View Updated Code.gs and redeploy a New version, or sign in with Google to sync directly.";
          saveAppsScriptConfig(cfg);
          return {
            success: false,
            accessDenied: false,
            pushedCount: totalPushed,
            message: cfg.lastSyncMessage,
            config: toPublicAppsScriptConfig(cfg)
          };
        }

        totalPushed += pushedCount;
        cfg.lastSyncedAt = nowIso;
        cfg.lastSyncStatus = "connected";
        cfg.lastSyncMessage = `Synced ${totalPushed} record(s) to Google Sheets via Apps Script.`;
        saveAppsScriptConfig(cfg);
        continue;
      }

      // Fallback for simpler doPost scripts that only handle sheet4 append
      const chunkAdv = Array.isArray(chunk.payload.advances) ? chunk.payload.advances : [];
      if (!batchResult.accessDenied && chunkAdv.length > 0 && String(batchResult.error || "").includes("Unsupported")) {
        let advPushed = 0;
        const nowIso = new Date().toISOString();
        for (const adv of chunkAdv) {
          const r = await callAppsScriptEndpoint(cfg.url, "POST", { action: "append", sheet: "sheet4", record: adv });
          if (r.ok && adv?.id) {
            cfg.syncedRecordIds[adv.id] = nowIso;
            advPushed++;
          }
        }
        if (advPushed > 0) {
          totalPushed += advPushed;
          cfg.lastSyncedAt = nowIso;
          cfg.lastSyncStatus = "connected";
          cfg.lastSyncMessage = `Synced ${advPushed} advance entry(s) to Sheet4.`;
          saveAppsScriptConfig(cfg);
          continue;
        }
      }

      cfg.lastSyncStatus = batchResult.accessDenied ? "access_denied" : "error";
      cfg.lastSyncMessage = batchResult.error || "Apps Script sync failed.";
      saveAppsScriptConfig(cfg);
      return {
        success: false,
        accessDenied: batchResult.accessDenied,
        pushedCount: totalPushed,
        message: cfg.lastSyncMessage,
        config: toPublicAppsScriptConfig(cfg)
      };
    }

    return {
      success: true,
      accessDenied: false,
      pushedCount: totalPushed,
      message: cfg.lastSyncMessage || `Synced ${totalPushed} record(s) to Google Sheets via Apps Script.`,
      config: toPublicAppsScriptConfig(cfg)
    };
  });
}

let pendingBackgroundSyncTimer: ReturnType<typeof setTimeout> | null = null;
let latestBackgroundSyncStore: ReturnType<typeof getEmptyDataEntryStore> | null = null;

function scheduleBackgroundAppsScriptSync(store: ReturnType<typeof getEmptyDataEntryStore>) {
  const cfg = loadAppsScriptConfig();
  if (!cfg.autoSync || !cfg.url) return;
  const { totalCount } = collectPendingAppsScriptBuckets(store, cfg, false);
  if (totalCount === 0) return;

  latestBackgroundSyncStore = store;
  if (pendingBackgroundSyncTimer) {
    clearTimeout(pendingBackgroundSyncTimer);
  }
  pendingBackgroundSyncTimer = setTimeout(() => {
    pendingBackgroundSyncTimer = null;
    const targetStore = latestBackgroundSyncStore;
    latestBackgroundSyncStore = null;
    if (!targetStore) return;
    void syncPendingStoreToAppsScript(targetStore, false, { checkConnectionIfEmpty: false }).catch(err =>
      console.warn("Background Apps Script auto-sync notice:", err)
    );
  }, 150);
}

function getEmptyDataEntryStore() {
  return {
    createdSheet1: [],
    editedSheet1: {},
    deletedSheet1Ids: [],
    createdSheet2: [],
    editedSheet2: {},
    deletedSheet2Ids: [],
    createdSheet3: [],
    editedSheet3: {},
    deletedSheet3Ids: [],
    advances: [],
    auditLog: [],
    masters: {
      scheme: [],
      state: [],
      district: [],
      sector: [],
      area: [],
      site: [],
      tapper: [],
      supervisor: [],
      tapping: [],
      typeOfTapping: []
    },
    dailyTappingEntries: [],
    tasks: [],
    customTaskTitles: [],
    customJobTypes: [],
    materials: [],
    materialPurchases: [],
    latexPurchases: [],
    scrapPurchases: [],
    siteBalanceStocks: {},
    staffDetails: [],
    attendanceRecords: [],
    attendanceAdvances: [],
    attendanceIncentives: [],
    attendanceProfiles: {}
  };
}

app.get("/api/apps-script/config", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.json({ success: true, config: toPublicAppsScriptConfig(loadAppsScriptConfig()) });
});

app.put("/api/apps-script/config", (req, res) => {
  try {
    const current = loadAppsScriptConfig();
    const nextUrl = typeof req.body?.url === "string" ? req.body.url.trim() : current.url;
    const nextAuto = typeof req.body?.autoSync === "boolean" ? req.body.autoSync : current.autoSync;
    const updated: AppsScriptConfigState = {
      ...current,
      url: nextUrl || DEFAULT_APPS_SCRIPT_URL,
      autoSync: nextAuto
    };
    saveAppsScriptConfig(updated);
    return res.json({ success: true, config: toPublicAppsScriptConfig(updated) });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to update Apps Script config" });
  }
});

app.get("/api/apps-script/test", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const cfg = loadAppsScriptConfig();
  const targetUrl = (typeof req.query.url === "string" && req.query.url.trim()) || cfg.url;
  const separator = targetUrl.includes("?") ? "&" : "?";
  const result = await callAppsScriptEndpoint(`${targetUrl}${separator}sheet=sheet4`, "GET");

  if (targetUrl === cfg.url) {
    cfg.lastSyncStatus = result.ok ? "connected" : result.accessDenied ? "access_denied" : "error";
    cfg.lastSyncMessage = result.ok
      ? `Connected to Apps Script Web App (${result.data?.count ?? (result.data?.rows?.length || 0)} Sheet4 rows).`
      : result.error || "Connection failed";
    if (result.ok) cfg.lastSyncedAt = new Date().toISOString();
    saveAppsScriptConfig(cfg);
  }

  return res.json({
    success: result.ok,
    connected: result.ok,
    accessDenied: result.accessDenied,
    statusCode: result.statusCode,
    rowCount: result.data?.count ?? (Array.isArray(result.data?.rows) ? result.data.rows.length : undefined),
    message: result.ok
      ? `Connected! Sheet4 returned ${result.data?.count ?? (result.data?.rows?.length || 0)} row(s).`
      : result.error || "Connection failed"
  });
});

app.post("/api/apps-script/mark-synced", (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const cleanIds = rawIds
      .filter((x: unknown): x is string => typeof x === "string")
      .map(s => s.trim())
      .filter(s => s.length > 0 && s.length <= 200)
      .slice(0, 2000);

    if (cleanIds.length === 0) {
      return res.json({ success: true, markedCount: 0 });
    }

    const cfg = loadAppsScriptConfig();
    const nowIso = new Date().toISOString();
    let newlyMarked = 0;
    for (const id of cleanIds) {
      if (!cfg.syncedRecordIds[id]) {
        newlyMarked += 1;
      }
      cfg.syncedRecordIds[id] = nowIso;
    }

    if (newlyMarked > 0) {
      if (cfg.lastSyncStatus === "error") {
        cfg.lastSyncStatus = "connected";
        cfg.lastSyncMessage = "Remote Google Sheet records verified and synced.";
      }
      saveAppsScriptConfig(cfg);
    }

    return res.json({
      success: true,
      markedCount: newlyMarked,
      totalSynced: Object.keys(cfg.syncedRecordIds).length
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Failed to mark synced records" });
  }
});

app.post("/api/apps-script/sync", async (req, res) => {
  const { action, sheet, record, records, id, forceResync } = req.body || {};

  if (!action || action === "syncStore") {
    let store = getEmptyDataEntryStore();
    if (fs.existsSync(DATA_ENTRY_FILE)) {
      try {
        store = { ...getEmptyDataEntryStore(), ...JSON.parse(fs.readFileSync(DATA_ENTRY_FILE, "utf-8")) };
      } catch {
        // ignore
      }
    }
    const syncRes = await syncPendingStoreToAppsScript(store, Boolean(forceResync), {
      checkConnectionIfEmpty: true
    });
    return res.json(syncRes);
  }

  if (action === "batchRecords") {
    const batchKey = typeof sheet === "string" ? APPS_SCRIPT_BATCH_KEY_BY_SHEET[sheet] : undefined;
    const recordList = Array.isArray(records) ? records.filter((r: any) => r && typeof r === "object") : [];
    if (!batchKey || recordList.length === 0) {
      return res.status(400).json({ success: false, pushedCount: 0, message: "Invalid sheet or empty records batch." });
    }

    const syncOutcome = await enqueueAppsScriptSync(async () => {
      const cfg = loadAppsScriptConfig();
      if (recordList.length === 1) {
        const single = recordList[0];
        const singleAction = req.body?.mode === "update" ? "update" : "append";
        const singleResult = await callAppsScriptEndpoint(cfg.url, "POST", {
          action: singleAction,
          sheet,
          record: single
        });
        if (singleResult.ok) {
          const nowIso = new Date().toISOString();
          const trackId =
            sheet === "jobWork" && single?.id
              ? `jobWork:${single.id}`
              : sheet === "userRegi" && single?.id
              ? `userRegi:${single.id}`
              : single?.id;
          if (trackId) cfg.syncedRecordIds[trackId] = nowIso;
          cfg.lastSyncedAt = nowIso;
          cfg.lastSyncStatus = "connected";
          cfg.lastSyncMessage = `Synced ${sheet || "data"} (${singleAction}) via Apps Script.`;
          saveAppsScriptConfig(cfg);
          return {
            success: true,
            accessDenied: false,
            pushedCount: 1,
            message: cfg.lastSyncMessage,
            config: toPublicAppsScriptConfig(cfg),
            data: singleResult.data
          };
        }
        cfg.lastSyncStatus = singleResult.accessDenied ? "access_denied" : "error";
        cfg.lastSyncMessage = singleResult.error || "Apps Script sync failed.";
        saveAppsScriptConfig(cfg);
        return {
          success: false,
          accessDenied: singleResult.accessDenied,
          pushedCount: 0,
          message: cfg.lastSyncMessage,
          config: toPublicAppsScriptConfig(cfg)
        };
      }

      let totalPushed = 0;
      const chunkSize = 20;
      for (let i = 0; i < recordList.length; i += chunkSize) {
        const chunk = recordList.slice(i, i + chunkSize);
        const batchResult = await callAppsScriptEndpoint(
          cfg.url,
          "POST",
          { action: "syncBatch", [batchKey]: chunk },
          30000
        );
        if (!batchResult.ok) {
          cfg.lastSyncStatus = batchResult.accessDenied ? "access_denied" : "error";
          cfg.lastSyncMessage = batchResult.error || "Apps Script batch sync failed.";
          saveAppsScriptConfig(cfg);
          return {
            success: false,
            accessDenied: batchResult.accessDenied,
            pushedCount: totalPushed,
            message: cfg.lastSyncMessage,
            config: toPublicAppsScriptConfig(cfg)
          };
        }
        const nowIso = new Date().toISOString();
        const confirmedIds: string[] = Array.isArray(batchResult.data?.syncedIds)
          ? batchResult.data.syncedIds.filter((x: unknown) => typeof x === "string" && x.length > 0)
          : [];
        if (confirmedIds.length > 0) {
          confirmedIds.forEach(cid => {
            cfg.syncedRecordIds[cid] = nowIso;
          });
        } else {
          chunk.forEach((rec: any) => {
            if (rec?.id) {
              const key =
                sheet === "jobWork"
                  ? `jobWork:${rec.id}`
                  : sheet === "userRegi"
                  ? `userRegi:${rec.id}`
                  : rec.id;
              cfg.syncedRecordIds[key] = nowIso;
            }
          });
        }
        totalPushed += chunk.length;
        cfg.lastSyncedAt = nowIso;
        cfg.lastSyncStatus = "connected";
        cfg.lastSyncMessage = `Synced ${totalPushed} ${sheet || "record"}(s) to Google Sheets via Apps Script.`;
        saveAppsScriptConfig(cfg);
      }

      return {
        success: true,
        accessDenied: false,
        pushedCount: totalPushed,
        message: cfg.lastSyncMessage || `Synced ${totalPushed} record(s) to Google Sheets via Apps Script.`,
        config: toPublicAppsScriptConfig(cfg)
      };
    });

    return res.json(syncOutcome);
  }

  const syncOutcome = await enqueueAppsScriptSync(async () => {
    const cfg = loadAppsScriptConfig();
    const syncTrackId =
      sheet === "jobWork" && record?.id
        ? `jobWork:${record.id}`
        : sheet === "userRegi" && record?.id
        ? `userRegi:${record.id}`
        : record?.id;
    if (syncTrackId && action === "append" && cfg.syncedRecordIds[syncTrackId]) {
      return {
        success: true,
        accessDenied: false,
        pushedCount: 0,
        message: `Already synced ${sheet || "data"} (${action}) via Apps Script.`,
        config: toPublicAppsScriptConfig(cfg)
      };
    }

    const result = await callAppsScriptEndpoint(cfg.url, "POST", { action, sheet, record, id });
    if (result.ok) {
      const nowIso = new Date().toISOString();
      if (syncTrackId && (action === "append" || action === "update")) {
        cfg.syncedRecordIds[syncTrackId] = nowIso;
      } else if (action === "delete" && typeof id === "string" && id) {
        delete cfg.syncedRecordIds[id];
        if (sheet === "jobWork") {
          delete cfg.syncedRecordIds[`jobWork:${id}`];
        } else if (sheet === "userRegi") {
          delete cfg.syncedRecordIds[`userRegi:${id}`];
        }
      }
      cfg.lastSyncedAt = nowIso;
      cfg.lastSyncStatus = "connected";
      cfg.lastSyncMessage = `Synced ${sheet || "data"} (${action}) via Apps Script.`;
      saveAppsScriptConfig(cfg);
      return {
        success: true,
        accessDenied: false,
        pushedCount: 1,
        message: cfg.lastSyncMessage,
        config: toPublicAppsScriptConfig(cfg),
        data: result.data
      };
    }

    cfg.lastSyncStatus = result.accessDenied ? "access_denied" : "error";
    cfg.lastSyncMessage = result.error || "Apps Script sync failed.";
    saveAppsScriptConfig(cfg);
    return {
      success: false,
      accessDenied: result.accessDenied,
      pushedCount: 0,
      message: cfg.lastSyncMessage,
      config: toPublicAppsScriptConfig(cfg)
    };
  });

  return res.json(syncOutcome);
});

app.get("/api/data-entry", (_req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  try {
    if (fs.existsSync(DATA_ENTRY_FILE)) {
      const raw = fs.readFileSync(DATA_ENTRY_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      const empty = getEmptyDataEntryStore();
      return res.json({
        success: true,
        data: {
          ...empty,
          ...parsed,
          masters: { ...empty.masters, ...(parsed?.masters || {}) }
        }
      });
    }
    return res.json({
      success: true,
      data: getEmptyDataEntryStore()
    });
  } catch (err: any) {
    console.error("Failed to read data entry store:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to read data entry store"
    });
  }
});

app.put("/api/data-entry", (req, res) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== "object") {
      return res.status(400).json({ success: false, error: "Invalid store payload" });
    }
    if (!fs.existsSync(DATA_ENTRY_DIR)) {
      fs.mkdirSync(DATA_ENTRY_DIR, { recursive: true });
    }
    const empty = getEmptyDataEntryStore();
    const normalized = {
      ...empty,
      ...payload,
      masters: { ...empty.masters, ...(payload?.masters || {}) },
      attendanceRecords: Array.isArray(payload?.attendanceRecords) ? payload.attendanceRecords : [],
      attendanceAdvances: Array.isArray(payload?.attendanceAdvances) ? payload.attendanceAdvances : [],
      attendanceIncentives: Array.isArray(payload?.attendanceIncentives) ? payload.attendanceIncentives : [],
      attendanceProfiles:
        payload?.attendanceProfiles && typeof payload.attendanceProfiles === "object"
          ? payload.attendanceProfiles
          : {}
    };
    fs.writeFileSync(DATA_ENTRY_FILE, JSON.stringify(normalized, null, 2), "utf-8");

    const skipAutoSync =
      req.query.skipAutoSync === "1" ||
      req.headers["x-skip-autosync"] === "1" ||
      req.body?._skipAutoSync === true;

    if (!skipAutoSync) {
      scheduleBackgroundAppsScriptSync(normalized);
    }

    return res.json({ success: true, data: normalized });
  } catch (err: any) {
    console.error("Failed to write data entry store:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to persist data entry store"
    });
  }
});

// Endpoint for Gemini AI insights

app.post("/api/ai-insights", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({
        error: "GEMINI_API_KEY environment variable is not configured."
      });
    }

    const { summary } = req.body;
    const ai = new GoogleGenAI({ apiKey });

    const prompt = `
You are an expert Rubber Plantation Agronomist & Estate Operations Analyst.
Analyze the following rubber plantation summary statistics and provide 4 concise, high-value executive recommendations:

Plantation Metrics:
- Total Rubber Production: ${summary.totalProductionKg} kg (Latex: ${summary.totalLatexKg} kg, Scrap: ${summary.totalScrapKg} kg)
- Total Trees Tapped: ${summary.totalTrees}
- Total Salary/Compensation Paid: ₹${summary.totalSalary}
- Yield Efficiency Rate: ${summary.yieldRate} kg Latex per 100 trees
- Scrap Ratio: ${summary.scrapRatio}%
- Top Site/Block by Yield: ${summary.topSite} (${summary.topSiteYield} kg)
- Top Performing Tapper: ${summary.topTapper} (${summary.topTapperYield} kg)
- Active Tappers Count: ${summary.activeTappers}
- Active Sites/Blocks Count: ${summary.activeSites}

Please return structured markdown with:
1. 📊 Yield Efficiency & Production Highlights
2. 👨‍🌾 Tapper Productivity & Incentive Recommendations
3. 🌳 Block/Site Optimization Opportunities
4. 💡 Cost & Scrap Reduction Strategy
Keep the tone professional, direct, and actionable for estate management.
`;

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
    });

    return res.json({
      success: true,
      insight: response.text
    });
  } catch (err: any) {
    console.error("AI Insights Error:", err);
    return res.status(500).json({
      error: err?.message || "Failed to generate AI insights."
    });
  }
});

// Explicit JSON 404 for unknown API routes so clients never receive HTML on /api/*
app.use("/api", (_req, res) => {
  return res.status(404).json({ success: false, error: "API endpoint not found." });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    app.use("/GANDG", vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.use("/GANDG", express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
