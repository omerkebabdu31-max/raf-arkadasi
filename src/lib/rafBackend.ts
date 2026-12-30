import { onAuthStateChanged } from 'firebase/auth';
import { auth, authFetch, logOut, signInWithGoogle as fbSignInWithGoogle } from './firebase.ts';
import { normalizeTr } from './utils.ts';
import type {
  Book,
  BookCondition,
  Profile,
  Server,
  ServerSnapshot,
} from '../types.ts';

function emptySnapshot(): ServerSnapshot {
  return {
    profiles: [],
    servers: [],
    members: [],
    books: [],
    loans: [],
    queue: [],
    messages: [],
    wishes: [],
    reviews: [],
    notifications: [],
  };
}

function waitForAuthReady(): Promise<void> {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, () => {
      unsub();
      resolve();
    });
  });
}

async function readJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
  try {
    return (await res.json()) as T & { error?: string };
  } catch {
    return {} as T & { error?: string };
  }
}

// ---------- Authenticated SSE Live Sync ----------
let activeLiveUserId: string | null = null;
let liveCallback: ((snap: ServerSnapshot) => void) | null = null;
let streamAbort: AbortController | null = null;
let refreshDebounce: number | null = null;
let reconnectTimer: number | null = null;
let reconnectAttempts = 0;

function stopStreamOnly(): void {
  if (streamAbort) {
    streamAbort.abort();
    streamAbort = null;
  }
  if (refreshDebounce !== null) {
    window.clearTimeout(refreshDebounce);
    refreshDebounce = null;
  }
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function stopAllLive(): void {
  stopStreamOnly();
  activeLiveUserId = null;
  liveCallback = null;
  reconnectAttempts = 0;
}

async function fetchSnapshotAndEmit(): Promise<ServerSnapshot> {
  if (!auth.currentUser) return emptySnapshot();
  const res = await authFetch('/api/snapshot');
  if (!res.ok) {
    const body = await readJsonSafe<{ error?: string }>(res);
    throw new Error(body.error || 'Veriler yüklenemedi.');
  }
  const snap = (await res.json()) as ServerSnapshot;
  if (liveCallback && activeLiveUserId === auth.currentUser?.uid) {
    liveCallback(snap);
  }
  return snap;
}

function scheduleRefresh(): void {
  if (refreshDebounce !== null) window.clearTimeout(refreshDebounce);
  refreshDebounce = window.setTimeout(() => {
    refreshDebounce = null;
    if (activeLiveUserId && auth.currentUser?.uid === activeLiveUserId) {
      fetchSnapshotAndEmit().catch((err) => {
        console.warn('Live snapshot refresh failed:', err);
      });
    }
  }, 120);
}

async function connectSseLoop(uid: string): Promise<void> {
  stopStreamOnly();
  if (!activeLiveUserId || activeLiveUserId !== uid || !auth.currentUser) return;

  const controller = new AbortController();
  streamAbort = controller;

  try {
    const res = await authFetch('/api/events', {
      method: 'GET',
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    });

    if (!res.ok || !res.body) {
      throw new Error(`SSE HTTP ${res.status}`);
    }

    reconnectAttempts = 0;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (!controller.signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';

      for (const chunk of parts) {
        const line = chunk.trim();
        if (!line.startsWith('data:')) continue;
        const rawJson = line.slice('data:'.length).trim();
        try {
          const evt = JSON.parse(rawJson) as { type?: string };
          if (evt.type === 'changed') {
            scheduleRefresh();
          }
        } catch {
          // ignore malformed keepalive
        }
      }
    }
  } catch (err) {
    if (controller.signal.aborted) return;
    console.warn('SSE disconnected:', err instanceof Error ? err.message : err);
  }

  if (controller.signal.aborted || activeLiveUserId !== uid) return;

  // Bounded backoff: 10s, 20s, max 30s (no tight reconnect loops)
  reconnectAttempts = Math.min(reconnectAttempts + 1, 3);
  const delayMs = reconnectAttempts * 10000;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (activeLiveUserId === uid && auth.currentUser?.uid === uid) {
      connectSseLoop(uid);
    }
  }, delayMs);
}

export const rafBackend = {
  isRemote: true,
  isFirebase: false,

  // ---------- AUTH ----------
  async getCurrentUser(): Promise<Profile | null> {
    await waitForAuthReady();
    if (!auth.currentUser) return null;
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) return null;
      const data = await readJsonSafe<{ user: Profile | null }>(res);
      return data.user ?? null;
    } catch (err) {
      console.error('getCurrentUser failed:', err);
      return null;
    }
  },

  async signInWithGoogle(): Promise<{ user?: Profile; error?: string }> {
    try {
      await fbSignInWithGoogle();
      const res = await authFetch('/api/auth/me');
      const data = await readJsonSafe<{ user?: Profile }>(res);
      if (!res.ok || !data.user) {
        return { error: data.error || 'Profiliniz veritabanına kaydedilemedi. Lütfen tekrar deneyin.' };
      }
      return { user: data.user };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        return { error: 'Giriş penceresi kapatıldı.' };
      }
      if (code === 'auth/popup-blocked') {
        return { error: 'Tarayıcı açılır pencereyi engelledi. Lütfen izin verip tekrar deneyin.' };
      }
      return { error: 'Google ile giriş yapılırken bir hata oluştu.' };
    }
  },

  async signIn(_email: string, _password: string): Promise<{ user?: Profile; error?: string }> {
    return this.signInWithGoogle();
  },

  async signUp(
    _name: string,
    _email: string,
    _password: string,
    _avatar = '📚'
  ): Promise<{ user?: Profile; error?: string }> {
    return this.signInWithGoogle();
  },

  async signInAsDemo(_key: 'ayse' | 'mehmet' | 'zeynep'): Promise<Profile> {
    const res = await this.signInWithGoogle();
    if (!res.user) throw new Error(res.error || 'Giriş yapılamadı.');
    return res.user;
  },

  async signOut(): Promise<void> {
    stopAllLive();
    await logOut();
  },

  async updateProfile(
    _userId: string,
    patch: { name: string; avatar: string; bio: string }
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Profil güncellenemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Sunucuya ulaşılamadı. Lütfen tekrar deneyin.' };
    }
  },

  // ---------- SNAPSHOT & REALTIME ----------
  async loadSnapshot(_userId: string): Promise<ServerSnapshot> {
    if (!auth.currentUser) return emptySnapshot();
    try {
      const res = await authFetch('/api/snapshot');
      if (!res.ok) {
        const body = await readJsonSafe<{ error?: string }>(res);
        throw new Error(body.error || 'Veriler yüklenemedi.');
      }
      return (await res.json()) as ServerSnapshot;
    } catch (err) {
      console.error('loadSnapshot failed:', err);
      return emptySnapshot();
    }
  },

  subscribeLiveSnapshot(
    userId: string,
    _activeServerId: string | undefined,
    onUpdate: (snap: ServerSnapshot) => void
  ): void {
    liveCallback = onUpdate;
    if (activeLiveUserId === userId) return;

    stopAllLive();
    activeLiveUserId = userId;
    liveCallback = onUpdate;

    fetchSnapshotAndEmit().catch((err) => {
      console.warn('Initial snapshot load failed:', err);
    });
    connectSseLoop(userId);
  },

  stopLiveSnapshot(): void {
    stopAllLive();
  },

  subscribeRealtime(_onChange: () => void, _activeServerId?: string): () => void {
    return () => undefined;
  },

  // ---------- SERVERS ----------
  async createServer(
    _userId: string,
    payload: { name: string; descr: string; icon: string; anyone_add: boolean }
  ): Promise<{ server?: Server; error?: string }> {
    try {
      const res = await authFetch('/api/servers', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<{ server?: Server }>(res);
      if (!res.ok || !data.server) {
        return { error: data.error || 'Sunucu oluşturulamadı.' };
      }
      scheduleRefresh();
      return { server: data.server };
    } catch {
      return { error: 'Sunucu oluşturulurken bağlantı hatası oluştu.' };
    }
  },

  async joinServer(_userId: string, rawInput: string): Promise<{ server?: Server; error?: string }> {
    try {
      const res = await authFetch('/api/servers/join', {
        method: 'POST',
        body: JSON.stringify({ code: rawInput }),
      });
      const data = await readJsonSafe<{ server?: Server }>(res);
      if (!res.ok || !data.server) {
        return { error: data.error || 'Sunucuya katılınamadı.' };
      }
      scheduleRefresh();
      return { server: data.server };
    } catch {
      return { error: 'Sunucuya katılırken bağlantı hatası oluştu.' };
    }
  },

  async seedDemo(_userId: string): Promise<{ server?: Server; error?: string }> {
    try {
      const res = await authFetch('/api/servers/seed-demo', {
        method: 'POST',
      });
      const data = await readJsonSafe<{ server?: Server }>(res);
      if (!res.ok || !data.server) {
        return { error: data.error || 'Örnek sunucu oluşturulamadı.' };
      }
      scheduleRefresh();
      return { server: data.server };
    } catch {
      return { error: 'Örnek sunucu oluşturulurken bağlantı hatası oluştu.' };
    }
  },

  async regenerateCode(serverId: string, _userId: string): Promise<{ code?: string; error?: string }> {
    try {
      const res = await authFetch(`/api/servers/${encodeURIComponent(serverId)}/new-code`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ code?: string }>(res);
      if (!res.ok || !data.code) {
        return { error: data.error || 'Davet kodu yenilenemedi.' };
      }
      scheduleRefresh();
      return { code: data.code };
    } catch {
      return { error: 'Davet kodu yenilenirken bağlantı hatası oluştu.' };
    }
  },

  async toggleAnyoneAdd(
    serverId: string,
    _userId: string,
    value: boolean
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/servers/${encodeURIComponent(serverId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ anyone_add: Boolean(value) }),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Ayar güncellenemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async leaveServer(
    serverId: string
  ): Promise<{ deleted?: boolean; newOwnerName?: string; error?: string }> {
    try {
      const res = await authFetch(`/api/servers/${encodeURIComponent(serverId)}/leave`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ deleted?: boolean; newOwnerName?: string }>(res);
      if (!res.ok) return { error: data.error || 'Sunucudan ayrılınamadı.' };
      scheduleRefresh();
      return { deleted: Boolean(data.deleted), newOwnerName: data.newOwnerName };
    } catch {
      return { error: 'Sunucudan ayrılırken bağlantı hatası oluştu.' };
    }
  },

  async removeMember(
    serverId: string,
    actorId: string,
    targetUserId: string
  ): Promise<{ error?: string }> {
    if (actorId !== targetUserId) {
      return { error: 'Başka bir üyeyi çıkaramazsınız; yalnızca kendiniz ayrılabilirsiniz.' };
    }
    const res = await this.leaveServer(serverId);
    return res.error ? { error: res.error } : {};
  },

  // ---------- BOOKS ----------
  async addBook(
    _userId: string,
    payload: {
      server_id: string;
      title: string;
      author: string;
      category: string;
      pages: number | null;
      descr: string;
      cover: string;
      cond: BookCondition;
    }
  ): Promise<{ book?: Book; error?: string }> {
    try {
      const res = await authFetch('/api/books', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<{ book?: Book }>(res);
      if (!res.ok || !data.book) {
        return { error: data.error || 'Kitap eklenemedi.' };
      }
      scheduleRefresh();
      return { book: data.book };
    } catch {
      return { error: 'Kitap eklenirken bağlantı hatası oluştu.' };
    }
  },

  async updateBook(
    _userId: string,
    bookId: string,
    patch: Partial<Pick<Book, 'title' | 'author' | 'category' | 'pages' | 'descr' | 'cover' | 'cond'>> & {
      server_id?: string;
    }
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/books/${encodeURIComponent(bookId)}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Kitap güncellenemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Kitap güncellenirken bağlantı hatası oluştu.' };
    }
  },

  async deleteBook(_userId: string, bookId: string, _serverId?: string): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/books/${encodeURIComponent(bookId)}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Kitap silinemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Kitap silinirken bağlantı hatası oluştu.' };
    }
  },

  // ---------- LOANS, QUEUE & REMINDERS ----------
  async lendBook(
    _ownerId: string,
    bookId: string,
    borrowerId: string,
    due: string,
    _serverId?: string,
    _bookTitle?: string
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/books/${encodeURIComponent(bookId)}/lend`, {
        method: 'POST',
        body: JSON.stringify({ borrowerId, due }),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Ödünç verme işlemi başarısız.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async giveBackBook(
    _ownerId: string,
    bookId: string,
    _serverId?: string,
    _bookTitle?: string
  ): Promise<{ notifiedName?: string; error?: string }> {
    try {
      const res = await authFetch(`/api/books/${encodeURIComponent(bookId)}/return`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ notifiedName?: string }>(res);
      if (!res.ok) return { error: data.error || 'İade işlemi başarısız.' };
      scheduleRefresh();
      return { notifiedName: data.notifiedName };
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async requestLoanExtension(
    loanId: string,
    requestedDue: string,
    note: string
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/loans/${encodeURIComponent(loanId)}/request-extension`, {
        method: 'POST',
        body: JSON.stringify({ requestedDue, note }),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Süre uzatma isteği gönderilemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async respondLoanExtension(
    loanId: string,
    action: 'approve' | 'reject'
  ): Promise<{ newDue?: string; error?: string }> {
    try {
      const res = await authFetch(`/api/loans/${encodeURIComponent(loanId)}/respond-extension`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      const data = await readJsonSafe<{ ok?: boolean; newDue?: string }>(res);
      if (!res.ok) return { error: data.error || 'İşlem tamamlanamadı.' };
      scheduleRefresh();
      return { newDue: data.newDue };
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async extendLoanDue(loanId: string, newDue: string): Promise<{ error?: string }> {
    try {
      const res = await authFetch(`/api/loans/${encodeURIComponent(loanId)}/extend`, {
        method: 'POST',
        body: JSON.stringify({ newDue }),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Teslim tarihi güncellenemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Bağlantı hatası oluştu.' };
    }
  },

  async toggleQueue(
    _serverId: string,
    bookId: string,
    _userId: string
  ): Promise<{ joined: boolean; error?: string }> {
    try {
      const res = await authFetch(`/api/books/${encodeURIComponent(bookId)}/queue-toggle`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ joined?: boolean }>(res);
      if (!res.ok) return { joined: false, error: data.error || 'Sıra işlemi başarısız.' };
      scheduleRefresh();
      return { joined: Boolean(data.joined) };
    } catch {
      return { joined: false, error: 'Bağlantı hatası oluştu.' };
    }
  },

  async runReminders(serverId: string): Promise<number> {
    try {
      const res = await authFetch(`/api/servers/${encodeURIComponent(serverId)}/remind`, {
        method: 'POST',
      });
      if (!res.ok) return 0;
      const data = await readJsonSafe<{ count?: number }>(res);
      if (data.count && data.count > 0) scheduleRefresh();
      return data.count ?? 0;
    } catch {
      return 0;
    }
  },

  // ---------- MESSAGES ----------
  async sendMessage(
    serverId: string,
    _senderId: string,
    receiverId: string,
    body: string
  ): Promise<{ error?: string }> {
    try {
      const res = await authFetch('/api/messages', {
        method: 'POST',
        body: JSON.stringify({ server_id: serverId, receiver_id: receiverId, body }),
      });
      const data = await readJsonSafe<{ ok?: boolean }>(res);
      if (!res.ok) return { error: data.error || 'Mesaj gönderilemedi.' };
      scheduleRefresh();
      return {};
    } catch {
      return { error: 'Mesaj gönderilirken bağlantı hatası oluştu.' };
    }
  },

  async markConversationRead(
    serverId: string,
    _myUserId: string,
    otherUserId: string
  ): Promise<void> {
    try {
      const res = await authFetch('/api/messages/read', {
        method: 'POST',
        body: JSON.stringify({ server_id: serverId, other_user_id: otherUserId }),
      });
      if (res.ok) scheduleRefresh();
    } catch {
      // ignore
    }
  },

  // ---------- NOTIFICATIONS ----------
  async markNotificationRead(_userId: string, notificationId: string): Promise<void> {
    try {
      const res = await authFetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
        method: 'POST',
      });
      if (res.ok) scheduleRefresh();
    } catch {
      // ignore
    }
  },

  async markAllNotificationsRead(_userId: string): Promise<void> {
    try {
      const res = await authFetch('/api/notifications/read-all', { method: 'POST' });
      if (res.ok) scheduleRefresh();
    } catch {
      // ignore
    }
  },

};

export { normalizeTr };
