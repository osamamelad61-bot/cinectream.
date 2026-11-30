import express from "express";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import fs from "fs";
import { sendEmail } from "./server/mailService.ts";
import torrentSearch from "torrent-search-api";
import { RealDebridService } from "./server/realDebridService.ts";
import axios from "axios";

dotenv.config();

const ADMIN_EMAIL = "osamamelad61@gmail.com";

// Configure Torrent Search safely
try {
  torrentSearch.enablePublicProviders();
} catch (e) {
  console.warn("Could not enable torrent providers:", e);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin with safe fallback for Vercel & Starter Tier
let firebaseConfig: { projectId: string; firestoreDatabaseId?: string } = {
  projectId: "ai-studio-6d6bcc23-2599-4ab7-b04b-1b72c14604e2",
  firestoreDatabaseId: "ai-studio-6d6bcc23-2599-4ab7-b04b-1b72c14604e2",
};

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  }
} catch {
  console.warn("[Firebase Admin] Could not read firebase-applet-config.json, using defaults.");
}

const projectId = process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;

if (admin.apps.length === 0) {
  try {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
      try {
        const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
          projectId,
        });
      } catch (err: any) {
        console.error("[Firebase Admin] Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY:", err.message);
        admin.initializeApp({ projectId });
      }
    } else {
      admin.initializeApp({ projectId });
    }
  } catch (error: any) {
    console.warn("[Firebase Admin] Initialization fallback:", error.message);
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId });
    }
  }
}

const firestore = databaseId && databaseId !== "(default)"
  ? getFirestore(databaseId)
  : getFirestore();

// Security Helpers
function escapeHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // Same-origin or non-browser requests
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") return true;
    if (host.endsWith(".run.app") || host.endsWith(".vercel.app")) return true;
    if (process.env.APP_URL) {
      const configuredHost = new URL(process.env.APP_URL).hostname.toLowerCase();
      if (host === configuredHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

function createRateLimiter(options: { windowMs: number; max: number; keyFn?: (req: express.Request) => string }) {
  const store = new Map<string, RateLimitEntry>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    // Periodically purge expired entries to prevent memory growth
    if (store.size > 2000) {
      for (const [k, v] of store.entries()) {
        if (v.resetAt <= now) store.delete(k);
      }
    }
    const key = options.keyFn
      ? options.keyFn(req)
      : (req.ip || req.socket.remoteAddress || "unknown");
    const entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    if (entry.count >= options.max) {
      return res.status(429).json({
        error: "Too many requests. Please wait a moment before trying again.",
      });
    }
    entry.count += 1;
    return next();
  };
}

interface AuthenticatedRequest extends express.Request {
  user?: admin.auth.DecodedIdToken;
}

async function verifyFirebaseAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return res.status(401).json({ error: "Invalid authentication token" });
  }
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    if (!decoded.email_verified) {
      return res.status(403).json({ error: "Verified email account required" });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired authentication token" });
  }
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  if (!req.user || req.user.email !== ADMIN_EMAIL || !req.user.email_verified) {
    return res.status(403).json({ error: "Administrator access required" });
  }
  return next();
}

export const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS policy"));
      }
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);

app.use(express.json({ limit: "100kb" }));

// Hardened Security Headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self'",
      "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com https://accounts.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "connect-src 'self' https://api.themoviedb.org https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com wss:",
      "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com https://www.youtube.com https://vidlink.pro https://vidsrc.to https://multiembed.mov https://embed.su https://autoembed.co https://embed.smashystream.com https://vidsrc.pm",
    ].join("; ")
  );
  next();
});

// Router for all API routes
export const apiRouter = express.Router();

const generalApiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });
const feedbackNotifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyFn: (req) => (req as AuthenticatedRequest).user?.uid || req.ip || "unknown",
});
const streamResolveLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, max: 20 });

apiRouter.use(generalApiLimiter);

// Health Check
apiRouter.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Geolocation Info (compatible with Vercel and local Express)
apiRouter.get("/info/location", (req, res) => {
  const country = String(req.headers["x-vercel-ip-country"] || "Egypt").slice(0, 64);
  const city = String(req.headers["x-vercel-ip-city"] || "Cairo").slice(0, 64);
  const timezone = String(req.headers["x-vercel-ip-timezone"] || "Africa/Cairo").slice(0, 64);

  res.json({
    timezone,
    country,
    city,
    source: process.env.VERCEL ? "vercel-edge" : "express-server",
  });
});

// Feedback Email Notification (Authenticated Verified Users Only -> Admin Email)
const FEEDBACK_CATEGORIES: Record<string, { ar: string; en: string }> = {
  missing_content: { ar: "طلب إضافة فيلم أو مسلسل ناقص", en: "Missing Movie / Series Request" },
  feature_request: { ar: "اقتراح ميزة أو تطوير جديد", en: "Feature / Improvement Suggestion" },
  bug_report: { ar: "الإبلاغ عن مشكلة أو سيرفر لا يعمل", en: "Bug / Broken Server Report" },
  general_review: { ar: "تقييم عام للموقع ورأي حر", en: "General Review & Rating" },
};

apiRouter.post(
  "/feedback/notify",
  verifyFirebaseAuth,
  feedbackNotifyLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { category, rating, subject, message } = req.body ?? {};

      if (typeof category !== "string" || !Object.prototype.hasOwnProperty.call(FEEDBACK_CATEGORIES, category)) {
        return res.status(400).json({ error: "Invalid feedback category" });
      }
      const numericRating = Number(rating);
      if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
        return res.status(400).json({ error: "Rating must be an integer between 1 and 5" });
      }
      if (typeof subject !== "string" || subject.trim().length < 2 || subject.trim().length > 120) {
        return res.status(400).json({ error: "Subject must be between 2 and 120 characters" });
      }
      if (typeof message !== "string" || message.trim().length < 5 || message.trim().length > 1500) {
        return res.status(400).json({ error: "Message must be between 5 and 1500 characters" });
      }

      const senderEmail = req.user?.email || "unknown";
      const senderName = (req.user?.name || senderEmail.split("@")[0] || "LionStream User").slice(0, 100);
      const categoryLabel = FEEDBACK_CATEGORIES[category];
      const stars = "★".repeat(numericRating) + "☆".repeat(5 - numericRating);

      const safeSubject = escapeHtml(subject.trim());
      const safeMessage = escapeHtml(message.trim()).replace(/\n/g, "<br/>");
      const safeSenderName = escapeHtml(senderName);
      const safeSenderEmail = escapeHtml(senderEmail);
      const safeCategoryAr = escapeHtml(categoryLabel.ar);

      const result = await sendEmail({
        to: ADMIN_EMAIL,
        subject: `[LionStream رأيك يهمنا] ${categoryLabel.ar}: ${subject.trim()}`,
        text: [
          `مشاركة جديدة في قسم "رأيك يهمنا" على LionStream`,
          `النوع: ${categoryLabel.ar} (${categoryLabel.en})`,
          `التقييم: ${numericRating}/5`,
          `المرسل: ${senderName} (${senderEmail})`,
          `العنوان: ${subject.trim()}`,
          `الرسالة:\n${message.trim()}`,
        ].join("\n"),
        html: `
          <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #141414; color: #f5f5f5; padding: 24px; border-radius: 12px; border: 1px solid #2a2a2a;">
            <h2 style="color: #E50914; margin: 0 0 16px 0;">مشاركة جديدة — رأيك يهمنا (LionStream)</h2>
            <p style="margin: 6px 0; color: #d4d4d4;"><strong>النوع:</strong> ${safeCategoryAr}</p>
            <p style="margin: 6px 0; color: #facc15;"><strong>التقييم:</strong> ${stars} (${numericRating}/5)</p>
            <p style="margin: 6px 0; color: #d4d4d4;"><strong>المرسل:</strong> ${safeSenderName} &lt;${safeSenderEmail}&gt;</p>
            <hr style="border: 0; border-top: 1px solid #2a2a2a; margin: 16px 0;" />
            <h3 style="margin: 0 0 8px 0; color: #ffffff;">${safeSubject}</h3>
            <div style="background: #1f1f1f; padding: 14px; border-radius: 8px; line-height: 1.7; color: #e5e5e5;">
              ${safeMessage}
            </div>
          </div>
        `,
      });

      res.json({
        success: true,
        emailed: Boolean(result.success && !result.mock),
      });
    } catch (error) {
      console.error("Error in feedback notify endpoint:", error);
      res.status(500).json({ error: "Failed to process notification" });
    }
  }
);

// Notifications: New Movie Release (Verified Admin Only)
apiRouter.post(
  "/notifications/new-release",
  verifyFirebaseAuth,
  requireAdmin,
  async (req: AuthenticatedRequest, res) => {
    const { movieTitle, releaseDate, posterPath } = req.body ?? {};

    if (typeof movieTitle !== "string" || movieTitle.trim().length < 1 || movieTitle.trim().length > 200) {
      return res.status(400).json({ error: "Valid movie title is required" });
    }

    const safePosterPath =
      typeof posterPath === "string" && /^\/[a-zA-Z0-9_\-.]+\.(jpg|jpeg|png|webp)$/i.test(posterPath)
        ? posterPath
        : "";
    const safeTitle = escapeHtml(movieTitle.trim());
    const safeReleaseDate = escapeHtml(typeof releaseDate === "string" ? releaseDate.slice(0, 40) : "today");
    const safeAppUrl =
      process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)
        ? escapeHtml(process.env.APP_URL)
        : "#";

    try {
      const usersSnap = await firestore.collection("users").limit(50).get();
      const notifications = [];

      for (const doc of usersSnap.docs) {
        const userData = doc.data();
        if (typeof userData.email === "string" && userData.email.includes("@")) {
          notifications.push(
            sendEmail({
              to: userData.email,
              subject: `New Release: ${movieTitle.trim()}`,
              text: `Exciting news! ${movieTitle.trim()} is now available on LionStream starting from ${safeReleaseDate}.`,
              html: `
                <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background: #141414; color: white; padding: 20px; border-radius: 8px;">
                  <h1 style="color: #E50914;">New Release Alert!</h1>
                  <p>Exciting news! <strong>${safeTitle}</strong> is now available on our platform.</p>
                  ${safePosterPath ? `<img src="https://image.tmdb.org/t/p/w500${safePosterPath}" style="width: 100%; border-radius: 8px; margin: 10px 0;" />` : ""}
                  <div style="margin-top: 20px;">
                    <a href="${safeAppUrl}" style="background: #E50914; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-weight: bold;">Watch Now</a>
                  </div>
                </div>
              `,
            })
          );
        }
      }

      await Promise.allSettled(notifications);
      res.json({ success: true, message: `Sent ${notifications.length} notifications` });
    } catch (error) {
      console.error("Error sending release notifications:", error);
      res.status(500).json({ error: "Failed to send notifications" });
    }
  }
);

// Stream Orchestration (Strict Input Validation + No Unauthenticated User IDOR)
apiRouter.post("/stream/find-and-resolve", streamResolveLimiter, async (req, res) => {
  const { title, year, tmdbId, type } = req.body ?? {};

  if (typeof title !== "string" || title.trim().length < 1 || title.trim().length > 200) {
    return res.status(400).json({ error: "Valid movie title is required" });
  }
  const normalizedTmdbId = String(tmdbId ?? "").trim();
  if (!/^\d{1,10}$/.test(normalizedTmdbId)) {
    return res.status(400).json({ error: "Valid numeric TMDB ID is required" });
  }
  const normalizedType = type === "tv" ? "tv" : "movie";
  const safeYear =
    year !== undefined && /^\d{4}$/.test(String(year).trim())
      ? String(year).trim()
      : undefined;

  try {
    const effectiveRdKey = process.env.REAL_DEBRID_API_KEY;
    const activeRdService = effectiveRdKey ? new RealDebridService(effectiveRdKey) : null;

    const searchTitles = [title.trim()];
    const tmdbApiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY;
    if (tmdbApiKey && tmdbApiKey.length >= 10) {
      try {
        const url = `https://api.themoviedb.org/3/${normalizedType}/${normalizedTmdbId}`;
        const tmdbRes = await axios.get(url, {
          params: { api_key: tmdbApiKey, language: "en" },
          timeout: 8000,
        });
        if (tmdbRes.data.title) searchTitles.push(tmdbRes.data.title);
        if (tmdbRes.data.original_title) searchTitles.push(tmdbRes.data.original_title);
        if (tmdbRes.data.name) searchTitles.push(tmdbRes.data.name);
      } catch (e: any) {
        console.error(`[TMDB] Error for ${normalizedTmdbId}:`, e.message);
      }
    }

    let torrents: any[] = [];
    for (const t of searchTitles.slice(0, 3)) {
      const searchTitle = safeYear ? `${t} ${safeYear}` : t;
      try {
        const results = await torrentSearch.search(searchTitle, "Movies", 3);
        torrents = [...torrents, ...results];
      } catch (tErr) {
        console.warn("Torrent search error:", tErr);
      }
    }

    const seenMagnets = new Set();
    torrents = torrents.filter((t) => {
      if (!t.magnet || seenMagnets.has(t.magnet)) return false;
      seenMagnets.add(t.magnet);
      return true;
    });

    if (torrents.length === 0) {
      return res.status(404).json({ error: "No torrents found" });
    }

    if (activeRdService) {
      try {
        const streamUrl = await activeRdService.resolveMagnet(torrents[0].magnet);
        return res.json({
          success: true,
          streamUrl,
          message: "Stream resolved via Real-Debrid",
        });
      } catch (rdError: any) {
        console.warn("Real-Debrid resolution failed, falling back to magnet:", rdError.message);
      }
    }

    return res.json({
      success: true,
      streamUrl: torrents[0].magnet,
      message: activeRdService ? "RD resolution failed, showing magnet link" : "Magnet link found",
    });
  } catch (error) {
    console.error("Stream resolution error:", error);
    res.status(500).json({ error: "Failed to resolve stream" });
  }
});

// Mount router under both /api and / to ensure seamless compatibility with Vercel rewrites and standard Express
app.use("/api", apiRouter);
app.use("/", apiRouter);

// Start standalone dev server or container server (when not running as Vercel serverless function)
export async function startServer() {
  const PORT = 3000;

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

// Only auto-start listen server when not running in Vercel Serverless environment
if (!process.env.VERCEL) {
  startServer();
}

export default app;
