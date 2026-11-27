/* =========================================================
   AWANOUSH'SHOP — Serveur
   Lancer : npm start   →   http://localhost:3000  (admin : /admin)
   ========================================================= */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

// Charge le fichier .env s'il existe (sans dépendance externe)
const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith("#") && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

const express = require("express");
const createStore = require("./db");

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const SECRET = process.env.SESSION_SECRET || crypto.createHash("sha256").update("awanoush:" + ADMIN_PASSWORD).digest("hex");
const CATEGORIES = ["chaussures", "sacs", "homme", "accessoires"];
const BADGES = ["", "Nouveau", "Promo", "Best-seller"];
const STATUSES = ["nouvelle", "confirmée", "payée", "expédiée", "livrée", "annulée"];
const PAYMENTS = ["Orange Money", "MTN MoMo", "Moov Money", "Wave", "Paiement à la livraison"];

if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
  console.warn("⚠️  ADMIN_PASSWORD manquant ou trop court (8 caractères minimum) : la page admin est désactivée.");
}

/* ---------------- Utilitaires ---------------- */
const str = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const newOrderId = () => {
  const d = new Date();
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, "");
  return `AWN-${ymd}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
};

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}
function verify(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const data = JSON.parse(Buffer.from(body, "base64url").toString());
  return data.exp > Date.now() ? data : null;
}

/* Nettoie et valide un produit envoyé depuis l'admin */
function cleanProduct(b) {
  const p = {
    brand: str(b.brand, 60),
    name: str(b.name, 120),
    category: CATEGORIES.includes(b.category) ? b.category : "",
    price: int(b.price),
    oldPrice: b.oldPrice === "" || b.oldPrice == null ? null : int(b.oldPrice),
    badge: BADGES.includes(b.badge) ? b.badge : "",
    description: str(b.description, 2000),
    sizes: (Array.isArray(b.sizes) ? b.sizes : []).map((s) => str(s, 20)).filter(Boolean).slice(0, 20),
    colors: (Array.isArray(b.colors) ? b.colors : []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 10),
    stock: b.stock === "" || b.stock == null ? null : int(b.stock),
    visible: b.visible !== false,
  };
  const img = typeof b.image === "string" ? b.image.trim() : "";
  if (/^https:\/\/[^\s"'<>]+$/i.test(img) && img.length < 2000) p.image = img;
  else if (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(img) && img.length < 1_500_000) p.image = img;
  else p.image = "";
  if (!p.sizes.length) p.sizes = ["Unique"];
  if (!p.colors.length) p.colors = ["#141414"];
  const errors = [];
  if (!p.name) errors.push("nom");
  if (!p.category) errors.push("catégorie");
  if (p.price === null || p.price === 0) errors.push("prix");
  if (!p.image) errors.push("photo");
  return { p, errors };
}

/* Les photos envoyées depuis l'admin sont stockées en base (data:image…).
   On ne les met pas dans les listes JSON (trop lourd) : on donne une adresse
   /api/img/<id> qui renvoie l'image, mise en cache par le navigateur. */
function toPublic(p) {
  if (!p || typeof p.image !== "string" || !p.image.startsWith("data:")) return p;
  const v = crypto.createHash("sha1").update(p.image).digest("hex").slice(0, 10);
  return { ...p, image: `/api/img/${encodeURIComponent(p.id)}?v=${v}` };
}

/* ---------------- Application ---------------- */
// La base se connecte à la première requête puis reste ouverte
// (fonctionne en serveur classique comme sur Vercel).
let storePromise = null;
const getStore = () => (storePromise ??= createStore().catch((e) => { storePromise = null; throw e; }));
let store;

const app = express();
{
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "3mb" }));
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  app.use("/api", async (req, res, next) => {
    try {
      store = await getStore();
      next();
    } catch (e) {
      console.error("Base de données indisponible :", e.message);
      res.status(503).json({ error: "Service momentanément indisponible, réessayez dans un instant." });
    }
  });

  /* ---------- API publique ---------- */
  app.get("/api/settings", wrap(async (req, res) => {
    res.json(await store.getSettings());
  }));

  app.get("/api/products", wrap(async (req, res) => {
    res.json((await store.listProducts()).map(toPublic));
  }));

  app.get("/api/img/:id", wrap(async (req, res) => {
    const p = await store.getProduct(req.params.id);
    const m = p && typeof p.image === "string" && p.image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) return res.status(404).end();
    res.setHeader("Content-Type", m[1]);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.send(Buffer.from(m[2], "base64"));
  }));

  // Limite simple anti-abus : 10 commandes / 10 min par adresse IP
  const orderHits = new Map();
  app.post("/api/orders", wrap(async (req, res) => {
    const now = Date.now();
    const hits = (orderHits.get(req.ip) || []).filter((t) => now - t < 10 * 60e3);
    if (hits.length >= 10) return res.status(429).json({ error: "Trop de commandes, réessayez dans quelques minutes." });
    hits.push(now);
    orderHits.set(req.ip, hits);

    const c = req.body.customer || {};
    const customer = {
      name: str(c.name, 80),
      phone: str(c.phone, 30),
      city: str(c.city, 80),
      address: str(c.address, 200),
      payment: PAYMENTS.includes(c.payment) ? c.payment : "",
      note: str(c.note, 500),
    };
    if (!customer.name || !customer.phone || !customer.city || !customer.address || !customer.payment) {
      return res.status(400).json({ error: "Merci de remplir tous les champs obligatoires." });
    }
    if (!/^[+\d][\d\s().-]{6,}$/.test(customer.phone)) {
      return res.status(400).json({ error: "Numéro de téléphone invalide." });
    }

    const raw = Array.isArray(req.body.items) ? req.body.items.slice(0, 50) : [];
    const items = [];
    for (const it of raw) {
      // Le prix vient TOUJOURS de la base, jamais du navigateur
      const p = await store.getProduct(str(it.id, 40));
      const qty = int(it.qty);
      if (!p || p.visible === false || !qty || qty > 99) continue;
      if (typeof p.stock === "number" && qty > p.stock) {
        return res.status(409).json({ error: p.stock === 0 ? `« ${p.name} » est en rupture de stock.` : `Il ne reste que ${p.stock} « ${p.name} ».` });
      }
      const size = p.sizes.includes(it.size) ? it.size : p.sizes[0];
      const color = p.colors.includes(it.color) ? it.color : p.colors[0];
      items.push({ id: p.id, brand: p.brand || "", name: p.name, price: p.price, size, color, qty, image: toPublic(p).image });
    }
    if (!items.length) return res.status(400).json({ error: "Votre panier est vide ou les produits ne sont plus disponibles." });

    const settings = await store.getSettings();
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    const delivery = subtotal >= settings.freeDeliveryFrom ? 0 : settings.deliveryFee;
    const order = {
      id: newOrderId(),
      createdAt: Date.now(),
      status: "nouvelle",
      customer,
      items,
      subtotal,
      delivery,
      total: subtotal + delivery,
      channel: req.body.channel === "whatsapp" ? "whatsapp" : "site",
      adminNote: "",
    };
    await store.createOrder(order);

    // Décrémente le stock si suivi
    for (const i of items) {
      const p = await store.getProduct(i.id);
      if (p && typeof p.stock === "number") await store.updateProduct(p.id, { stock: Math.max(0, p.stock - i.qty) });
    }

    console.log(`🛍️  Nouvelle commande ${order.id} — ${order.total} FCFA — ${customer.name}`);
    res.status(201).json({ order, paymentNumber: settings.mobileMoney?.[customer.payment] || "" });
  }));

  /* ---------- Admin : connexion ---------- */
  const loginFails = new Map();
  app.post("/api/admin/login", wrap(async (req, res) => {
    if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
      return res.status(503).json({ error: "Admin désactivé : définissez ADMIN_PASSWORD (8 caractères min.) sur le serveur." });
    }
    const f = loginFails.get(req.ip) || { n: 0, until: 0 };
    if (f.until > Date.now()) return res.status(429).json({ error: "Trop d'essais. Réessayez dans 15 minutes." });

    const given = crypto.createHash("sha256").update(String(req.body.password || "")).digest();
    const real = crypto.createHash("sha256").update(ADMIN_PASSWORD).digest();
    if (!crypto.timingSafeEqual(given, real)) {
      f.n++;
      if (f.n >= 5) { f.until = Date.now() + 15 * 60e3; f.n = 0; }
      loginFails.set(req.ip, f);
      return res.status(401).json({ error: "Mot de passe incorrect." });
    }
    loginFails.delete(req.ip);
    res.json({ token: sign({ role: "admin", exp: Date.now() + 7 * 24 * 3600e3 }) });
  }));

  const auth = (req, res, next) => {
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    if (!verify(token)) return res.status(401).json({ error: "Session expirée, reconnectez-vous." });
    next();
  };

  /* ---------- Admin : commandes ---------- */
  app.get("/api/admin/orders", auth, wrap(async (req, res) => res.json(await store.listOrders())));

  app.patch("/api/admin/orders/:id", auth, wrap(async (req, res) => {
    const patch = {};
    if (req.body.status !== undefined) {
      if (!STATUSES.includes(req.body.status)) return res.status(400).json({ error: "Statut invalide." });
      patch.status = req.body.status;
    }
    if (req.body.adminNote !== undefined) patch.adminNote = str(req.body.adminNote, 1000);
    const o = await store.updateOrder(req.params.id, patch);
    if (!o) return res.status(404).json({ error: "Commande introuvable." });
    res.json(o);
  }));

  app.delete("/api/admin/orders/:id", auth, wrap(async (req, res) => {
    res.json({ ok: await store.deleteOrder(req.params.id) });
  }));

  /* ---------- Admin : produits ---------- */
  app.get("/api/admin/products", auth, wrap(async (req, res) => res.json((await store.listProducts(true)).map(toPublic))));

  app.post("/api/admin/products", auth, wrap(async (req, res) => {
    const { p, errors } = cleanProduct(req.body);
    if (errors.length) return res.status(400).json({ error: "Champs manquants : " + errors.join(", ") });
    p.id = "p" + crypto.randomBytes(5).toString("hex");
    res.status(201).json(toPublic(await store.createProduct(p)));
  }));

  app.put("/api/admin/products/:id", auth, wrap(async (req, res) => {
    const existing = await store.getProduct(req.params.id);
    if (!existing) return res.status(404).json({ error: "Produit introuvable." });
    // Photo inchangée : l'admin renvoie l'adresse /api/img/…, on garde l'image en base
    const body = { ...req.body };
    if (typeof body.image === "string" && body.image.startsWith("/api/img/")) body.image = existing.image;
    const { p, errors } = cleanProduct(body);
    if (errors.length) return res.status(400).json({ error: "Champs manquants : " + errors.join(", ") });
    res.json(toPublic(await store.updateProduct(req.params.id, p)));
  }));

  app.delete("/api/admin/products/:id", auth, wrap(async (req, res) => {
    res.json({ ok: await store.deleteProduct(req.params.id) });
  }));

  /* ---------- Admin : paramètres ---------- */
  app.put("/api/admin/settings", auth, wrap(async (req, res) => {
    const b = req.body;
    const s = {};
    if (b.whatsappNumber !== undefined) {
      const n = String(b.whatsappNumber).replace(/\D/g, "");
      if (n.length < 8) return res.status(400).json({ error: "Numéro WhatsApp invalide." });
      s.whatsappNumber = n;
    }
    if (b.phoneDisplay !== undefined) s.phoneDisplay = str(b.phoneDisplay, 40);
    if (b.city !== undefined) s.city = str(b.city, 80);
    if (b.deliveryFee !== undefined) s.deliveryFee = int(b.deliveryFee) ?? 0;
    if (b.freeDeliveryFrom !== undefined) s.freeDeliveryFrom = int(b.freeDeliveryFrom) ?? 0;
    if (b.mobileMoney && typeof b.mobileMoney === "object") {
      s.mobileMoney = {};
      for (const k of ["Orange Money", "MTN MoMo", "Moov Money", "Wave"]) s.mobileMoney[k] = str(b.mobileMoney[k], 30);
    }
    res.json(await store.updateSettings(s));
  }));

  /* ---------- Fichiers du site ----------
     En local / Render : servis par Express. Sur Vercel : servis directement
     depuis le dossier public/ (express.static est alors ignoré). */
  app.use((req, res, next) => (req.path === "/admin" ? res.redirect(301, "/admin/") : next()));
  app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"], maxAge: "1h" }));
  app.use("/api", (req, res) => res.status(404).json({ error: "Introuvable." }));
  app.use((req, res) => res.redirect("/"));

  app.use((err, req, res, next) => {
    if (err.type === "entity.too.large") return res.status(413).json({ error: "Image trop lourde." });
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Requête invalide." });
    console.error(err);
    res.status(500).json({ error: "Erreur serveur, réessayez." });
  });

}

// Vercel utilise l'application exportée ; ailleurs (PC, Render) on démarre le serveur.
module.exports = app;

if (!process.env.VERCEL) {
  getStore()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`\n✨ Awanoush'shop est en ligne : http://localhost:${PORT}`);
        console.log(`🔐 Espace admin : http://localhost:${PORT}/admin\n`);
      });
    })
    .catch((e) => {
      console.error("Impossible de démarrer le serveur :", e.message);
      process.exit(1);
    });
}
