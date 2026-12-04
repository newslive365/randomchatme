require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const http = require('http');
const cors = require('cors');
const { Server } = require('socket.io');
const { redact } = require('./filter');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'changeme'; // set a real one on Render!

// ---------------------------------------------------------------------
// In-memory state. Fine for an MVP / low traffic; swap for Postgres once
// reports/bans need to survive a server restart (see README.md).
// ---------------------------------------------------------------------
const waiting = []; // [{ socket, interest }]
const paired = new Map(); // socketId -> partnerSocketId
const rooms = new Map(); // socketId -> roomId
const transcripts = new Map(); // roomId -> [{ from, text, at }]
const reports = []; // [{ id, roomId, reason, transcript, reporterHash, at, reviewed }]
const bans = new Map(); // ipHash -> expiresAt ms (Infinity = permanent)
const rateState = new Map(); // socketId -> { count, windowStart }

function ipHash(ip) {
  return crypto.createHash('sha256').update(String(ip)).digest('hex');
}

function isBanned(hash) {
  const exp = bans.get(hash);
  if (!exp) return false;
  if (exp === Infinity) return true;
  if (Date.now() > exp) {
    bans.delete(hash);
    return false;
  }
  return true;
}

function checkRate(id) {
  const now = Date.now();
  const st = rateState.get(id) || { count: 0, windowStart: now };
  if (now - st.windowStart > 5000) {
    st.count = 0;
    st.windowStart = now;
  }
  st.count += 1;
  rateState.set(id, st);
  return st.count <= 8; // max ~8 messages / 5s per socket
}

function findMatch(socket, interest) {
  let idx = -1;
  if (interest) idx = waiting.findIndex((w) => w.interest === interest);
  if (idx === -1 && waiting.length) idx = 0;

  if (idx === -1) {
    waiting.push({ socket, interest });
    socket.emit('status', { state: 'waiting' });
    return;
  }

  const partner = waiting.splice(idx, 1)[0];
  const roomId = `room_${socket.id}_${partner.socket.id}`;
  paired.set(socket.id, partner.socket.id);
  paired.set(partner.socket.id, socket.id);
  rooms.set(socket.id, roomId);
  rooms.set(partner.socket.id, roomId);
  transcripts.set(roomId, []);
  socket.join(roomId);
  partner.socket.join(roomId);
  socket.emit('status', { state: 'matched' });
  partner.socket.emit('status', { state: 'matched' });
}

function leaveRoom(socket) {
  const partnerId = paired.get(socket.id);
  if (partnerId) {
    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit('status', { state: 'partner_left' });
    paired.delete(partnerId);
    rooms.delete(partnerId);
  }
  paired.delete(socket.id);
  rooms.delete(socket.id);
  const qIdx = waiting.findIndex((w) => w.socket.id === socket.id);
  if (qIdx !== -1) waiting.splice(qIdx, 1);
}

io.on('connection', (socket) => {
  const rawIp =
    (socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
    socket.handshake.address;
  const hash = ipHash(rawIp);

  if (isBanned(hash)) {
    socket.emit('status', { state: 'banned' });
    socket.disconnect(true);
    return;
  }
  socket.data.ipHash = hash;

  socket.on('find-partner', ({ interest } = {}) => {
    if (paired.has(socket.id)) return;
    findMatch(socket, (interest || '').trim().toLowerCase().slice(0, 30));
  });

  socket.on('message', (text) => {
    const partnerId = paired.get(socket.id);
    if (!partnerId) return;
    if (!checkRate(socket.id)) {
      socket.emit('status', { state: 'rate_limited' });
      return;
    }
    const clean = redact(String(text || '').slice(0, 1000));
    if (clean === null) {
      socket.emit('status', { state: 'blocked' });
      return;
    }
    const roomId = rooms.get(socket.id);
    const entry = { from: socket.id, text: clean, at: Date.now() };
    const t = transcripts.get(roomId) || [];
    t.push(entry);
    if (t.length > 200) t.shift();
    transcripts.set(roomId, t);

    const partnerSocket = io.sockets.sockets.get(partnerId);
    if (partnerSocket) partnerSocket.emit('message', { text: clean, at: entry.at });
  });

  socket.on('skip', () => {
    leaveRoom(socket);
    socket.emit('status', { state: 'left' });
  });

  socket.on('report', ({ reason } = {}) => {
    const roomId = rooms.get(socket.id);
    const t = roomId ? transcripts.get(roomId) || [] : [];
    const partnerId = paired.get(socket.id);
    const partnerSocket = partnerId ? io.sockets.sockets.get(partnerId) : null;
    reports.push({
      id: crypto.randomUUID(),
      roomId: roomId || null,
      reason: String(reason || 'unspecified').slice(0, 200),
      transcript: t,
      reporterHash: socket.data.ipHash,
      reportedHash: partnerSocket ? partnerSocket.data.ipHash : null,
      at: Date.now(),
      reviewed: false,
    });
    socket.emit('status', { state: 'reported' });
  });

  socket.on('disconnect', () => {
    leaveRoom(socket);
  });
});

app.get('/health', (req, res) => res.json({ ok: true, waiting: waiting.length }));

// ---- minimal admin API, protected by ADMIN_KEY ----
function requireAdmin(req, res, next) {
  const key = req.query.key || req.headers['x-admin-key'];
  if (key !== ADMIN_KEY) return res.status(401).json({ error: 'unauthorized' });
  next();
}

app.get('/admin/reports', requireAdmin, (req, res) => {
  res.json(reports.slice(-200).reverse());
});

app.post('/admin/ban', requireAdmin, (req, res) => {
  const { hash, hours } = req.body || {};
  if (!hash) return res.status(400).json({ error: 'hash required' });
  const expiresAt = hours ? Date.now() + Number(hours) * 3600 * 1000 : Infinity;
  bans.set(hash, expiresAt);
  res.json({ ok: true });
});

app.post('/admin/resolve', requireAdmin, (req, res) => {
  const { id } = req.body || {};
  const r = reports.find((rep) => rep.id === id);
  if (r) r.reviewed = true;
  res.json({ ok: true });
});

server.listen(PORT, () => console.log(`randomchatme backend listening on ${PORT}`));
