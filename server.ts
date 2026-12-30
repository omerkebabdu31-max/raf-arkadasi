import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  cleanInviteCode,
  createBookRecord,
  createMessageRecord,
  createServerRecord,
  deleteBookRecord,
  extendLoanDueRecord,
  getOrCreateUser,
  getServerMemberUids,
  getSnapshotForUser,
  joinServerByCode,
  leaveServerRecord,
  lendBookRecord,
  markAllNotificationsReadRecord,
  markMessagesRead,
  markNotificationReadRecord,
  regenerateServerCode,
  requestLoanExtensionRecord,
  respondLoanExtensionRecord,
  returnBookRecord,
  runServerReminders,
  seedDemoServerRecord,
  toggleQueueRecord,
  updateBookRecord,
  updateServerAnyoneAdd,
  updateUserProfile,
} from './src/db/queries.ts';
import type { BookCondition } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_CONDS: BookCondition[] = ['Yeni', 'Çok İyi', 'Hafif Yıpranmış', 'Notlu'];

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function isSafeCoverUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('data:image/')) {
    return (
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
      trimmed.length <= 600_000
    );
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function handleRouteError(res: Response, label: string, error: unknown): void {
  console.error(`${label}:`, error);
  const msg =
    error instanceof Error
      ? error.message
      : 'Sunucu hatası oluştu. Lütfen tekrar deneyin.';
  res.status(500).json({ error: msg });
}

// ---------- In-memory Authenticated SSE Broadcast ----------
const sseClientsByUid = new Map<string, Set<Response>>();

function registerSseClient(uid: string, res: Response): void {
  let set = sseClientsByUid.get(uid);
  if (!set) {
    set = new Set<Response>();
    sseClientsByUid.set(uid, set);
  }
  set.add(res);
}

function unregisterSseClient(uid: string, res: Response): void {
  const set = sseClientsByUid.get(uid);
  if (!set) return;
  set.delete(res);
  if (set.size === 0) sseClientsByUid.delete(uid);
}

function notifyUsers(uids: Iterable<string>): void {
  const payload = `data: ${JSON.stringify({ type: 'changed', ts: Date.now() })}\n\n`;
  for (const uid of uids) {
    const set = sseClientsByUid.get(uid);
    if (!set) continue;
    for (const res of set) {
      try {
        res.write(payload);
      } catch {
        unregisterSseClient(uid, res);
      }
    }
  }
}

async function notifyServerMembers(serverId: string, extraUids: string[] = []): Promise<void> {
  try {
    const memberUids = await getServerMemberUids(serverId);
    const targets = new Set<string>([...memberUids, ...extraUids]);
    notifyUsers(targets);
  } catch (err) {
    console.warn('notifyServerMembers skipped:', err);
  }
}

async function ensureAuthUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateUser(decoded.uid, decoded.email ?? '', decoded.name);
}

// ---------- Express App ----------
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1.5mb' }));

// Authenticated SSE endpoint (Bearer header only — never tokens in query strings)
app.get('/api/events', requireAuth, (req: AuthRequest, res: Response) => {
  const uid = req.user!.uid;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
  registerSseClient(uid, res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      unregisterSseClient(uid, res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    unregisterSseClient(uid, res);
  });
});

// ---------- Auth / Profile Routes ----------
app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    res.json({ user });
  } catch (error) {
    handleRouteError(res, 'GET /api/auth/me', error);
  }
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const avatar = String(req.body?.avatar || '📚').trim().slice(0, 16) || '📚';
    const bio = String(req.body?.bio || '').trim().slice(0, 300);

    if (name.length < 2) {
      res.status(400).json({ error: 'Ad en az 2 karakter olmalıdır.' });
      return;
    }
    const updated = await updateUserProfile(uid, { name, avatar, bio });
    notifyUsers([uid]);
    res.json({ ok: true, user: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/profile', error);
  }
});

// ---------- Snapshot ----------
app.get('/api/snapshot', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const snapshot = await getSnapshotForUser(uid);
    res.json(snapshot);
  } catch (error) {
    handleRouteError(res, 'GET /api/snapshot', error);
  }
});

// ---------- Servers ----------
app.post('/api/servers', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const descr = String(req.body?.descr || '').trim().slice(0, 400);
    const icon = String(req.body?.icon || '📚').trim().slice(0, 16) || '📚';
    const anyoneAdd = Boolean(req.body?.anyone_add ?? true);

    if (name.length < 2) {
      res.status(400).json({ error: 'Sunucu adı en az 2 karakter olmalıdır.' });
      return;
    }

    const server = await createServerRecord(uid, { name, descr, icon, anyoneAdd });
    notifyUsers([uid]);
    res.status(201).json({ server });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers', error);
  }
});

app.post('/api/servers/join', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const rawCode = String(req.body?.code || '').trim();
    const cleaned = cleanInviteCode(rawCode);
    if (!cleaned) {
      res.status(400).json({ error: 'Lütfen bir davet kodu girin.' });
      return;
    }

    const result = await joinServerByCode(user.id, rawCode, user.name);
    if (result.notFound || !result.server) {
      res.status(404).json({
        error: `"${result.cleanedCode}" davet koduyla eşleşen bir sunucu bulunamadı.`,
      });
      return;
    }

    await notifyServerMembers(result.server.id, [user.id]);
    res.json({ server: result.server });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers/join', error);
  }
});

app.post('/api/servers/seed-demo', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const server = await seedDemoServerRecord(uid);
    notifyUsers([uid]);
    res.status(201).json({ server });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers/seed-demo', error);
  }
});

app.post('/api/servers/:serverId/new-code', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const serverId = req.params.serverId;
    const result = await regenerateServerCode(serverId, uid);
    if (result.forbidden || !result.code) {
      res.status(403).json({ error: 'Yalnızca sunucu kurucusu davet kodunu yenileyebilir.' });
      return;
    }
    await notifyServerMembers(serverId);
    res.json({ code: result.code });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers/:serverId/new-code', error);
  }
});

app.patch('/api/servers/:serverId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const serverId = req.params.serverId;
    if (typeof req.body?.anyone_add !== 'boolean') {
      res.json({ ok: true });
      return;
    }
    const result = await updateServerAnyoneAdd(serverId, uid, req.body.anyone_add);
    if (result.forbidden) {
      res.status(403).json({ error: 'Bu ayarı yalnızca sunucu kurucusu değiştirebilir.' });
      return;
    }
    await notifyServerMembers(serverId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/servers/:serverId', error);
  }
});

app.post('/api/servers/:serverId/leave', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const serverId = req.params.serverId;
    const result = await leaveServerRecord(serverId, uid);
    if (result.notFound) {
      res.status(404).json({ error: 'Bu sunucunun üyesi değilsiniz.' });
      return;
    }
    notifyUsers([uid, ...result.remainingUids]);
    res.json({
      ok: true,
      deleted: Boolean(result.deleted),
      newOwnerName: result.newOwnerName,
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers/:serverId/leave', error);
  }
});

app.delete(
  '/api/servers/:serverId/members/:targetId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const serverId = req.params.serverId;
      const targetId = req.params.targetId;
      if (uid !== targetId) {
        res.status(403).json({
          error: 'Hiç kimse (kurucu dahil) başka bir üyeyi çıkaramaz; yalnızca kendisi ayrılabilir.',
        });
        return;
      }
      const result = await leaveServerRecord(serverId, uid);
      if (result.notFound) {
        res.status(404).json({ error: 'Bu sunucunun üyesi değilsiniz.' });
        return;
      }
      notifyUsers([uid, ...result.remainingUids]);
      res.json({
        ok: true,
        deleted: Boolean(result.deleted),
        newOwnerName: result.newOwnerName,
      });
    } catch (error) {
      handleRouteError(res, 'DELETE /api/servers/:serverId/members/:targetId', error);
    }
  }
);

// ---------- Books ----------
app.post('/api/books', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const serverId = String(req.body?.server_id || '');
    const title = String(req.body?.title || '').trim().slice(0, 200);
    const author = String(req.body?.author || '').trim().slice(0, 150);
    const category = String(req.body?.category || 'Genel').trim().slice(0, 60) || 'Genel';
    const pagesRaw = req.body?.pages;
    const pages =
      pagesRaw && Number.isFinite(Number(pagesRaw)) && Number(pagesRaw) > 0 && Number(pagesRaw) <= 20000
        ? Math.floor(Number(pagesRaw))
        : null;
    const descr = String(req.body?.descr || '').trim().slice(0, 1000);
    const cover = String(req.body?.cover || '').trim();
    const condRaw = String(req.body?.cond || 'Çok İyi') as BookCondition;
    const cond: BookCondition = VALID_CONDS.includes(condRaw) ? condRaw : 'Çok İyi';

    if (!title || !author) {
      res.status(400).json({ error: 'Kitap adı ve yazar alanı zorunludur.' });
      return;
    }
    if (!isSafeCoverUrl(cover)) {
      res.status(400).json({ error: 'Geçersiz kapak görseli bağlantısı veya boyutu.' });
      return;
    }

    const result = await createBookRecord(uid, {
      serverId,
      title,
      author,
      category,
      pages,
      descr,
      cover,
      cond,
    });
    if (result.error || !result.book) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    await notifyServerMembers(serverId);
    res.status(201).json({ book: result.book });
  } catch (error) {
    handleRouteError(res, 'POST /api/books', error);
  }
});

app.patch('/api/books/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const patch: Parameters<typeof updateBookRecord>[2] = {};
    if (typeof req.body?.title === 'string' && req.body.title.trim()) {
      patch.title = req.body.title.trim().slice(0, 200);
    }
    if (typeof req.body?.author === 'string' && req.body.author.trim()) {
      patch.author = req.body.author.trim().slice(0, 150);
    }
    if (typeof req.body?.category === 'string') {
      patch.category = req.body.category.trim().slice(0, 60) || 'Genel';
    }
    if (req.body?.pages !== undefined) {
      const p = req.body.pages ? Number(req.body.pages) : null;
      patch.pages = p && Number.isFinite(p) && p > 0 && p <= 20000 ? Math.floor(p) : null;
    }
    if (typeof req.body?.descr === 'string') {
      patch.descr = req.body.descr.trim().slice(0, 1000);
    }
    if (typeof req.body?.cond === 'string' && VALID_CONDS.includes(req.body.cond as BookCondition)) {
      patch.cond = req.body.cond as BookCondition;
    }
    if (typeof req.body?.cover === 'string') {
      if (!isSafeCoverUrl(req.body.cover)) {
        res.status(400).json({ error: 'Geçersiz kapak görseli bağlantısı veya boyutu.' });
        return;
      }
      patch.cover = req.body.cover.trim();
    }

    const result = await updateBookRecord(uid, req.params.bookId, patch);
    if (result.forbidden) {
      res.status(403).json({ error: 'Bu kitabı yalnızca sahibi düzenleyebilir.' });
      return;
    }
    if (result.serverId) await notifyServerMembers(result.serverId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/books/:bookId', error);
  }
});

app.delete('/api/books/:bookId', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const result = await deleteBookRecord(uid, req.params.bookId);
    if (result.forbidden) {
      res.status(403).json({ error: 'Bu kitabı yalnızca sahibi silebilir.' });
      return;
    }
    if (result.serverId) await notifyServerMembers(result.serverId);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'DELETE /api/books/:bookId', error);
  }
});

// ---------- Loans, Queue & Reminders ----------
app.post('/api/books/:bookId/lend', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const borrowerId = String(req.body?.borrowerId || '');
    const due = String(req.body?.due || '');
    if (!borrowerId) {
      res.status(400).json({ error: 'Lütfen bir üye seçin.' });
      return;
    }
    if (!due || due < todayIso()) {
      res.status(400).json({ error: 'Teslim tarihi bugünden önce olamaz.' });
      return;
    }
    const result = await lendBookRecord(user.id, user.name, req.params.bookId, borrowerId, due);
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) await notifyServerMembers(result.serverId, [borrowerId]);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/books/:bookId/lend', error);
  }
});

app.post('/api/books/:bookId/return', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const result = await returnBookRecord(uid, req.params.bookId);
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) await notifyServerMembers(result.serverId);
    res.json({ notifiedName: result.notifiedName });
  } catch (error) {
    handleRouteError(res, 'POST /api/books/:bookId/return', error);
  }
});

app.post('/api/loans/:loanId/request-extension', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const requestedDue = String(req.body?.requestedDue || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 240);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDue)) {
      res.status(400).json({ error: 'Geçerli bir teslim tarihi seçin.' });
      return;
    }
    const result = await requestLoanExtensionRecord(
      user.id,
      user.name,
      req.params.loanId,
      requestedDue,
      note
    );
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) {
      await notifyServerMembers(result.serverId, result.ownerUid ? [result.ownerUid] : []);
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/loans/:loanId/request-extension', error);
  }
});

app.post('/api/loans/:loanId/respond-extension', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const action = req.body?.action === 'approve' ? 'approve' : req.body?.action === 'reject' ? 'reject' : '';
    if (!action) {
      res.status(400).json({ error: 'Geçersiz işlem.' });
      return;
    }
    const result = await respondLoanExtensionRecord(
      user.id,
      user.name,
      req.params.loanId,
      action
    );
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) {
      await notifyServerMembers(result.serverId, result.borrowerUid ? [result.borrowerUid] : []);
    }
    res.json({ ok: true, newDue: result.newDue });
  } catch (error) {
    handleRouteError(res, 'POST /api/loans/:loanId/respond-extension', error);
  }
});

app.post('/api/loans/:loanId/extend', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const newDue = String(req.body?.newDue || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDue)) {
      res.status(400).json({ error: 'Geçerli bir teslim tarihi seçin.' });
      return;
    }
    const result = await extendLoanDueRecord(
      user.id,
      user.name,
      req.params.loanId,
      newDue
    );
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) {
      await notifyServerMembers(result.serverId, result.borrowerUid ? [result.borrowerUid] : []);
    }
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/loans/:loanId/extend', error);
  }
});

app.post('/api/books/:bookId/queue-toggle', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = await ensureAuthUser(req);
    const result = await toggleQueueRecord(user.id, user.name, req.params.bookId);
    if (result.error) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    if (result.serverId) await notifyServerMembers(result.serverId);
    res.json({ joined: Boolean(result.joined) });
  } catch (error) {
    handleRouteError(res, 'POST /api/books/:bookId/queue-toggle', error);
  }
});

app.post('/api/servers/:serverId/remind', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const count = await runServerReminders(uid, req.params.serverId);
    if (count > 0) await notifyServerMembers(req.params.serverId);
    res.json({ count });
  } catch (error) {
    handleRouteError(res, 'POST /api/servers/:serverId/remind', error);
  }
});

// ---------- Messages ----------
app.post('/api/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    await ensureAuthUser(req);
    const serverId = String(req.body?.server_id || '');
    const receiverId = String(req.body?.receiver_id || '');
    const body = String(req.body?.body || '').trim().slice(0, 2000);
    if (!body) {
      res.status(400).json({ error: 'Boş mesaj gönderilemez.' });
      return;
    }
    const result = await createMessageRecord(uid, serverId, receiverId, body);
    if (result.error || !result.message) {
      res.status(result.status || 400).json({ error: result.error });
      return;
    }
    notifyUsers([uid, receiverId]);
    res.status(201).json({ message: result.message });
  } catch (error) {
    handleRouteError(res, 'POST /api/messages', error);
  }
});

app.post('/api/messages/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const serverId = String(req.body?.server_id || '');
    const otherUserId = String(req.body?.other_user_id || '');
    const changed = await markMessagesRead(uid, serverId, otherUserId);
    if (changed) notifyUsers([uid, otherUserId]);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/messages/read', error);
  }
});

// ---------- Notifications ----------
app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const changed = await markNotificationReadRecord(uid, req.params.id);
    if (changed) notifyUsers([uid]);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/notifications/:id/read', error);
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const uid = req.user!.uid;
    const changed = await markAllNotificationsReadRecord(uid);
    if (changed) notifyUsers([uid]);
    res.json({ ok: true });
  } catch (error) {
    handleRouteError(res, 'POST /api/notifications/read-all', error);
  }
});

// ---------- Vite Dev / Static Prod ----------
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Raf Arkadaşı server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
