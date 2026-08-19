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

// Configure Torrent Search safely
try {
  torrentSearch.enablePublicProviders();
} catch (e) {
  console.warn("Could not enable torrent providers:", e);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin with safe fallback for Vercel
let firebaseConfig: any = {
  projectId: "ai-studio-6d6bcc23-2599-4ab7-b04b-1b72c14604e2",
  firestoreDatabaseId: "ai-studio-6d6bcc23-2599-4ab7-b04b-1b72c14604e2",
};

try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  }
} catch (e) {
  console.warn("[Firebase Admin] Could not read firebase-applet-config.json, using defaults.");
}

const projectId = process.env.FIREBASE_PROJECT_ID || firebaseConfig.projectId;
const databaseId = process.env.FIRESTORE_DATABASE_ID || firebaseConfig.firestoreDatabaseId;

if (admin.apps.length === 0) {
  try {
    console.log(`[Firebase Admin] Initializing for Project ID: ${projectId}`);
    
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
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
        projectId,
      });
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

export const app = express();

app.use(cors());
app.use(express.json());

// Custom security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader(
    "Content-Security-Policy",
    "default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; " +
    "frame-src *; " +
    "script-src * 'unsafe-inline' 'unsafe-eval'; " +
    "connect-src *;"
  );
  next();
});

// Router for all API routes
export const apiRouter = express.Router();

// Health Check
apiRouter.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Geolocation Info (compatible with Vercel and local Express)
apiRouter.get("/info/location", (req, res) => {
  const country = req.headers["x-vercel-ip-country"] || "Egypt";
  const city = req.headers["x-vercel-ip-city"] || "Cairo";
  const timezone = req.headers["x-vercel-ip-timezone"] || "Africa/Cairo";
  
  res.json({
    timezone,
    country,
    city,
    ip: req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress,
    source: process.env.VERCEL ? "vercel-edge" : "express-server"
  });
});

// Access: Ad reward
apiRouter.post("/access/ad-reward", async (req, res) => {
  const { userId } = req.body;
  if (!userId) {
    return res.status(400).json({ error: "User ID is required" });
  }
  
  try {
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
    
    try {
      const userRef = firestore.collection("users").doc(userId);
      await userRef.set({
        temporaryAccessUntil: expiresAt.toISOString(),
        lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      console.log(`Backend: Granted 1 hour access to user: ${userId}`);
    } catch (dbError) {
      console.warn("Backend Firestore update failed, client will handle it:", dbError);
    }
    
    res.json({ 
      success: true, 
      message: "Access granted for 1 hour",
      expiresAt: expiresAt.toISOString() 
    });
  } catch (error) {
    console.error("Error in ad-reward endpoint:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Notifications: New Movie Release
apiRouter.post("/notifications/new-release", async (req, res) => {
  const { movieTitle, releaseDate, posterPath } = req.body;
  
  if (!movieTitle) {
    return res.status(400).json({ error: "Movie title is required" });
  }

  try {
    const usersSnap = await firestore.collection("users").limit(50).get();
    const notifications = [];

    for (const doc of usersSnap.docs) {
      const userData = doc.data();
      if (userData.email) {
        notifications.push(
          sendEmail({
            to: userData.email,
            subject: `New Release: ${movieTitle}`,
            text: `Exciting news! ${movieTitle} is now available on our platform starting from ${releaseDate || 'today'}. Log in now to watch it!`,
            html: `
              <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; background: #141414; color: white; padding: 20px; border-radius: 8px;">
                <h1 style="color: #E50914;">New Release Alert!</h1>
                <p>Exciting news! <strong>${movieTitle}</strong> is now available on our platform.</p>
                ${posterPath ? `<img src="https://image.tmdb.org/t/p/w500${posterPath}" style="width: 100%; border-radius: 8px; margin: 10px 0;" />` : ''}
                <div style="margin-top: 20px;">
                  <a href="${process.env.APP_URL || '#'}" style="background: #E50914; color: white; padding: 10px 20px; text-decoration: none; border-radius: 4px; font-weight: bold;">Watch Now</a>
                </div>
              </div>
            `
          })
        );
      }
    }

    await Promise.allSettled(notifications);
    res.json({ success: true, message: `Sent ${notifications.length} notifications for ${movieTitle}` });
  } catch (error) {
    console.error("Error sending release notifications:", error);
    res.status(500).json({ error: "Failed to send notifications" });
  }
});

// Stream Orchestration
apiRouter.post("/stream/find-and-resolve", async (req, res) => {
  const { title, year, tmdbId, type, userId } = req.body;
  
  if (!title || !tmdbId) {
    return res.status(400).json({ error: "Movie title and TMDB ID are required" });
  }

  try {
      let userRdKey = null;
      if (userId && firestore) {
        try {
          const userDoc = await firestore.collection("users").doc(userId).get();
          if (userDoc.exists) {
            const userData = userDoc.data();
            if (userData?.realDebridApiKey) {
              userRdKey = userData.realDebridApiKey;
            }
          }
        } catch (e: any) {
          console.error(`[Firestore] Error fetching RD key: ${e.message}`);
        }
      }

      const effectiveRdKey = userRdKey || process.env.REAL_DEBRID_API_KEY;
      const activeRdService = effectiveRdKey ? new RealDebridService(effectiveRdKey) : null;

      let searchTitles = [title];
      const tmdbApiKey = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY;
      if (tmdbApiKey && tmdbApiKey.length >= 10) {
          try {
              const url = `https://api.themoviedb.org/3/${type || 'movie'}/${tmdbId}`;
              const tmdbRes = await axios.get(url, {
                  params: { api_key: tmdbApiKey, language: 'en' }
              });
              if (tmdbRes.data.title) searchTitles.push(tmdbRes.data.title);
              if (tmdbRes.data.original_title) searchTitles.push(tmdbRes.data.original_title);
              if (tmdbRes.data.name) searchTitles.push(tmdbRes.data.name);
          } catch (e: any) {
              console.error(`[TMDB] Error for ${tmdbId}:`, e.message);
          }
      }
      
      let torrents: any[] = [];
      for (const t of searchTitles) {
          const searchTitle = year ? `${t} ${year}` : t;
          try {
            const results = await torrentSearch.search(searchTitle, 'Movies', 3);
            torrents = [...torrents, ...results];
          } catch (tErr) {
            console.warn("Torrent search error:", tErr);
          }
      }
      
      const seenMagnets = new Set();
      torrents = torrents.filter(t => {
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
                message: userRdKey ? "Stream resolved via your Real-Debrid account" : "Stream resolved via system Real-Debrid"
            });
          } catch (rdError: any) {
            console.warn("Real-Debrid resolution failed, falling back to magnet:", rdError.message);
          }
      }
      
      return res.json({
          success: true,
          streamUrl: torrents[0].magnet,
          message: activeRdService ? "RD resolution failed, showing magnet link" : "Magnet link found, RD not configured"
      });
  } catch (error) {
      console.error("Stream resolution error:", error);
      res.status(500).json({ error: "Failed to resolve stream" });
  }
});

// Paymob Payment Initialization
apiRouter.post("/payment/paymob/init", async (req, res) => {
  const { userId, amountCents = "3000" } = req.body;
  
  if (!userId) {
    return res.status(400).json({ error: "User ID is required" });
  }

  try {
    const PAYMOB_API_KEY = process.env.PAYMOB_API_KEY;
    const PAYMOB_INTEGRATION_ID = process.env.PAYMOB_INTEGRATION_ID;
    const PAYMOB_IFRAME_ID = process.env.PAYMOB_IFRAME_ID;

    if (!PAYMOB_API_KEY || !PAYMOB_INTEGRATION_ID || !PAYMOB_IFRAME_ID) {
      return res.status(500).json({ error: "Paymob credentials not configured on server" });
    }

    const authResponse = await axios.post("https://accept.paymob.com/api/auth/tokens", {
      api_key: PAYMOB_API_KEY
    });
    const token = authResponse.data.token;

    const orderResponse = await axios.post("https://accept.paymob.com/api/ecommerce/orders", {
      auth_token: token,
      delivery_needed: "false",
      amount_cents: amountCents,
      currency: "EGP",
      items: []
    });
    const orderId = orderResponse.data.id;

    const paymentKeyResponse = await axios.post("https://accept.paymob.com/api/acceptance/payment_keys", {
      auth_token: token,
      amount_cents: amountCents,
      expiration: 3600,
      order_id: orderId,
      billing_data: {
        apartment: "NA",
        email: "user@cinestream.com", 
        floor: "NA",
        first_name: "CineStream",
        street: "NA",
        building: "NA",
        phone_number: "+201000000000",
        shipping_method: "NA",
        postal_code: "NA",
        city: "NA",
        country: "NA",
        last_name: userId,
        state: "NA"
      },
      currency: "EGP",
      integration_id: PAYMOB_INTEGRATION_ID
    });

    const paymentKey = paymentKeyResponse.data.token;
    const iframeUrl = `https://accept.paymob.com/api/acceptance/iframes/${PAYMOB_IFRAME_ID}?payment_token=${paymentKey}`;
    
    res.json({ success: true, iframeUrl, orderId });
  } catch (error: any) {
    console.error("Paymob init error:", error?.response?.data || error.message);
    res.status(500).json({ error: "Failed to initialize payment" });
  }
});

// Paymob Webhook (Processed Callback)
apiRouter.post("/payment/paymob/webhook", async (req, res) => {
  try {
    const transaction = req.body?.obj;
    if (transaction && transaction.success === true) {
      const userId = transaction.order.billing_data.last_name; 
      const amountCents = Number(transaction.amount_cents);
      
      let daysToAdd = 30;
      if (amountCents === 15000) {
        daysToAdd = 180;
      } else if (amountCents === 25000) {
        daysToAdd = 365;
      }
      
      const userRef = firestore.collection("users").doc(userId);
      await userRef.set({
        isPremium: true,
        premiumUntil: new Date(Date.now() + daysToAdd * 24 * 60 * 60 * 1000).toISOString(),
        lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      
      console.log(`Payment successful. Upgraded user: ${userId} for ${daysToAdd} days`);
    }
    res.status(200).send("OK");
  } catch (error) {
    console.error("Webhook error:", error);
    res.status(500).send("Error");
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
    app.get("*", (req, res) => {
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
