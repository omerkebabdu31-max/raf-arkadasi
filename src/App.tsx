import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  MessageSquare,
  Bell,
  Plus,
  Settings,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { rafBackend } from './lib/rafBackend.ts';
import { AuthView } from './components/AuthView.tsx';
import { ServerHubModal } from './components/ServerHubModal.tsx';
import { LibraryTab } from './components/LibraryTab.tsx';
import { LoansTab } from './components/LoansTab.tsx';
import { MessagesTab } from './components/MessagesTab.tsx';
import { NotificationsTab } from './components/NotificationsTab.tsx';
import { AddBookTab } from './components/AddBookTab.tsx';
import { SettingsTab } from './components/SettingsTab.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import type {
  MessageDraft,
  Profile,
  Server,
  ServerSnapshot,
  ServerTab,
} from './types.ts';

function readInviteCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('kod') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function clearInviteCodeFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('kod')) {
      url.searchParams.delete('kod');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // ignore
  }
}

const EMPTY_SNAPSHOT: ServerSnapshot = {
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

export default function App() {
  const [booting, setBooting] = useState(true);
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [snapshot, setSnapshot] = useState<ServerSnapshot>(EMPTY_SNAPSHOT);
  const [activeServerId, setActiveServerId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ServerTab>('library');
  const [pendingInviteCode, setPendingInviteCode] = useState<string>(() =>
    readInviteCodeFromUrl()
  );

  const [hubOpen, setHubOpen] = useState(false);
  const [hubInitialTab, setHubInitialTab] = useState<'join' | 'create' | 'profile'>('join');

  const [messageDraft, setMessageDraft] = useState<MessageDraft | null>(null);

  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const remindedServersRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const currentUserId = currentUser?.id ?? '';

  const applySnapshot = useCallback((next: ServerSnapshot, uid: string) => {
    setSnapshot(next);
    const updatedProf = next.profiles.find((p) => p.id === uid);
    if (updatedProf) {
      setCurrentUser((prev) => {
        if (
          prev &&
          prev.id === updatedProf.id &&
          prev.name === updatedProf.name &&
          prev.avatar === updatedProf.avatar &&
          prev.bio === updatedProf.bio &&
          prev.email === (prev.email ?? updatedProf.email)
        ) {
          return prev;
        }
        return { ...updatedProf, email: prev?.email ?? updatedProf.email };
      });
    }
    setActiveServerId((prev) => {
      if (prev && next.servers.some((s) => s.id === prev)) return prev;
      return next.servers[0]?.id || '';
    });
  }, []);

  // refreshData is now a zero-read cache sync because onSnapshot streams all live changes
  const refreshData = useCallback(
    async (userIdOverride?: string) => {
      const uid = userIdOverride ?? currentUserId;
      if (!uid) return;
      const next = await rafBackend.loadSnapshot(uid);
      applySnapshot(next, uid);
    },
    [currentUserId, applySnapshot]
  );

  // Initial session check (no duplicate loadSnapshot — live listeners populate right after)
  useEffect(() => {
    let active = true;
    rafBackend.getCurrentUser().then((user) => {
      if (!active) return;
      if (user) {
        setCurrentUser(user);
      }
      setBooting(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Clean up live listeners on unmount
  useEffect(() => {
    return () => rafBackend.stopLiveSnapshot();
  }, []);

  // Process pending ?kod= invite once logged in
  useEffect(() => {
    if (!currentUserId || !pendingInviteCode) return;
    const code = pendingInviteCode;
    setPendingInviteCode('');
    clearInviteCodeFromUrl();
    rafBackend.joinServer(currentUserId, code).then((res) => {
      if (res.error) {
        showToast(res.error, 'err');
      } else if (res.server) {
        showToast(`"${res.server.name}" sunucusuna katıldınız.`);
        setActiveServerId(res.server.id);
        setActiveTab('library');
      }
    });
  }, [currentUserId, pendingInviteCode, showToast]);

  // Delta-driven realtime subscription (keyed ONLY on stable userId string and activeServerId!)
  useEffect(() => {
    if (!currentUserId) return;
    rafBackend.subscribeLiveSnapshot(currentUserId, activeServerId || undefined, (snap) => {
      applySnapshot(snap, currentUserId);
    });
  }, [currentUserId, activeServerId, applySnapshot]);

  // Automatic deduplicated reminders (runs once per server entry once loans have loaded — 0 extra reads!)
  useEffect(() => {
    if (!currentUserId || !activeServerId || snapshot.loans.length === 0) return;
    const key = `${currentUserId}:${activeServerId}`;
    if (remindedServersRef.current.has(key)) return;
    remindedServersRef.current.add(key);
    rafBackend.runReminders(activeServerId);
  }, [currentUserId, activeServerId, snapshot.loans.length]);

  const activeServer = useMemo(
    () => snapshot.servers.find((s) => s.id === activeServerId) ?? null,
    [snapshot.servers, activeServerId]
  );

  const serverMembers = useMemo(() => {
    if (!activeServer) return [];
    const ids = new Set(
      snapshot.members.filter((m) => m.server_id === activeServer.id).map((m) => m.user_id)
    );
    return snapshot.profiles.filter((p) => ids.has(p.id));
  }, [snapshot.members, snapshot.profiles, activeServer]);

  const serverBooks = useMemo(
    () => (activeServer ? snapshot.books.filter((b) => b.server_id === activeServer.id) : []),
    [snapshot.books, activeServer]
  );

  const serverLoans = useMemo(
    () => (activeServer ? snapshot.loans.filter((l) => l.server_id === activeServer.id) : []),
    [snapshot.loans, activeServer]
  );

  const serverQueue = useMemo(
    () => (activeServer ? snapshot.queue.filter((q) => q.server_id === activeServer.id) : []),
    [snapshot.queue, activeServer]
  );

  const serverMessages = useMemo(
    () => (activeServer ? snapshot.messages.filter((m) => m.server_id === activeServer.id) : []),
    [snapshot.messages, activeServer]
  );

  const serverNotifications = useMemo(
    () =>
      activeServer
        ? snapshot.notifications.filter((n) => n.server_id === activeServer.id)
        : snapshot.notifications,
    [snapshot.notifications, activeServer]
  );

  const unreadMessagesCount = useMemo(() => {
    if (!currentUser) return 0;
    return serverMessages.filter((m) => m.receiver_id === currentUser.id && !m.read_at).length;
  }, [serverMessages, currentUser]);

  const unreadNotificationsCount = useMemo(
    () => serverNotifications.filter((n) => !n.read_at).length,
    [serverNotifications]
  );

  const openMessageWithDraft = useCallback((recipientId: string, text: string) => {
    setMessageDraft({ recipientId, text });
    setActiveTab('messages');
  }, []);

  const handleServerReady = useCallback(
    (server: Server) => {
      setActiveServerId(server.id);
      setActiveTab('library');
      showToast(`"${server.name}" hazır.`);
    },
    [showToast]
  );

  const handleQuickSeedDemo = useCallback(async () => {
    if (!currentUserId) return;
    const res = await rafBackend.seedDemo(currentUserId);
    if (res.error || !res.server) {
      showToast(res.error || 'Örnek sunucu oluşturulamadı.', 'err');
    } else {
      handleServerReady(res.server);
    }
  }, [currentUserId, handleServerReady, showToast]);

  const handleAuthenticated = useCallback((user: Profile) => {
    remindedServersRef.current.clear();
    setCurrentUser(user);
    setActiveTab('library');
  }, []);

  const clearDraft = useCallback(() => setMessageDraft(null), []);

  if (booting) {
    return (
      <div className="min-h-screen bg-[#f7f3e8] flex items-center justify-center text-[#5b4d3f] text-sm">
        Yükleniyor...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthView
        pendingInviteCode={pendingInviteCode}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const tabs: Array<{
    id: ServerTab;
    label: string;
    icon: typeof BookOpen;
    badge?: number;
  }> = [
    { id: 'library', label: 'Kitaplık', icon: BookOpen },
    { id: 'loans', label: 'Ödünçtekiler', icon: Clock },
    { id: 'messages', label: 'Mesajlar', icon: MessageSquare, badge: unreadMessagesCount },
    { id: 'notifications', label: 'Bildirimler', icon: Bell, badge: unreadNotificationsCount },
    { id: 'add', label: '+ Kitap Ekle', icon: Plus },
    { id: 'settings', label: 'Sunucu Ayarları', icon: Settings },
  ];

  const canAddBook = activeServer
    ? activeServer.anyone_add || activeServer.owner === currentUser.id
    : false;

  return (
    <div className="min-h-screen bg-[#f7f3e8] text-[#33281f] flex flex-col md:flex-row">
      {/* Server Sidebar (left on desktop, top bar on mobile) */}
      <nav
        aria-label="Sunucular"
        className="md:w-[74px] shrink-0 bg-[#efe8d8] border-b md:border-b-0 md:border-r border-[#ddd3bf] px-3 py-2.5 md:py-4 flex md:flex-col items-center gap-2.5 md:gap-3 overflow-x-auto md:overflow-x-visible md:overflow-y-auto warm-scroll"
      >
        {/* Server emoji icons */}
        <div className="flex md:flex-col items-center gap-2.5 shrink-0">
          {snapshot.servers.map((srv) => {
            const isActive = srv.id === activeServerId;
            return (
              <button
                key={srv.id}
                type="button"
                title={srv.name}
                aria-label={srv.name}
                onClick={() => {
                  setActiveServerId(srv.id);
                  setActiveTab('library');
                }}
                className={`relative w-12 h-12 rounded-2xl text-2xl flex items-center justify-center transition-all border shrink-0 ${
                  isActive
                    ? 'bg-[#56745a] text-[#fffdf7] border-[#435c46] shadow-sm rounded-xl'
                    : 'bg-[#fffdf7] text-[#33281f] border-[#ddd3bf] hover:border-[#56745a] hover:rounded-xl'
                }`}
              >
                <span>{srv.icon}</span>
              </button>
            );
          })}

          <button
            type="button"
            title="Sunucu oluştur / katıl"
            aria-label="Sunucu oluştur veya katıl"
            onClick={() => {
              setHubInitialTab('join');
              setHubOpen(true);
            }}
            className="w-12 h-12 rounded-2xl border border-dashed border-[#a69882] bg-[#f7f3e8] hover:border-[#56745a] hover:bg-[#e9efe9] text-[#56745a] text-2xl font-light flex items-center justify-center transition-colors shrink-0"
          >
            ＋
          </button>
        </div>

        {/* Profile avatar button */}
        <div className="ml-auto md:ml-0 md:mt-auto pt-0 md:pt-3 md:border-t md:border-[#ddd3bf] shrink-0">
          <button
            type="button"
            title={`${currentUser.name} (Profil)`}
            aria-label="Profil ayarları"
            onClick={() => {
              setHubInitialTab('profile');
              setHubOpen(true);
            }}
            className="w-11 h-11 rounded-full border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xl flex items-center justify-center shadow-xs transition-colors"
          >
            {currentUser.avatar}
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {!activeServer ? (
          <main className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-lg w-full bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#e9efe9] border border-[#c9d6cb] flex items-center justify-center mx-auto text-[#56745a]">
                <BookOpen className="w-7 h-7" />
              </div>
              <h1 className="text-3xl font-bold text-[#33281f]">
                Raf Arkadaşı’na hoş geldiniz
              </h1>
              <p className="text-sm text-[#6b5d4f] leading-relaxed">
                Henüz bir kitaplık sunucusuna üye değilsiniz. Bir davet koduyla katılın, kendi sunucunuzu kurun veya hemen örnek bir raf oluşturun.
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setHubInitialTab('join');
                    setHubOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium"
                >
                  Koda Katıl
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHubInitialTab('create');
                    setHubOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-[#33281f] text-sm font-medium"
                >
                  Sunucu Oluştur
                </button>
                <button
                  type="button"
                  onClick={handleQuickSeedDemo}
                  className="px-4 py-2.5 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#56745a] text-[#33281f] text-sm font-medium inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-[#56745a]" />
                  Örnek sunucu oluştur
                </button>
              </div>
              <div className="pt-2 flex justify-center">
                <PWAInstallButton />
              </div>
            </div>
          </main>
        ) : (
          <>
            {/* Top Header & Horizontal Tabs */}
            <header className="bg-[#fffdf7] border-b border-[#ddd3bf] sticky top-0 z-20">
              <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-2 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl shrink-0">{activeServer.icon}</span>
                  <div className="min-w-0">
                    <h1 className="text-xl sm:text-2xl font-bold text-[#33281f] truncate leading-tight">
                      {activeServer.name}
                    </h1>
                    <p className="text-xs text-[#6b5d4f] truncate">
                      Raf Arkadaşı · {serverMembers.length} üye · {serverBooks.length} kitap
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <PWAInstallButton />
                  <span className="text-xs text-[#6b5d4f] hidden sm:inline">
                    Davet:{' '}
                    <span className="font-mono font-semibold text-[#33281f]">
                      {activeServer.code}
                    </span>
                  </span>
                </div>
              </div>

              {/* Horizontal Navigation Tabs */}
              <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto warm-scroll">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  const isAdd = tab.id === 'add';
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-2.5 text-sm font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-[#56745a] text-[#33281f]'
                          : isAdd
                            ? 'border-transparent text-[#56745a] hover:text-[#435c46]'
                            : 'border-transparent text-[#6b5d4f] hover:text-[#33281f]'
                      }`}
                    >
                      {!isAdd && <Icon className="w-4 h-4 shrink-0" />}
                      <span>{tab.label}</span>
                      {tab.badge && tab.badge > 0 ? (
                        <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#a9503a] text-[#fffdf7] text-[10px] font-bold flex items-center justify-center tabular-nums">
                          {tab.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </header>

            {/* Active Tab Body */}
            <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
              {activeTab === 'library' && (
                <LibraryTab
                  books={serverBooks}
                  loans={serverLoans}
                  queue={serverQueue}
                  profiles={snapshot.profiles}
                  serverMembers={serverMembers}
                  currentUser={currentUser}
                  canAddBook={canAddBook}
                  onRefresh={() => refreshData()}
                  onMessageOwner={openMessageWithDraft}
                  onOpenAdd={() => setActiveTab('add')}
                  onToast={showToast}
                />
              )}

              {activeTab === 'loans' && (
                <LoansTab
                  loans={serverLoans}
                  books={serverBooks}
                  queue={serverQueue}
                  profiles={snapshot.profiles}
                  currentUser={currentUser}
                  onRefresh={() => refreshData()}
                  onMessageUser={openMessageWithDraft}
                  onToast={showToast}
                />
              )}

              {activeTab === 'messages' && (
                <MessagesTab
                  serverId={activeServer.id}
                  currentUser={currentUser}
                  serverMembers={serverMembers}
                  messages={serverMessages}
                  draft={messageDraft}
                  onClearDraft={clearDraft}
                  onRefresh={() => refreshData()}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsTab
                  serverId={activeServer.id}
                  currentUser={currentUser}
                  notifications={serverNotifications}
                  onRefresh={() => refreshData()}
                  onToast={showToast}
                />
              )}

              {activeTab === 'add' && (
                <AddBookTab
                  server={activeServer}
                  currentUser={currentUser}
                  prefill={null}
                  onClearPrefill={() => {}}
                  onAdded={() => {
                    refreshData();
                    setActiveTab('library');
                  }}
                  onToast={showToast}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsTab
                  server={activeServer}
                  currentUser={currentUser}
                  serverMembers={serverMembers}
                  onRefresh={() => refreshData()}
                  onLeft={() => {
                    setActiveServerId('');
                    setActiveTab('library');
                    refreshData();
                  }}
                  onToast={showToast}
                />
              )}
            </main>
          </>
        )}
      </div>

      {/* Server Hub / Profile Modal */}
      {hubOpen && (
        <ServerHubModal
          key={`${hubInitialTab}-${currentUser.id}`}
          open={hubOpen}
          initialTab={hubInitialTab}
          user={currentUser}
          onClose={() => setHubOpen(false)}
          onServerReady={handleServerReady}
          onProfileUpdated={() => refreshData()}
          onSignedOut={() => {
            setCurrentUser(null);
            setSnapshot(EMPTY_SNAPSHOT);
            setActiveServerId('');
          }}
          onSwitchUser={handleAuthenticated}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border px-4 py-2.5 shadow-lg text-sm flex items-center gap-2 ${
            toast.tone === 'err'
              ? 'bg-[#f6e7e3] border-[#d8a79c] text-[#a9503a]'
              : 'bg-[#fffdf7] border-[#b7cbb9] text-[#33281f]'
          }`}
        >
          {toast.tone === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#a9503a]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#56745a]" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
