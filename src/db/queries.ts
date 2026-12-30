import crypto from 'crypto';
import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  books,
  loans,
  members,
  messages,
  notifications,
  queue,
  servers,
  users,
} from './schema.ts';
import type {
  Book,
  BookCondition,
  DirectMessage,
  Loan,
  Member,
  NotificationItem,
  NotificationKind,
  Profile,
  QueueEntry,
  Server,
  ServerSnapshot,
} from '../types.ts';

const DB_ERROR_MSG = 'Veritabanı işlemi şu anda tamamlanamadı. Lütfen daha sonra tekrar deneyin.';

function wrapDbError(context: string, error: unknown): never {
  console.error(`DB error (${context}):`, error);
  throw new Error(DB_ERROR_MSG, { cause: error });
}

function makeId(prefix = 'id'): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[crypto.randomInt(0, chars.length)];
  }
  return `KITAP-${suffix}`;
}

export function cleanInviteCode(raw: string): string {
  let value = (raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (value.includes('kod=')) {
    try {
      const parsed = new URL(value.startsWith('http') ? value : `https://example.com/${value}`);
      const kod = parsed.searchParams.get('kod');
      if (kod) value = kod;
    } catch {
      const m = value.match(/[?&]kod=([^&#\s]+)/i);
      if (m?.[1]) value = decodeURIComponent(m[1]);
    }
  }
  return value
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/İ/g, 'I')
    .replace(/ı/g, 'I')
    .replace(/i/g, 'I')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function normalizeCodeKey(code: string): string {
  return cleanInviteCode(code).replace(/[^A-Z0-9]/g, '');
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function daysUntilDue(dueDate: string): number {
  const [y, m, d] = dueDate.split('-').map(Number);
  const due = new Date(y, (m || 1) - 1, d || 1);
  due.setHours(0, 0, 0, 0);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDateTr(iso: string): string {
  const parts = iso.split('T')[0].split('-');
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : iso;
}

function mapProfile(row: typeof users.$inferSelect): Profile {
  return {
    id: row.uid,
    name: row.name,
    email: row.email || undefined,
    avatar: row.avatar,
    bio: row.bio,
    created_at: row.createdAt.toISOString(),
  };
}

function mapServer(row: typeof servers.$inferSelect): Server {
  return {
    id: row.id,
    name: row.name,
    descr: row.descr,
    icon: row.icon,
    code: row.code,
    owner: row.ownerUid,
    anyone_add: row.anyoneAdd,
    created_at: row.createdAt.toISOString(),
  };
}

function mapMember(row: typeof members.$inferSelect): Member {
  return {
    server_id: row.serverId,
    user_id: row.userUid,
    joined_at: row.joinedAt.toISOString(),
  };
}

function mapBook(row: typeof books.$inferSelect): Book {
  return {
    id: row.id,
    server_id: row.serverId,
    owner: row.ownerUid,
    title: row.title,
    author: row.author,
    category: row.category,
    pages: row.pages ?? null,
    descr: row.descr,
    cover: row.cover,
    cond: row.cond as BookCondition,
    status: row.status as Book['status'],
    created_at: row.createdAt.toISOString(),
  };
}

function mapLoan(row: typeof loans.$inferSelect): Loan {
  return {
    id: row.id,
    server_id: row.serverId,
    book_id: row.bookId,
    owner_id: row.ownerUid,
    borrower_id: row.borrowerUid,
    due: row.due,
    requested_due: row.requestedDue ?? null,
    extension_note: row.extensionNote ?? '',
    created_at: row.createdAt.toISOString(),
    returned_at: row.returnedAt ? row.returnedAt.toISOString() : null,
  };
}

function mapQueue(row: typeof queue.$inferSelect): QueueEntry {
  return {
    id: row.id,
    server_id: row.serverId,
    book_id: row.bookId,
    user_id: row.userUid,
    created_at: row.createdAt.toISOString(),
  };
}

function mapMessage(row: typeof messages.$inferSelect): DirectMessage {
  return {
    id: row.id,
    server_id: row.serverId,
    sender_id: row.senderUid,
    receiver_id: row.receiverUid,
    body: row.body,
    read_at: row.readAt ? row.readAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
  };
}

function mapNotification(row: typeof notifications.$inferSelect): NotificationItem {
  return {
    id: row.id,
    server_id: row.serverId,
    user_id: row.userUid,
    kind: row.kind as NotificationKind,
    title: row.title,
    body: row.body,
    dedupe_key: row.dedupeKey,
    read_at: row.readAt ? row.readAt.toISOString() : null,
    created_at: row.createdAt.toISOString(),
  };
}

function buildBookCoverSvg(title: string, author: string, bg: string, accent: string): string {
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);
  const safeAuthor = author
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="400" viewBox="0 0 280 400">
    <rect width="280" height="400" fill="${bg}"/>
    <rect x="0" y="0" width="16" height="400" fill="${accent}" opacity="0.9"/>
    <rect x="34" y="34" width="218" height="332" fill="none" stroke="#fffdf7" stroke-opacity="0.32" stroke-width="1.5"/>
    <circle cx="143" cy="148" r="34" fill="none" stroke="#fffdf7" stroke-opacity="0.35" stroke-width="1.5"/>
    <path d="M127 148h32M143 132v32" stroke="#fffdf7" stroke-opacity="0.35" stroke-width="1.5"/>
    <text x="143" y="236" text-anchor="middle" fill="#fffdf7" font-family="Georgia, serif" font-size="18" font-weight="bold">${safeTitle}</text>
    <text x="143" y="274" text-anchor="middle" fill="#fffdf7" fill-opacity="0.82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1">${safeAuthor}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

// ---------- USERS ----------
export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string
): Promise<Profile> {
  try {
    const cleanEmail = (email || '').trim().slice(0, 200);
    const defaultName =
      (displayName || cleanEmail.split('@')[0] || 'Okur').trim().slice(0, 80) || 'Okur';

    const [row] = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        name: defaultName,
        avatar: '📚',
        bio: '',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: cleanEmail },
      })
      .returning();

    return mapProfile(row);
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: { name: string; avatar: string; bio: string }
): Promise<Profile | null> {
  try {
    const [row] = await db
      .update(users)
      .set({
        name: patch.name,
        avatar: patch.avatar,
        bio: patch.bio,
      })
      .where(eq(users.uid, uid))
      .returning();
    return row ? mapProfile(row) : null;
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

export async function isServerMember(serverId: string, uid: string): Promise<boolean> {
  try {
    const [row] = await db
      .select({ userUid: members.userUid })
      .from(members)
      .where(and(eq(members.serverId, serverId), eq(members.userUid, uid)))
      .limit(1);
    return Boolean(row);
  } catch (error) {
    wrapDbError('isServerMember', error);
  }
}

export async function getUserServerIds(uid: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ serverId: members.serverId })
      .from(members)
      .where(eq(members.userUid, uid));
    return rows.map((r) => r.serverId);
  } catch (error) {
    wrapDbError('getUserServerIds', error);
  }
}

export async function getServerMemberUids(serverId: string): Promise<string[]> {
  try {
    const rows = await db
      .select({ userUid: members.userUid })
      .from(members)
      .where(eq(members.serverId, serverId));
    return rows.map((r) => r.userUid);
  } catch (error) {
    wrapDbError('getServerMemberUids', error);
  }
}

// ---------- SNAPSHOT ----------
export async function getSnapshotForUser(uid: string): Promise<ServerSnapshot> {
  try {
    const myMemberships = await db
      .select()
      .from(members)
      .where(eq(members.userUid, uid));
    const myServerIds = myMemberships.map((m) => m.serverId);

    const [selfRows, notifRows] = await Promise.all([
      db.select().from(users).where(eq(users.uid, uid)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userUid, uid))
        .orderBy(desc(notifications.createdAt))
        .limit(150),
    ]);

    if (myServerIds.length === 0) {
      return {
        profiles: selfRows.map(mapProfile),
        servers: [],
        members: [],
        books: [],
        loans: [],
        queue: [],
        messages: [],
        wishes: [],
        reviews: [],
        notifications: notifRows.map(mapNotification),
      };
    }

    const [
      serverRows,
      allMemberRows,
      bookRows,
      loanRows,
      queueRows,
      msgRows,
    ] = await Promise.all([
      db
        .select()
        .from(servers)
        .where(inArray(servers.id, myServerIds))
        .orderBy(asc(servers.createdAt)),
      db.select().from(members).where(inArray(members.serverId, myServerIds)),
      db
        .select()
        .from(books)
        .where(inArray(books.serverId, myServerIds))
        .orderBy(desc(books.createdAt)),
      db
        .select()
        .from(loans)
        .where(inArray(loans.serverId, myServerIds))
        .orderBy(asc(loans.due)),
      db
        .select()
        .from(queue)
        .where(inArray(queue.serverId, myServerIds))
        .orderBy(asc(queue.createdAt)),
      db
        .select()
        .from(messages)
        .where(
          and(
            inArray(messages.serverId, myServerIds),
            or(eq(messages.senderUid, uid), eq(messages.receiverUid, uid))
          )
        )
        .orderBy(asc(messages.createdAt)),
    ]);

    const userUidSet = new Set<string>([uid, ...allMemberRows.map((m) => m.userUid)]);
    const profileRows = await db
      .select()
      .from(users)
      .where(inArray(users.uid, Array.from(userUidSet)));

    return {
      profiles: profileRows.map(mapProfile),
      servers: serverRows.map(mapServer),
      members: allMemberRows.map(mapMember),
      books: bookRows.map(mapBook),
      loans: loanRows.map(mapLoan),
      queue: queueRows.map(mapQueue),
      messages: msgRows.map(mapMessage),
      wishes: [],
      reviews: [],
      notifications: notifRows.map(mapNotification),
    };
  } catch (error) {
    wrapDbError('getSnapshotForUser', error);
  }
}

// ---------- SERVERS ----------
async function findUniqueInviteCode(): Promise<string> {
  for (let i = 0; i < 12; i++) {
    const code = generateInviteCode();
    const [existing] = await db
      .select({ id: servers.id })
      .from(servers)
      .where(eq(servers.code, code))
      .limit(1);
    if (!existing) return code;
  }
  return `KITAP-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

export async function createServerRecord(
  uid: string,
  input: { name: string; descr: string; icon: string; anyoneAdd: boolean }
): Promise<Server> {
  try {
    const code = await findUniqueInviteCode();
    const serverId = makeId('srv');
    const created = await db.transaction(async (tx) => {
      const [srv] = await tx
        .insert(servers)
        .values({
          id: serverId,
          name: input.name,
          descr: input.descr,
          icon: input.icon,
          code,
          ownerUid: uid,
          anyoneAdd: input.anyoneAdd,
        })
        .returning();
      await tx.insert(members).values({
        serverId: srv.id,
        userUid: uid,
      });
      return srv;
    });
    return mapServer(created);
  } catch (error) {
    wrapDbError('createServerRecord', error);
  }
}

export async function seedDemoServerRecord(uid: string): Promise<Server> {
  try {
    const code = await findUniqueInviteCode();
    const serverId = makeId('srv');
    const created = await db.transaction(async (tx) => {
      const [srv] = await tx
        .insert(servers)
        .values({
          id: serverId,
          name: 'Mahalle Kitaplığı',
          descr: 'Klasik ve çağdaş Türk edebiyatından seçkin kitapların bulunduğu örnek raf.',
          icon: '🏡',
          code,
          ownerUid: uid,
          anyoneAdd: true,
        })
        .returning();
      await tx.insert(members).values({ serverId: srv.id, userUid: uid });
      await tx.insert(books).values([
        {
          id: makeId('book'),
          serverId: srv.id,
          ownerUid: uid,
          title: 'Kürk Mantolu Madonna',
          author: 'Sabahattin Ali',
          category: 'Roman',
          pages: 160,
          descr: 'Raif Efendi ve Maria Puder’in unutulmaz hikayesi.',
          cover: buildBookCoverSvg('Kürk Mantolu Madonna', 'Sabahattin Ali', '#7c4335', '#52281e'),
          cond: 'Çok İyi',
          status: 'Müsait',
        },
        {
          id: makeId('book'),
          serverId: srv.id,
          ownerUid: uid,
          title: 'Saatleri Ayarlama Enstitüsü',
          author: 'Ahmet Hamdi Tanpınar',
          category: 'Roman',
          pages: 382,
          descr: 'Doğu ve Batı arasında modernleşmenin ince ironisi.',
          cover: buildBookCoverSvg('Saatleri Ayarlama', 'A. H. Tanpınar', '#48604b', '#314434'),
          cond: 'Yeni',
          status: 'Müsait',
        },
        {
          id: makeId('book'),
          serverId: srv.id,
          ownerUid: uid,
          title: 'İnce Memed',
          author: 'Yaşar Kemal',
          category: 'Roman',
          pages: 436,
          descr: 'Toroslar’da adalet arayan genç Memed’in destansı hikayesi.',
          cover: buildBookCoverSvg('İnce Memed', 'Yaşar Kemal', '#56473a', '#3a2f26'),
          cond: 'Hafif Yıpranmış',
          status: 'Müsait',
        },
      ]);
      return srv;
    });
    return mapServer(created);
  } catch (error) {
    wrapDbError('seedDemoServerRecord', error);
  }
}

export async function joinServerByCode(
  uid: string,
  rawCode: string,
  userName: string
): Promise<{ server?: Server; notFound?: boolean; cleanedCode: string; ownerUid?: string }> {
  try {
    const cleaned = cleanInviteCode(rawCode);
    const bare = normalizeCodeKey(cleaned);
    const candidates = Array.from(
      new Set([
        cleaned,
        cleaned.startsWith('KITAP-')
          ? cleaned
          : bare.startsWith('KITAP') && bare.length === 9
            ? `KITAP-${bare.slice(5)}`
            : `KITAP-${bare}`,
      ])
    ).filter(Boolean);

    const matched = await db
      .select()
      .from(servers)
      .where(inArray(servers.code, candidates))
      .limit(1);

    const srv = matched[0];
    if (!srv) {
      return { notFound: true, cleanedCode: cleaned };
    }

    const already = await db
      .select({ userUid: members.userUid })
      .from(members)
      .where(and(eq(members.serverId, srv.id), eq(members.userUid, uid)))
      .limit(1);

    if (already.length === 0) {
      await db.transaction(async (tx) => {
        await tx
          .insert(members)
          .values({ serverId: srv.id, userUid: uid })
          .onConflictDoNothing();
        if (srv.ownerUid !== uid) {
          await tx.insert(notifications).values({
            id: makeId('notif'),
            serverId: srv.id,
            userUid: srv.ownerUid,
            kind: 'member',
            title: 'Yeni üye katıldı',
            body: `${userName}, "${srv.name}" sunucusuna katıldı.`,
          });
        }
      });
    }

    return { server: mapServer(srv), cleanedCode: cleaned, ownerUid: srv.ownerUid };
  } catch (error) {
    wrapDbError('joinServerByCode', error);
  }
}

export async function regenerateServerCode(
  serverId: string,
  uid: string
): Promise<{ code?: string; forbidden?: boolean }> {
  try {
    const [srv] = await db.select().from(servers).where(eq(servers.id, serverId)).limit(1);
    if (!srv || srv.ownerUid !== uid) return { forbidden: true };
    const nextCode = await findUniqueInviteCode();
    await db.update(servers).set({ code: nextCode }).where(eq(servers.id, serverId));
    return { code: nextCode };
  } catch (error) {
    wrapDbError('regenerateServerCode', error);
  }
}

export async function updateServerAnyoneAdd(
  serverId: string,
  uid: string,
  anyoneAdd: boolean
): Promise<{ forbidden?: boolean }> {
  try {
    const [srv] = await db.select().from(servers).where(eq(servers.id, serverId)).limit(1);
    if (!srv || srv.ownerUid !== uid) return { forbidden: true };
    await db.update(servers).set({ anyoneAdd }).where(eq(servers.id, serverId));
    return {};
  } catch (error) {
    wrapDbError('updateServerAnyoneAdd', error);
  }
}

export async function leaveServerRecord(
  serverId: string,
  uid: string
): Promise<{
  notFound?: boolean;
  deleted?: boolean;
  newOwnerUid?: string;
  newOwnerName?: string;
  remainingUids: string[];
}> {
  try {
    return await db.transaction(async (tx) => {
      const [srv] = await tx.select().from(servers).where(eq(servers.id, serverId)).limit(1);
      if (!srv) return { notFound: true, remainingUids: [] };

      const [membership] = await tx
        .select({ userUid: members.userUid })
        .from(members)
        .where(and(eq(members.serverId, serverId), eq(members.userUid, uid)))
        .limit(1);
      if (!membership) return { notFound: true, remainingUids: [] };

      await tx
        .delete(members)
        .where(and(eq(members.serverId, serverId), eq(members.userUid, uid)));

      const remaining = await tx
        .select({ userUid: members.userUid })
        .from(members)
        .where(eq(members.serverId, serverId))
        .orderBy(asc(members.joinedAt));

      const remainingUids = remaining.map((r) => r.userUid);

      if (remainingUids.length === 0) {
        await tx.delete(servers).where(eq(servers.id, serverId));
        return { deleted: true, remainingUids: [] };
      }

      if (srv.ownerUid === uid) {
        const nextOwnerUid = remainingUids[0];
        await tx
          .update(servers)
          .set({ ownerUid: nextOwnerUid })
          .where(eq(servers.id, serverId));

        const [nextOwner] = await tx
          .select({ name: users.name })
          .from(users)
          .where(eq(users.uid, nextOwnerUid))
          .limit(1);

        await tx.insert(notifications).values({
          id: makeId('notif'),
          serverId,
          userUid: nextOwnerUid,
          kind: 'member',
          title: 'Sunucu kuruculuğu size devredildi',
          body: `"${srv.name}" sunucusunun önceki kurucusu ayrıldığı için yeni kurucu siz oldunuz.`,
        });

        return {
          newOwnerUid: nextOwnerUid,
          newOwnerName: nextOwner?.name,
          remainingUids,
        };
      }

      return { remainingUids };
    });
  } catch (error) {
    wrapDbError('leaveServerRecord', error);
  }
}

// ---------- BOOKS ----------
export async function createBookRecord(
  uid: string,
  input: {
    serverId: string;
    title: string;
    author: string;
    category: string;
    pages: number | null;
    descr: string;
    cover: string;
    cond: BookCondition;
  }
): Promise<{ book?: Book; error?: string; status?: number }> {
  try {
    const [srv] = await db.select().from(servers).where(eq(servers.id, input.serverId)).limit(1);
    if (!srv || !(await isServerMember(input.serverId, uid))) {
      return { error: 'Bu sunucuya erişim yetkiniz yok.', status: 403 };
    }
    if (!srv.anyoneAdd && srv.ownerUid !== uid) {
      return { error: 'Bu sunucuda yalnızca kurucu kitap ekleyebilir.', status: 403 };
    }

    const palette = [
      ['#48604b', '#314434'],
      ['#7c4335', '#52281e'],
      ['#56473a', '#3a2f26'],
      ['#3d5361', '#283842'],
    ];
    const [bg, accent] = palette[Math.floor(Math.random() * palette.length)];

    const [row] = await db
      .insert(books)
      .values({
        id: makeId('book'),
        serverId: input.serverId,
        ownerUid: uid,
        title: input.title,
        author: input.author,
        category: input.category || 'Genel',
        pages: input.pages,
        descr: input.descr,
        cover: input.cover || buildBookCoverSvg(input.title, input.author, bg, accent),
        cond: input.cond,
        status: 'Müsait',
      })
      .returning();

    return { book: mapBook(row) };
  } catch (error) {
    wrapDbError('createBookRecord', error);
  }
}

export async function updateBookRecord(
  uid: string,
  bookId: string,
  patch: Partial<{
    title: string;
    author: string;
    category: string;
    pages: number | null;
    descr: string;
    cover: string;
    cond: BookCondition;
  }>
): Promise<{ serverId?: string; forbidden?: boolean }> {
  try {
    const [existing] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!existing || existing.ownerUid !== uid) return { forbidden: true };

    const updateSet: Partial<typeof books.$inferInsert> = {};
    if (patch.title !== undefined) updateSet.title = patch.title;
    if (patch.author !== undefined) updateSet.author = patch.author;
    if (patch.category !== undefined) updateSet.category = patch.category;
    if (patch.pages !== undefined) updateSet.pages = patch.pages;
    if (patch.descr !== undefined) updateSet.descr = patch.descr;
    if (patch.cover !== undefined) updateSet.cover = patch.cover;
    if (patch.cond !== undefined) updateSet.cond = patch.cond;

    if (Object.keys(updateSet).length > 0) {
      await db.update(books).set(updateSet).where(eq(books.id, bookId));
    }
    return { serverId: existing.serverId };
  } catch (error) {
    wrapDbError('updateBookRecord', error);
  }
}

export async function deleteBookRecord(
  uid: string,
  bookId: string
): Promise<{ serverId?: string; forbidden?: boolean }> {
  try {
    const [existing] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!existing || existing.ownerUid !== uid) return { forbidden: true };
    await db.delete(books).where(eq(books.id, bookId));
    return { serverId: existing.serverId };
  } catch (error) {
    wrapDbError('deleteBookRecord', error);
  }
}

// ---------- LOANS, QUEUE & REMINDERS ----------
export async function lendBookRecord(
  ownerUid: string,
  ownerName: string,
  bookId: string,
  borrowerUid: string,
  due: string
): Promise<{ serverId?: string; error?: string; status?: number }> {
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book || book.ownerUid !== ownerUid) {
      return { error: 'Bu kitabı yalnızca sahibi ödünç verebilir.', status: 403 };
    }
    if (book.status !== 'Müsait') {
      return { error: 'Bu kitap zaten ödünç verilmiş.', status: 400 };
    }
    if (!(await isServerMember(book.serverId, borrowerUid))) {
      return { error: 'Seçilen kullanıcı bu sunucunun üyesi değil.', status: 400 };
    }

    await db.transaction(async (tx) => {
      await tx.update(books).set({ status: 'Ödünç Verildi' }).where(eq(books.id, book.id));
      await tx.insert(loans).values({
        id: makeId('loan'),
        serverId: book.serverId,
        bookId: book.id,
        ownerUid,
        borrowerUid,
        due,
      });
      await tx
        .delete(queue)
        .where(and(eq(queue.bookId, book.id), eq(queue.userUid, borrowerUid)));
      await tx.insert(notifications).values({
        id: makeId('notif'),
        serverId: book.serverId,
        userUid: borrowerUid,
        kind: 'loan',
        title: 'Ödünç kitap verildi',
        body: `${ownerName}, "${book.title}" kitabını size ödünç verdi. Teslim tarihi: ${formatDateTr(due)}.`,
      });
    });

    return { serverId: book.serverId };
  } catch (error) {
    wrapDbError('lendBookRecord', error);
  }
}

export async function returnBookRecord(
  ownerUid: string,
  bookId: string
): Promise<{ serverId?: string; notifiedName?: string; error?: string; status?: number }> {
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book || book.ownerUid !== ownerUid) {
      return { error: 'İade işlemini yalnızca kitap sahibi onaylayabilir.', status: 403 };
    }

    const notifiedName = await db.transaction(async (tx) => {
      await tx
        .update(loans)
        .set({ returnedAt: new Date() })
        .where(and(eq(loans.bookId, book.id), isNull(loans.returnedAt)));

      await tx.update(books).set({ status: 'Müsait' }).where(eq(books.id, book.id));

      const nextRows = await tx
        .select()
        .from(queue)
        .where(eq(queue.bookId, book.id))
        .orderBy(asc(queue.createdAt))
        .limit(1);

      const next = nextRows[0];
      if (!next) return undefined;

      const [nextUser] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.uid, next.userUid))
        .limit(1);

      await tx.insert(notifications).values({
        id: makeId('notif'),
        serverId: book.serverId,
        userUid: next.userUid,
        kind: 'queue',
        title: 'Sıra size geldi!',
        body: `"${book.title}" kitabı iade edildi ve şu an müsait. Kitap sahibine mesaj atabilirsiniz.`,
      });

      return nextUser?.name;
    });

    return { serverId: book.serverId, notifiedName };
  } catch (error) {
    wrapDbError('returnBookRecord', error);
  }
}

export async function requestLoanExtensionRecord(
  borrowerUid: string,
  borrowerName: string,
  loanId: string,
  requestedDue: string,
  note: string
): Promise<{ serverId?: string; ownerUid?: string; error?: string; status?: number }> {
  try {
    const [loan] = await db.select().from(loans).where(eq(loans.id, loanId)).limit(1);
    if (!loan || loan.returnedAt) {
      return { error: 'Aktif ödünç kaydı bulunamadı.', status: 404 };
    }
    if (loan.borrowerUid !== borrowerUid) {
      return { error: 'Süre uzatma talebini yalnızca kitabı alan kişi gönderebilir.', status: 403 };
    }
    const today = todayIso();
    const minBase = loan.due > today ? loan.due : today;
    if (requestedDue <= minBase) {
      return {
        error: `Yeni teslim tarihi ${formatDateTr(minBase)} tarihinden sonra olmalıdır.`,
        status: 400,
      };
    }

    const [book] = await db
      .select({ title: books.title })
      .from(books)
      .where(eq(books.id, loan.bookId))
      .limit(1);
    const bookTitle = book?.title || 'Kitap';

    await db.transaction(async (tx) => {
      await tx
        .update(loans)
        .set({ requestedDue, extensionNote: note })
        .where(eq(loans.id, loan.id));

      await tx.insert(notifications).values({
        id: makeId('notif'),
        serverId: loan.serverId,
        userUid: loan.ownerUid,
        kind: 'reminder',
        title: 'Ek süre isteği',
        body: `${borrowerName}, "${bookTitle}" kitabı için teslim tarihinin ${formatDateTr(requestedDue)} tarihine uzatılmasını istedi.${note ? ` Not: "${note}"` : ''}`,
      });
    });

    return { serverId: loan.serverId, ownerUid: loan.ownerUid };
  } catch (error) {
    wrapDbError('requestLoanExtensionRecord', error);
  }
}

export async function respondLoanExtensionRecord(
  ownerUid: string,
  ownerName: string,
  loanId: string,
  action: 'approve' | 'reject'
): Promise<{ serverId?: string; borrowerUid?: string; newDue?: string; error?: string; status?: number }> {
  try {
    const [loan] = await db.select().from(loans).where(eq(loans.id, loanId)).limit(1);
    if (!loan || loan.returnedAt) {
      return { error: 'Aktif ödünç kaydı bulunamadı.', status: 404 };
    }
    if (loan.ownerUid !== ownerUid) {
      return { error: 'Bu isteği yalnızca kitap sahibi yanıtlayabilir.', status: 403 };
    }
    if (!loan.requestedDue) {
      return { error: 'Bekleyen bir süre uzatma isteği yok.', status: 400 };
    }

    const [book] = await db
      .select({ title: books.title })
      .from(books)
      .where(eq(books.id, loan.bookId))
      .limit(1);
    const bookTitle = book?.title || 'Kitap';
    const nextDue = loan.requestedDue;

    await db.transaction(async (tx) => {
      if (action === 'approve') {
        await tx
          .update(loans)
          .set({ due: nextDue, requestedDue: null, extensionNote: '' })
          .where(eq(loans.id, loan.id));

        await tx.insert(notifications).values({
          id: makeId('notif'),
          serverId: loan.serverId,
          userUid: loan.borrowerUid,
          kind: 'reminder',
          title: 'Ek süre onaylandı',
          body: `${ownerName}, "${bookTitle}" kitabı için yeni teslim tarihini ${formatDateTr(nextDue)} olarak onayladı.`,
        });
      } else {
        await tx
          .update(loans)
          .set({ requestedDue: null, extensionNote: '' })
          .where(eq(loans.id, loan.id));

        await tx.insert(notifications).values({
          id: makeId('notif'),
          serverId: loan.serverId,
          userUid: loan.borrowerUid,
          kind: 'reminder',
          title: 'Ek süre isteği reddedildi',
          body: `${ownerName}, "${bookTitle}" kitabı için ${formatDateTr(nextDue)} tarihli ek süre isteğini onaylamadı. Mevcut teslim tarihi: ${formatDateTr(loan.due)}.`,
        });
      }
    });

    return {
      serverId: loan.serverId,
      borrowerUid: loan.borrowerUid,
      newDue: action === 'approve' ? nextDue : undefined,
    };
  } catch (error) {
    wrapDbError('respondLoanExtensionRecord', error);
  }
}

export async function extendLoanDueRecord(
  ownerUid: string,
  ownerName: string,
  loanId: string,
  newDue: string
): Promise<{ serverId?: string; borrowerUid?: string; error?: string; status?: number }> {
  try {
    const [loan] = await db.select().from(loans).where(eq(loans.id, loanId)).limit(1);
    if (!loan || loan.returnedAt) {
      return { error: 'Aktif ödünç kaydı bulunamadı.', status: 404 };
    }
    if (loan.ownerUid !== ownerUid) {
      return { error: 'Teslim tarihini yalnızca kitap sahibi güncelleyebilir.', status: 403 };
    }
    const today = todayIso();
    if (newDue < today) {
      return { error: 'Yeni teslim tarihi bugünden önce olamaz.', status: 400 };
    }
    if (newDue === loan.due) {
      return { error: 'Lütfen mevcut teslim tarihinden farklı bir tarih seçin.', status: 400 };
    }

    const [book] = await db
      .select({ title: books.title })
      .from(books)
      .where(eq(books.id, loan.bookId))
      .limit(1);
    const bookTitle = book?.title || 'Kitap';

    await db.transaction(async (tx) => {
      await tx
        .update(loans)
        .set({ due: newDue, requestedDue: null, extensionNote: '' })
        .where(eq(loans.id, loan.id));

      await tx.insert(notifications).values({
        id: makeId('notif'),
        serverId: loan.serverId,
        userUid: loan.borrowerUid,
        kind: 'reminder',
        title: 'Teslim tarihi güncellendi',
        body: `${ownerName}, "${bookTitle}" kitabı için teslim tarihini ${formatDateTr(newDue)} olarak güncelledi.`,
      });
    });

    return { serverId: loan.serverId, borrowerUid: loan.borrowerUid };
  } catch (error) {
    wrapDbError('extendLoanDueRecord', error);
  }
}

export async function toggleQueueRecord(
  uid: string,
  userName: string,
  bookId: string
): Promise<{ serverId?: string; joined?: boolean; error?: string; status?: number }> {
  try {
    const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
    if (!book || !(await isServerMember(book.serverId, uid))) {
      return { error: 'Bu sunucuya erişim yetkiniz yok.', status: 403 };
    }

    const existing = await db
      .select({ id: queue.id })
      .from(queue)
      .where(and(eq(queue.bookId, book.id), eq(queue.userUid, uid)))
      .limit(1);

    if (existing.length > 0) {
      await db.delete(queue).where(eq(queue.id, existing[0].id));
      return { serverId: book.serverId, joined: false };
    }

    await db.transaction(async (tx) => {
      await tx.insert(queue).values({
        id: makeId('q'),
        serverId: book.serverId,
        bookId: book.id,
        userUid: uid,
      });
      if (book.ownerUid !== uid) {
        await tx.insert(notifications).values({
          id: makeId('notif'),
          serverId: book.serverId,
          userUid: book.ownerUid,
          kind: 'queue',
          title: 'Sıraya yeni katılım',
          body: `${userName}, "${book.title}" kitabı için sıraya girdi.`,
        });
      }
    });

    return { serverId: book.serverId, joined: true };
  } catch (error) {
    wrapDbError('toggleQueueRecord', error);
  }
}

export async function runServerReminders(
  uid: string,
  serverId: string
): Promise<number> {
  try {
    if (!(await isServerMember(serverId, uid))) return 0;

    const activeLoans = await db
      .select()
      .from(loans)
      .where(and(eq(loans.serverId, serverId), isNull(loans.returnedAt)));

    if (activeLoans.length === 0) return 0;

    const serverBooks = await db
      .select({ id: books.id, title: books.title })
      .from(books)
      .where(eq(books.serverId, serverId));
    const titleMap = new Map(serverBooks.map((b) => [b.id, b.title]));
    const today = todayIso();

    const toInsert: Array<typeof notifications.$inferInsert> = [];

    for (const loan of activeLoans) {
      const diff = daysUntilDue(loan.due);
      if (diff > 2) continue;

      const title = titleMap.get(loan.bookId) || 'Kitap';
      const msg =
        diff < 0
          ? `"${title}" kitabının teslim tarihi ${Math.abs(diff)} gün gecikti.`
          : diff === 0
            ? `"${title}" kitabının teslim günü bugün.`
            : `"${title}" kitabının teslimine ${diff} gün kaldı.`;

      toInsert.push(
        {
          id: makeId('notif'),
          serverId,
          userUid: loan.borrowerUid,
          kind: 'reminder',
          title: diff < 0 ? 'Gecikmiş teslim hatırlatması' : 'Teslim hatırlatması',
          body: msg,
          dedupeKey: `rem-${loan.id}-${today}-b`,
        },
        {
          id: makeId('notif'),
          serverId,
          userUid: loan.ownerUid,
          kind: 'reminder',
          title: 'Ödünç takip hatırlatması',
          body: msg,
          dedupeKey: `rem-${loan.id}-${today}-o`,
        }
      );
    }

    if (toInsert.length === 0) return 0;

    const inserted = await db
      .insert(notifications)
      .values(toInsert)
      .onConflictDoNothing({ target: [notifications.userUid, notifications.dedupeKey] })
      .returning({ id: notifications.id });

    return inserted.length;
  } catch (error) {
    wrapDbError('runServerReminders', error);
  }
}

// ---------- MESSAGES ----------
export async function createMessageRecord(
  senderUid: string,
  serverId: string,
  receiverUid: string,
  body: string
): Promise<{ message?: DirectMessage; error?: string; status?: number }> {
  try {
    const [canSend, canRecv] = await Promise.all([
      isServerMember(serverId, senderUid),
      isServerMember(serverId, receiverUid),
    ]);
    if (!canSend || !canRecv) {
      return { error: 'Bu sunucuda mesajlaşma yetkiniz yok.', status: 403 };
    }

    const [row] = await db
      .insert(messages)
      .values({
        id: makeId('msg'),
        serverId,
        senderUid,
        receiverUid,
        body,
      })
      .returning();

    return { message: mapMessage(row) };
  } catch (error) {
    wrapDbError('createMessageRecord', error);
  }
}

export async function markMessagesRead(
  uid: string,
  serverId: string,
  otherUid: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(messages)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(messages.serverId, serverId),
          eq(messages.senderUid, otherUid),
          eq(messages.receiverUid, uid),
          isNull(messages.readAt)
        )
      )
      .returning({ id: messages.id });
    return updated.length > 0;
  } catch (error) {
    wrapDbError('markMessagesRead', error);
  }
}

// ---------- NOTIFICATIONS ----------
export async function markNotificationReadRecord(
  uid: string,
  notificationId: string
): Promise<boolean> {
  try {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.id, notificationId), eq(notifications.userUid, uid)))
      .returning({ id: notifications.id });
    return updated.length > 0;
  } catch (error) {
    wrapDbError('markNotificationReadRecord', error);
  }
}

export async function markAllNotificationsReadRecord(uid: string): Promise<boolean> {
  try {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userUid, uid), isNull(notifications.readAt)))
      .returning({ id: notifications.id });
    return updated.length > 0;
  } catch (error) {
    wrapDbError('markAllNotificationsReadRecord', error);
  }
}
