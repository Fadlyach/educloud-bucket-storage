require("dotenv").config();
const express = require("express");
const helmet = require("helmet");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;

// Gunakan /tmp saat berjalan di Vercel karena filesystem utama read-only
const BASE_WRITABLE = process.env.VERCEL ? "/tmp" : ROOT;
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(BASE_WRITABLE, "data"));
const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || path.join(BASE_WRITABLE, "storage"));
const DB_FILE = path.join(DATA_DIR, "buckets.json");
const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || 20);
const ALLOWED_EXT = new Set([".pdf", ".docx", ".xlsx", ".jpg", ".jpeg"]);

const DEFAULT_BUCKETS = [
  { id: "bucket-akademik", name: "bucket-akademik", description: "Penyimpanan data mahasiswa", folders: ["Data_Mahasiswa", "Data_Nilai", "Kartu_Rencana_Studi", "Transkrip_Nilai"] },
  { id: "bucket-dosen", name: "bucket-dosen", description: "Penyimpanan data dosen", folders: ["Data_Dosen", "RPS", "Materi_Pengajaran"] },
  { id: "bucket-materi", name: "bucket-materi", description: "Penyimpanan materi perkuliahan", folders: ["Materi_Kuliah", "Modul_Praktikum", "Presentasi"] },
  { id: "bucket-administrasi", name: "bucket-administrasi", description: "Dokumen administrasi", folders: ["Surat_Menyurat", "Keuangan", "Akreditasi"] },
  { id: "bucket-arsip", name: "bucket-arsip", description: "Penyimpanan arsip akademik", folders: ["Arsip_Akademik", "Arsip_Kegiatan", "Arsip_Lulusan"] }
];

try {
  for (const dir of [DATA_DIR, STORAGE_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(
      DB_FILE,
      JSON.stringify({ buckets: DEFAULT_BUCKETS.map(b => ({ ...b, createdAt: new Date().toISOString() })) }, null, 2)
    );
  }
} catch (err) {
  console.warn("Inisialisasi direktori:", err.message);
}

function readDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return { buckets: DEFAULT_BUCKETS.map(b => ({ ...b, createdAt: new Date().toISOString() })) };
  }
}

function writeDB(db) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function safeName(value) {
  return String(value || "").trim().replace(/[^a-zA-Z0-9 _.-]/g, "").replace(/\s+/g, "_").slice(0, 70);
}

function bucketPath(bucketId) {
  if (!/^bucket-[a-z0-9-]+$/.test(bucketId)) throw new Error("ID bucket tidak valid.");
  return path.join(STORAGE_DIR, bucketId);
}

function ensureBucketFolders(bucket) {
  try {
    const root = bucketPath(bucket.id);
    fs.mkdirSync(root, { recursive: true });
    for (const folder of bucket.folders || []) {
      fs.mkdirSync(path.join(root, folder), { recursive: true });
    }
  } catch (err) {
    console.warn("Skip mkdir:", err.message);
  }
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  try {
    if (!token) throw new Error("Token tidak ditemukan");
    jwt.verify(token, process.env.JWT_SECRET || "development-only-change-this-secret");
    next();
  } catch {
    res.status(401).json({ error: "Sesi tidak valid. Silakan login kembali." });
  }
}

function getBucket(id) {
  return readDB().buckets.find(b => b.id === id);
}

function getFiles(bucket) {
  const results = [];
  const root = bucketPath(bucket.id);
  function walk(dir, relative = "") {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.posix.join(relative, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else {
        const stat = fs.statSync(full);
        results.push({
          name: entry.name,
          folder: relative || "",
          path: rel,
          size: stat.size,
          modifiedAt: stat.mtime.toISOString()
        });
      }
    }
  }
  walk(root);
  return results;
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(ROOT, "public")));
app.use("/api/login", rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false }));

app.post("/api/login", (req, res) => {
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "admin123";
  if (req.body.username !== username || req.body.password !== password) {
    return res.status(401).json({ error: "Username atau password salah." });
  }
  const token = jwt.sign(
    { username },
    process.env.JWT_SECRET || "development-only-change-this-secret",
    { expiresIn: "8h" }
  );
  res.json({ token, username });
});

app.get("/api/buckets", requireAuth, (req, res) => {
  const buckets = readDB().buckets.map(b => ({ ...b, fileCount: getFiles(b).length }));
  res.json({ buckets });
});

app.post("/api/buckets", requireAuth, (req, res) => {
  const name = safeName(req.body.name).toLowerCase();
  if (!name || !/^[a-z0-9][a-z0-9-]{2,48}$/.test(name)) {
    return res.status(400).json({ error: "Nama bucket gunakan huruf kecil, angka, dan tanda hubung (3–49 karakter)." });
  }
  const id = name.startsWith("bucket-") ? name : `bucket-${name}`;
  const db = readDB();
  if (db.buckets.some(b => b.id === id)) return res.status(409).json({ error: "Bucket sudah tersedia." });
  const bucket = { id, name: id, description: "Bucket baru", folders: [], createdAt: new Date().toISOString() };
  db.buckets.push(bucket);
  writeDB(db);
  ensureBucketFolders(bucket);
  res.status(201).json({ bucket });
});

app.delete("/api/buckets/:id", requireAuth, (req, res) => {
  const db = readDB();
  const index = db.buckets.findIndex(b => b.id === req.params.id);
  if (index < 0) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const [removed] = db.buckets.splice(index, 1);
  writeDB(db);
  fs.rmSync(bucketPath(removed.id), { recursive: true, force: true });
  res.json({ message: `Bucket ${removed.name} dan seluruh isinya berhasil dihapus.` });
});

app.get("/api/buckets/:id/files", requireAuth, (req, res) => {
  const bucket = getBucket(req.params.id);
  if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const folder = String(req.query.folder || "");
  const files = getFiles(bucket).filter(f => f.folder === folder);
  res.json({ files });
});

app.post("/api/buckets/:id/folders", requireAuth, (req, res) => {
  const bucket = getBucket(req.params.id);
  if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const folder = safeName(req.body.name);
  if (!folder || folder.includes(".") || folder.includes("/") || folder.includes("\\")) {
    return res.status(400).json({ error: "Nama folder tidak valid." });
  }
  const db = readDB();
  const current = db.buckets.find(b => b.id === bucket.id);
  if (current.folders.includes(folder)) return res.status(409).json({ error: "Folder sudah ada." });
  current.folders.push(folder);
  writeDB(db);
  fs.mkdirSync(path.join(bucketPath(bucket.id), folder), { recursive: true });
  res.status(201).json({ folder });
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      try {
        const bucket = getBucket(req.params.id);
        if (!bucket) return cb(new Error("Bucket tidak ditemukan."));
        const folder = String(req.body.folder || "");
        const allowedFolder = folder === "" || (bucket.folders || []).includes(folder);
        if (!allowedFolder) return cb(new Error("Folder tujuan tidak valid."));
        const dest = path.join(bucketPath(bucket.id), folder);
        fs.mkdirSync(dest, { recursive: true });
        cb(null, dest);
      } catch (e) {
        cb(e);
      }
    },
    filename: (req, file, cb) => {
      const original = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_");
      cb(null, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${original.slice(0, 100)}`);
    }
  }),
  limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 20 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) return cb(new Error("Format tidak didukung. Gunakan PDF, DOCX, XLSX, atau JPG."));
    cb(null, true);
  }
});

app.post("/api/buckets/:id/upload", requireAuth, (req, res) => {
  upload.array("files", 20)(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    const bucket = getBucket(req.params.id);
    if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
    res.status(201).json({ message: `${(req.files || []).length} file berhasil diunggah.`, files: req.files || [] });
  });
});

app.get("/api/search", requireAuth, (req, res) => {
  const keyword = String(req.query.q || "").trim().toLowerCase();
  if (!keyword) return res.json({ results: [] });
  const results = [];
  for (const bucket of readDB().buckets) {
    for (const file of getFiles(bucket)) {
      if (file.name.toLowerCase().includes(keyword)) {
        results.push({ ...file, bucketId: bucket.id, bucketName: bucket.name });
      }
    }
  }
  res.json({ results });
});

app.get("/api/buckets/:id/preview", requireAuth, (req, res) => {
  const bucket = getBucket(req.params.id);
  if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const relative = String(req.query.file || "");
  const base = path.resolve(bucketPath(bucket.id));
  const resolved = path.resolve(base, relative);
  if (!resolved.startsWith(base + path.sep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return res.status(404).json({ error: "File tidak ditemukan." });
  }
  const ext = path.extname(resolved).toLowerCase();
  const inlineTypes = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };
  if (!inlineTypes[ext]) {
    return res.status(415).json({ error: "Preview langsung tersedia untuk PDF dan JPG. Untuk DOCX/XLSX, gunakan tombol Unduh." });
  }
  res.setHeader("Content-Disposition", `inline; filename="${path.basename(resolved).replace(/[\"\r\n]/g, "_")}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.type(inlineTypes[ext]);
  res.sendFile(resolved);
});

app.get("/api/buckets/:id/download", requireAuth, (req, res) => {
  const bucket = getBucket(req.params.id);
  if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const relative = String(req.query.file || "");
  const resolved = path.resolve(bucketPath(bucket.id), relative);
  const root = path.resolve(bucketPath(bucket.id)) + path.sep;
  if (!resolved.startsWith(root) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return res.status(404).json({ error: "File tidak ditemukan." });
  }
  res.download(resolved, path.basename(resolved).replace(/^\d+-[a-f0-9]+-/, ""));
});

app.delete("/api/buckets/:id/files", requireAuth, (req, res) => {
  const bucket = getBucket(req.params.id);
  if (!bucket) return res.status(404).json({ error: "Bucket tidak ditemukan." });
  const relative = String(req.body.file || "");
  const resolved = path.resolve(bucketPath(bucket.id), relative);
  const root = path.resolve(bucketPath(bucket.id)) + path.sep;
  if (!resolved.startsWith(root) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return res.status(404).json({ error: "File tidak ditemukan." });
  }
  fs.unlinkSync(resolved);
  res.json({ message: "File berhasil dihapus." });
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Terjadi kesalahan pada server." });
});

for (const bucket of readDB().buckets) ensureBucketFolders(bucket);

if (!process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => console.log(`EduCloud berjalan di http://localhost:${PORT}`));
}

module.exports = app;