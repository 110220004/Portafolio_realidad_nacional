const express = require('express');
const multer = require('multer');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT = __dirname;
const ASSETS_DIR = path.join(ROOT, 'assets');

// Ensure base assets dir exists
fs.mkdirSync(ASSETS_DIR, { recursive: true });

// Storage engine creates section folders dynamically
const storage = multer.diskStorage({
  destination: async (req, file, cb) => {
    try {
      const section = sanitizeSection(req.body.section || req.query.section || 'General');
      const dest = path.join(ASSETS_DIR, section);
      await fsp.mkdir(dest, { recursive: true });
      cb(null, dest);
    } catch (e) {
      cb(e);
    }
  },
  filename: (req, file, cb) => {
    // Keep original name; prepend timestamp to avoid collisions
    const safeName = file.originalname.replace(/[^\w\-\.\s]/g, '_');
    const name = `${Date.now()}_${safeName}`;
    cb(null, name);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/png'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error('Tipo de archivo no soportado'));
  }
});

function sanitizeSection(section) {
  // Prevent path traversal, normalize common names
  return String(section)
    .replace(/\u0000/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/[\\/]/g, '-')
    .trim();
}

function guessMime(name) {
  const ext = path.extname(name).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

async function listAssets() {
  const items = [];
  const sections = await fsp.readdir(ASSETS_DIR, { withFileTypes: true });
  for (const entry of sections) {
    if (!entry.isDirectory()) continue;
    const section = entry.name;
    const dir = path.join(ASSETS_DIR, section);
    const files = await fsp.readdir(dir, { withFileTypes: true });
    for (const f of files) {
      if (!f.isFile()) continue;
      const filePath = path.join(dir, f.name);
      const stat = await fsp.stat(filePath);
      items.push({
        name: f.name,
        url: `/assets/${encodeURIComponent(section)}/${encodeURIComponent(f.name)}`,
        section,
        type: guessMime(f.name),
        size: stat.size,
        lastModified: stat.mtimeMs,
      });
    }
  }
  // Sort by lastModified desc
  items.sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
  return items;
}

// Static serving
app.use('/assets', express.static(ASSETS_DIR));
app.use(express.static(ROOT));

// API: list assets
app.get('/assets-list', async (req, res) => {
  try {
    const items = await listAssets();
    res.json({ items });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo listar los archivos' });
  }
});

// API: upload files
app.post('/upload', upload.array('files', 20), async (req, res) => {
  try {
    const section = sanitizeSection(req.body.section || 'General');
    const uploaded = (req.files || []).map((f) => ({
      name: path.basename(f.filename),
      url: `/assets/${encodeURIComponent(section)}/${encodeURIComponent(path.basename(f.filename))}`,
      section,
      type: f.mimetype,
      size: f.size,
      lastModified: Date.now(),
    }));
    res.json({ uploaded });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || 'Error al subir archivos' });
  }
});

// API: delete file
app.delete('/asset', express.json(), async (req, res) => {
  try {
    const { section, name } = req.query.section ? req.query : req.body;
    if (!section || !name) return res.status(400).json({ error: 'Faltan parámetros' });
    const sec = sanitizeSection(section);
    const filePath = path.join(ASSETS_DIR, sec, path.basename(String(name)));
    await fsp.unlink(filePath);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'No se pudo eliminar el archivo' });
  }
});

app.listen(PORT, () => {
  console.log(`Servidor iniciado en http://localhost:${PORT}`);
});
