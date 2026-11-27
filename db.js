/* =========================================================
   Stockage des données
   - Sans MONGODB_URI : fichier local data/db.json (pour tester sur votre PC)
   - Avec MONGODB_URI : base MongoDB Atlas (pour le site en ligne)
   ========================================================= */
const fs = require("fs");
const path = require("path");
const SEED_PRODUCTS = require("./seed-products");

const DEFAULT_SETTINGS = {
  whatsappNumber: "2250789588767",
  phoneDisplay: "+225 07 89 58 87 67",
  city: "Abidjan, Côte d'Ivoire",
  deliveryFee: 1500,
  freeDeliveryFrom: 50000,
  // Numéros affichés au client pour payer. Vide = « nous vous envoyons le numéro sur WhatsApp ».
  mobileMoney: { "Orange Money": "", "MTN MoMo": "", "Moov Money": "", Wave: "" },
};

const clone = (x) => JSON.parse(JSON.stringify(x));

/* ---------------- Fichier local ---------------- */
class FileStore {
  constructor(file) {
    this.file = file;
  }
  async init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    if (fs.existsSync(this.file)) {
      this.data = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } else {
      this.data = { products: clone(SEED_PRODUCTS).map((p) => ({ visible: true, ...p })), orders: [], settings: DEFAULT_SETTINGS };
      this.save();
    }
    this.data.settings = { ...DEFAULT_SETTINGS, ...this.data.settings };
    console.log("📁 Stockage : fichier local", this.file);
  }
  save() {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
  async listProducts(all = false) {
    return clone(this.data.products.filter((p) => all || p.visible !== false));
  }
  async getProduct(id) {
    const p = this.data.products.find((x) => x.id === id);
    return p ? clone(p) : null;
  }
  async createProduct(p) {
    this.data.products.unshift(p);
    this.save();
    return clone(p);
  }
  async updateProduct(id, patch) {
    const p = this.data.products.find((x) => x.id === id);
    if (!p) return null;
    Object.assign(p, patch, { id });
    this.save();
    return clone(p);
  }
  async deleteProduct(id) {
    const n = this.data.products.length;
    this.data.products = this.data.products.filter((x) => x.id !== id);
    this.save();
    return this.data.products.length < n;
  }
  async createOrder(o) {
    this.data.orders.unshift(o);
    this.save();
    return clone(o);
  }
  async listOrders() {
    return clone(this.data.orders);
  }
  async updateOrder(id, patch) {
    const o = this.data.orders.find((x) => x.id === id);
    if (!o) return null;
    Object.assign(o, patch, { id });
    this.save();
    return clone(o);
  }
  async deleteOrder(id) {
    const n = this.data.orders.length;
    this.data.orders = this.data.orders.filter((x) => x.id !== id);
    this.save();
    return this.data.orders.length < n;
  }
  async getSettings() {
    return clone(this.data.settings);
  }
  async updateSettings(s) {
    this.data.settings = { ...this.data.settings, ...s };
    this.save();
    return clone(this.data.settings);
  }
}

/* ---------------- MongoDB ---------------- */
class MongoStore {
  constructor(uri) {
    this.uri = uri;
  }
  async init() {
    const { MongoClient } = require("mongodb");
    this.client = new MongoClient(this.uri);
    await this.client.connect();
    const db = this.client.db(process.env.MONGODB_DB || "awanoush");
    this.products = db.collection("products");
    this.orders = db.collection("orders");
    this.settings = db.collection("settings");
    await this.products.createIndex({ id: 1 }, { unique: true });
    await this.orders.createIndex({ id: 1 }, { unique: true });
    await this.orders.createIndex({ createdAt: -1 });
    if ((await this.settings.countDocuments()) === 0) {
      await this.settings.insertOne({ _id: "main", ...DEFAULT_SETTINGS });
      await this.products.insertMany(clone(SEED_PRODUCTS).map((p, i) => ({ visible: true, ...p, createdAt: Date.now() - i })));
    }
    console.log("🍃 Stockage : MongoDB");
  }
  async listProducts(all = false) {
    return this.products.find(all ? {} : { visible: { $ne: false } }, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
  }
  async getProduct(id) {
    return this.products.findOne({ id }, { projection: { _id: 0 } });
  }
  async createProduct(p) {
    await this.products.insertOne({ ...p, createdAt: Date.now() });
    return this.getProduct(p.id);
  }
  async updateProduct(id, patch) {
    delete patch._id;
    const r = await this.products.findOneAndUpdate({ id }, { $set: { ...patch, id } }, { returnDocument: "after", projection: { _id: 0 } });
    return r && r.value !== undefined ? r.value : r;
  }
  async deleteProduct(id) {
    return (await this.products.deleteOne({ id })).deletedCount > 0;
  }
  async createOrder(o) {
    await this.orders.insertOne({ ...o });
    return o;
  }
  async listOrders() {
    return this.orders.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).limit(1000).toArray();
  }
  async updateOrder(id, patch) {
    const r = await this.orders.findOneAndUpdate({ id }, { $set: { ...patch, id } }, { returnDocument: "after", projection: { _id: 0 } });
    return r && r.value !== undefined ? r.value : r;
  }
  async deleteOrder(id) {
    return (await this.orders.deleteOne({ id })).deletedCount > 0;
  }
  async getSettings() {
    const s = await this.settings.findOne({ _id: "main" }, { projection: { _id: 0 } });
    return { ...DEFAULT_SETTINGS, ...s };
  }
  async updateSettings(s) {
    await this.settings.updateOne({ _id: "main" }, { $set: s }, { upsert: true });
    return this.getSettings();
  }
}

module.exports = async function createStore() {
  if (process.env.VERCEL && !process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI manquant : sur Vercel, une base MongoDB est obligatoire (aucun fichier ne peut être enregistré).");
  }
  const store = process.env.MONGODB_URI
    ? new MongoStore(process.env.MONGODB_URI)
    : new FileStore(path.join(__dirname, "data", "db.json"));
  await store.init();
  return store;
};
