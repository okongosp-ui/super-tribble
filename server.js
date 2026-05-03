require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { v4: uuid } = require('uuid');
const multer = require('multer');
const nodemailer = require('nodemailer');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// ── Config ──
const PORT = process.env.PORT || 3000;
const APP_URL = process.env.APP_URL || `http://localhost:${PORT}`;
const WHATSAPP_NUMBER = process.env.WHATSAPP_NUMBER || '256700000000';
const TOWN = process.env.APP_TOWN || 'Tororo';

// ── Middleware ──
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ── File upload ──
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, 'uploads')),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuid()}${ext}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = /jpeg|jpg|png|gif|pdf/.test(file.mimetype);
    cb(null, ok);
  }
});

// ── DB helpers ──
const DB_PATH = path.join(__dirname, 'data', 'db.json');
function readDB() { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
function writeDB(data) { fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2)); }

// ── Email transporter ──
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.EMAIL_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER || '',
    pass: process.env.EMAIL_PASS || ''
  },
  tls: { rejectUnauthorized: false }
});

async function sendEmail(to, subject, html) {
  if (!process.env.EMAIL_USER || process.env.EMAIL_USER === 'your@gmail.com') {
    console.log(`[EMAIL SKIPPED — configure .env] To: ${to} | Subject: ${subject}`);
    return { skipped: true };
  }
  try {
    const info = await transporter.sendMail({
      from: process.env.EMAIL_FROM || `NyumbaLink ${TOWN} <${process.env.EMAIL_USER}>`,
      to, subject, html
    });
    console.log(`[EMAIL SENT] To: ${to} | MessageId: ${info.messageId}`);
    return info;
  } catch (e) {
    console.error(`[EMAIL ERROR]`, e.message);
    return { error: e.message };
  }
}

function waLink(message) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

function propertyWAMessage(prop) {
  const price = `UGX ${prop.price.toLocaleString()}`;
  const beds = prop.bedrooms ? `🛏 ${prop.bedrooms} bed  ` : '';
  return `🏡 *${prop.title}*\n\n📍 ${prop.area}, ${prop.district}\n💰 ${price}\n${beds}📄 ${prop.title_deed}\n\n${prop.description.slice(0, 120)}...\n\n👉 View & inquire: ${APP_URL}/property/${prop.id}\n\n_NyumbaLink ${TOWN} — Find Property in Eastern Uganda_`;
}

function formatPrice(n) {
  return 'UGX ' + Number(n).toLocaleString();
}

// ── WebSocket broadcast ──
function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(c => { if (c.readyState === WebSocket.OPEN) c.send(msg); });
}

wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'connected', message: `NyumbaLink ${TOWN} live` }));
});

// ─────────────────────────────────────
// API ROUTES
// ─────────────────────────────────────

// ── Auth ──
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  const db = readDB();
  const user = db.users.find(u => u.email === email && u.password === password);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  const session = { id: uuid(), user_id: user.id, created: new Date().toISOString() };
  db.sessions.push(session);
  writeDB(db);
  res.json({ token: session.id, user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone } });
});

app.post('/api/register', (req, res) => {
  const { name, email, phone, password, role } = req.body;
  const db = readDB();
  if (db.users.find(u => u.email === email)) return res.status(400).json({ error: 'Email already registered' });
  const user = { id: `usr-${uuid().slice(0,8)}`, name, email, phone, password, role: role || 'buyer', kyc: 'pending', created: new Date().toISOString() };
  db.users.push(user);
  writeDB(db);

  // Welcome email
  sendEmail(email, `Welcome to NyumbaLink ${TOWN}!`, `
    <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
      <h2 style="color:#0F6E56">Welcome to NyumbaLink ${TOWN}, ${name}!</h2>
      <p>Your account has been created successfully.</p>
      <p><strong>Role:</strong> ${user.role}<br><strong>Phone:</strong> ${phone}</p>
      <p>You can now <a href="${APP_URL}/login">log in</a> and start using the platform.</p>
      <p style="color:#888;font-size:12px">NyumbaLink ${TOWN} — Property Marketplace for Eastern Uganda</p>
    </div>
  `);

  const session = { id: uuid(), user_id: user.id, created: new Date().toISOString() };
  db.sessions.push(session);
  writeDB(db);
  res.json({ token: session.id, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  const db = readDB();
  const session = db.sessions.find(s => s.id === token);
  if (!session) return res.status(401).json({ error: 'Session expired' });
  req.user = db.users.find(u => u.id === session.user_id);
  next();
}

// ── Properties ──
app.get('/api/properties', (req, res) => {
  const db = readDB();
  let props = db.properties.filter(p => p.status !== 'deleted');
  const { type, area, min, max, search, status } = req.query;
  if (type) props = props.filter(p => p.type === type);
  if (area) props = props.filter(p => p.area.toLowerCase().includes(area.toLowerCase()));
  if (min) props = props.filter(p => p.price >= parseInt(min));
  if (max) props = props.filter(p => p.price <= parseInt(max));
  if (status) props = props.filter(p => p.status === status);
  if (search) {
    const q = search.toLowerCase();
    props = props.filter(p =>
      p.title.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.area.toLowerCase().includes(q) ||
      p.landmark?.toLowerCase().includes(q)
    );
  }
  res.json(props);
});

app.get('/api/properties/:id', (req, res) => {
  const db = readDB();
  const prop = db.properties.find(p => p.id === req.params.id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  // increment view count
  prop.views = (prop.views || 0) + 1;
  writeDB(db);
  const agent = db.users.find(u => u.id === prop.agent_id);
  res.json({ ...prop, agent: agent ? { id: agent.id, name: agent.name, phone: agent.phone, email: agent.email } : null });
});

app.post('/api/properties', authMiddleware, upload.array('photos', 10), (req, res) => {
  const db = readDB();
  if (!['agent', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Agents only' });
  const { title, description, type, price, bedrooms, bathrooms, size_sqm, area, landmark, title_deed, negotiable } = req.body;
  const photos = (req.files || []).map(f => `/uploads/${f.filename}`);
  const prop = {
    id: `prop-${uuid().slice(0,8)}`,
    title, description, type, price: parseInt(price),
    bedrooms: bedrooms ? parseInt(bedrooms) : null,
    bathrooms: bathrooms ? parseInt(bathrooms) : null,
    size_sqm: size_sqm ? parseFloat(size_sqm) : null,
    district: TOWN,
    area, landmark, title_deed,
    negotiable: negotiable === 'true' || negotiable === true,
    status: 'available',
    agent_id: req.user.id,
    photos,
    views: 0, saves: 0,
    created: new Date().toISOString()
  };
  db.properties.push(prop);
  writeDB(db);
  broadcast({ type: 'new_listing', property: prop });
  res.json(prop);
});

app.put('/api/properties/:id', authMiddleware, upload.array('photos', 10), (req, res) => {
  const db = readDB();
  const idx = db.properties.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  const prop = db.properties[idx];
  if (prop.agent_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  const updates = req.body;
  if (updates.price) updates.price = parseInt(updates.price);
  if (updates.bedrooms) updates.bedrooms = parseInt(updates.bedrooms);
  const newPhotos = (req.files || []).map(f => `/uploads/${f.filename}`);
  if (newPhotos.length) updates.photos = [...(prop.photos || []), ...newPhotos];
  db.properties[idx] = { ...prop, ...updates, updated: new Date().toISOString() };
  writeDB(db);
  res.json(db.properties[idx]);
});

app.delete('/api/properties/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const idx = db.properties.findIndex(p => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  if (db.properties[idx].agent_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  db.properties[idx].status = 'deleted';
  writeDB(db);
  res.json({ ok: true });
});

// WhatsApp share link
app.get('/api/properties/:id/whatsapp', (req, res) => {
  const db = readDB();
  const prop = db.properties.find(p => p.id === req.params.id);
  if (!prop) return res.status(404).json({ error: 'Not found' });
  res.json({ url: waLink(propertyWAMessage(prop)), message: propertyWAMessage(prop) });
});

// ── Inquiries ──
app.post('/api/inquiries', (req, res) => {
  const { property_id, buyer_name, buyer_phone, buyer_email, message, channel } = req.body;
  const db = readDB();
  const prop = db.properties.find(p => p.id === property_id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  const inq = {
    id: `inq-${uuid().slice(0,8)}`,
    property_id, buyer_name, buyer_phone, buyer_email,
    message, channel: channel || 'in_app',
    status: 'open',
    ref: `NL-INQ-${Date.now().toString().slice(-6)}`,
    created: new Date().toISOString()
  };
  db.inquiries.push(inq);
  writeDB(db);
  broadcast({ type: 'new_inquiry', inquiry: inq, property: prop });

  // Email to agent
  const agent = db.users.find(u => u.id === prop.agent_id);
  if (agent?.email) {
    sendEmail(agent.email, `New inquiry on ${prop.title}`, `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
        <h2 style="color:#0F6E56">New Inquiry — ${prop.title}</h2>
        <table style="width:100%;border-collapse:collapse">
          <tr><td style="padding:8px;color:#888">From</td><td style="padding:8px;font-weight:500">${buyer_name}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Phone</td><td style="padding:8px">${buyer_phone}</td></tr>
          <tr><td style="padding:8px;color:#888">Email</td><td style="padding:8px">${buyer_email || '—'}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Message</td><td style="padding:8px">${message}</td></tr>
          <tr><td style="padding:8px;color:#888">Property</td><td style="padding:8px">${prop.title} — ${formatPrice(prop.price)}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Reference</td><td style="padding:8px;font-family:monospace">${inq.ref}</td></tr>
        </table>
        <p><a href="${APP_URL}/admin" style="background:#1D9E75;color:white;padding:10px 20px;border-radius:6px;text-decoration:none;display:inline-block;margin-top:16px">View in Dashboard</a></p>
        <p style="margin-top:12px">Reply to the buyer directly via WhatsApp:<br>
        <a href="${waLink(`Hi ${buyer_name}, I'm responding to your inquiry about ${prop.title}. ${formatPrice(prop.price)}.`)}"  style="color:#1D9E75">Open WhatsApp</a></p>
      </div>
    `);
  }

  // Confirmation email to buyer
  if (buyer_email) {
    sendEmail(buyer_email, `Your inquiry has been sent — ${prop.title}`, `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
        <h2 style="color:#0F6E56">Inquiry sent!</h2>
        <p>Hi ${buyer_name}, your inquiry about <strong>${prop.title}</strong> has been sent to the agent.</p>
        <p><strong>Price:</strong> ${formatPrice(prop.price)}<br>
        <strong>Location:</strong> ${prop.area}, ${prop.district}<br>
        <strong>Reference:</strong> <code>${inq.ref}</code></p>
        <p>The agent will contact you on <strong>${buyer_phone}</strong> shortly.</p>
        <p style="color:#888;font-size:12px">NyumbaLink ${TOWN} — Eastern Uganda Property Marketplace</p>
      </div>
    `);
  }

  res.json({ ok: true, ref: inq.ref, waLink: agent?.phone ? waLink(`Hi, I inquired about ${prop.title}. Ref: ${inq.ref}`) : null });
});

app.get('/api/inquiries', authMiddleware, (req, res) => {
  if (!['admin', 'agent'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const db = readDB();
  let inqs = db.inquiries;
  if (req.user.role === 'agent') {
    const myProps = db.properties.filter(p => p.agent_id === req.user.id).map(p => p.id);
    inqs = inqs.filter(i => myProps.includes(i.property_id));
  }
  const withProp = inqs.map(i => {
    const prop = db.properties.find(p => p.id === i.property_id);
    return { ...i, property: prop ? { id: prop.id, title: prop.title, price: prop.price } : null };
  });
  res.json(withProp.sort((a, b) => b.created.localeCompare(a.created)));
});

app.put('/api/inquiries/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const idx = db.inquiries.findIndex(i => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  db.inquiries[idx] = { ...db.inquiries[idx], ...req.body, updated: new Date().toISOString() };
  writeDB(db);
  res.json(db.inquiries[idx]);
});

// ── Offers ──
app.post('/api/offers', (req, res) => {
  const { property_id, buyer_name, buyer_phone, buyer_email, offer_amount, conditions } = req.body;
  const db = readDB();
  const prop = db.properties.find(p => p.id === property_id);
  if (!prop) return res.status(404).json({ error: 'Property not found' });
  const offer = {
    id: `off-${uuid().slice(0,8)}`,
    property_id, buyer_name, buyer_phone, buyer_email,
    offer_amount: parseInt(offer_amount),
    listing_price: prop.price,
    booking_fee: Math.round(parseInt(offer_amount) * 0.02),
    conditions: conditions || '',
    status: 'pending',
    ref: `NL-OFF-${Date.now().toString().slice(-6)}`,
    created: new Date().toISOString()
  };
  db.offers.push(offer);
  writeDB(db);
  broadcast({ type: 'new_offer', offer, property: prop });

  const agent = db.users.find(u => u.id === prop.agent_id);
  if (agent?.email) {
    sendEmail(agent.email, `New Offer on ${prop.title} — ${formatPrice(offer_amount)}`, `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
        <h2 style="color:#0F6E56">New Offer Received!</h2>
        <p><strong>${prop.title}</strong></p>
        <table style="width:100%;border-collapse:collapse">
          <tr><td style="padding:8px;color:#888">Buyer</td><td style="padding:8px;font-weight:500">${buyer_name}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Phone</td><td style="padding:8px">${buyer_phone}</td></tr>
          <tr><td style="padding:8px;color:#888">Listing price</td><td style="padding:8px">${formatPrice(prop.price)}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Offer amount</td><td style="padding:8px;font-weight:500;color:#0F6E56">${formatPrice(offer_amount)}</td></tr>
          <tr><td style="padding:8px;color:#888">Booking fee (2%)</td><td style="padding:8px">${formatPrice(offer.booking_fee)}</td></tr>
          <tr style="background:#f5f5f5"><td style="padding:8px;color:#888">Conditions</td><td style="padding:8px">${conditions || 'None'}</td></tr>
          <tr><td style="padding:8px;color:#888">Reference</td><td style="padding:8px;font-family:monospace">${offer.ref}</td></tr>
        </table>
        <div style="margin-top:20px;display:flex;gap:10px">
          <a href="${APP_URL}/admin#offers" style="background:#1D9E75;color:white;padding:10px 20px;border-radius:6px;text-decoration:none">Accept / Counter</a>
        </div>
      </div>
    `);
  }
  if (buyer_email) {
    sendEmail(buyer_email, `Offer submitted — ${prop.title}`, `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
        <h2 style="color:#0F6E56">Offer submitted!</h2>
        <p>Hi ${buyer_name}, your offer for <strong>${prop.title}</strong> has been sent.</p>
        <p><strong>Your offer:</strong> ${formatPrice(offer_amount)}<br>
        <strong>Booking fee (2%):</strong> ${formatPrice(offer.booking_fee)}<br>
        <strong>Reference:</strong> <code>${offer.ref}</code></p>
        <p>The agent will contact you on <strong>${buyer_phone}</strong> shortly.</p>
      </div>
    `);
  }
  res.json({ ok: true, ref: offer.ref, booking_fee: offer.booking_fee });
});

app.get('/api/offers', authMiddleware, (req, res) => {
  if (!['admin', 'agent'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const db = readDB();
  let offers = db.offers;
  if (req.user.role === 'agent') {
    const myProps = db.properties.filter(p => p.agent_id === req.user.id).map(p => p.id);
    offers = offers.filter(o => myProps.includes(o.property_id));
  }
  res.json(offers.map(o => {
    const prop = db.properties.find(p => p.id === o.property_id);
    return { ...o, property: prop ? { title: prop.title, price: prop.price } : null };
  }));
});

app.put('/api/offers/:id', authMiddleware, (req, res) => {
  const db = readDB();
  const idx = db.offers.findIndex(o => o.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Not found' });
  db.offers[idx] = { ...db.offers[idx], ...req.body, updated: new Date().toISOString() };
  writeDB(db);
  broadcast({ type: 'offer_updated', offer: db.offers[idx] });
  // Notify buyer
  const o = db.offers[idx];
  if (o.buyer_email && req.body.status) {
    const prop = db.properties.find(p => p.id === o.property_id);
    const statusMsg = { accepted: '✅ ACCEPTED', rejected: '❌ Declined', countered: '↩ Counter-offer received' };
    sendEmail(o.buyer_email, `Offer update: ${statusMsg[req.body.status] || req.body.status} — ${prop?.title}`, `
      <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
        <h2 style="color:#0F6E56">Offer update</h2>
        <p>Your offer for <strong>${prop?.title}</strong> has been updated.</p>
        <p><strong>Status:</strong> ${statusMsg[req.body.status] || req.body.status}</p>
        ${req.body.counter_amount ? `<p><strong>Counter offer:</strong> ${formatPrice(req.body.counter_amount)}</p>` : ''}
        ${req.body.notes ? `<p><strong>Note from agent:</strong> ${req.body.notes}</p>` : ''}
        <p><strong>Reference:</strong> <code>${o.ref}</code></p>
      </div>
    `);
  }
  res.json(db.offers[idx]);
});

// ── Admin ──
app.get('/api/admin/stats', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const db = readDB();
  res.json({
    users: db.users.length,
    agents: db.users.filter(u => u.role === 'agent').length,
    buyers: db.users.filter(u => u.role === 'buyer').length,
    properties: db.properties.filter(p => p.status !== 'deleted').length,
    available: db.properties.filter(p => p.status === 'available').length,
    inquiries: db.inquiries.length,
    open_inquiries: db.inquiries.filter(i => i.status === 'open').length,
    offers: db.offers.length,
    pending_offers: db.offers.filter(o => o.status === 'pending').length,
    kyc_pending: db.users.filter(u => u.kyc === 'pending').length
  });
});

app.get('/api/admin/users', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const db = readDB();
  res.json(db.users.map(u => ({ ...u, password: undefined })));
});

app.put('/api/admin/users/:id/kyc', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const db = readDB();
  const idx = db.users.findIndex(u => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'User not found' });
  db.users[idx].kyc = req.body.status;
  db.users[idx].kyc_updated = new Date().toISOString();
  writeDB(db);
  const u = db.users[idx];
  sendEmail(u.email, `KYC Verification ${req.body.status === 'verified' ? 'Approved ✅' : 'Update'} — NyumbaLink ${TOWN}`, `
    <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px">
      <h2 style="color:#0F6E56">KYC ${req.body.status}</h2>
      <p>Hi ${u.name}, your KYC verification status has been updated to <strong>${req.body.status}</strong>.</p>
      ${req.body.status === 'verified' ? '<p>You can now list properties and complete transactions on NyumbaLink.</p>' : ''}
      <p style="color:#888;font-size:12px">NyumbaLink ${TOWN}</p>
    </div>
  `);
  res.json({ ok: true });
});

app.get('/api/admin/export', authMiddleware, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  const db = readDB();
  // CSV of inquiries
  const rows = [['Ref', 'Date', 'Buyer', 'Phone', 'Email', 'Property', 'Message', 'Status']];
  db.inquiries.forEach(i => {
    const prop = db.properties.find(p => p.id === i.property_id);
    rows.push([i.ref, i.created.slice(0,10), i.buyer_name, i.buyer_phone, i.buyer_email || '', prop?.title || '', `"${i.message}"`, i.status]);
  });
  const csv = rows.map(r => r.join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename=nyumbalink-inquiries.csv');
  res.send(csv);
});

// ── WhatsApp broadcast ──
app.post('/api/broadcast/whatsapp', authMiddleware, (req, res) => {
  if (!['admin', 'agent'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const db = readDB();
  const { property_ids } = req.body;
  const props = property_ids
    ? db.properties.filter(p => property_ids.includes(p.id))
    : db.properties.filter(p => p.status === 'available').slice(0, 5);

  const msg = `🏡 *NEW LISTINGS — ${TOWN.toUpperCase()} DISTRICT*\n\n` +
    props.map(p => `• ${p.title}\n  📍 ${p.area} | 💰 ${formatPrice(p.price)}`).join('\n\n') +
    `\n\n👉 View all: ${APP_URL}\n\n_NyumbaLink ${TOWN} — Find Property in Eastern Uganda_`;

  res.json({ url: waLink(msg), message: msg });
});

// Serve all frontend routes
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

server.listen(PORT, () => {
  console.log(`\n🏡 NyumbaLink ${TOWN} running at http://localhost:${PORT}`);
  console.log(`📊 Admin panel:   http://localhost:${PORT}/admin`);
  console.log(`🏠 Public site:   http://localhost:${PORT}`);
  console.log(`\n👤 Test logins:`);
  console.log(`   Admin:  admin@nyumbalink.ug  /  tororo2026`);
  console.log(`   Agent:  moses.wandera@gmail.com  /  agent123`);
  console.log(`   Buyer:  peter.opio@gmail.com  /  buyer123\n`);
});
