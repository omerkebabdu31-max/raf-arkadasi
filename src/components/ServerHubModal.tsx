import { useState, type FormEvent } from 'react';
import { X, AlertCircle, CheckCircle2, LogOut, Sparkles } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import type { Profile, Server } from '../types.ts';

const SERVER_ICONS = ['📚', '🏡', '☕', '🌿', '🏛️', '📖', '🦉', '🌲', '🎨', '🕯️'];
const PROFILE_ICONS = ['📚', '🌿', '☕', '📖', '🦉', '🍂', '🕯️', '✒️', '🎧', '🌻'];

interface ServerHubModalProps {
  open: boolean;
  initialTab?: 'join' | 'create' | 'profile';
  user: Profile;
  onClose: () => void;
  onServerReady: (server: Server) => void;
  onProfileUpdated: () => void;
  onSignedOut: () => void;
  onSwitchUser?: (user: Profile) => void;
}

export function ServerHubModal({
  open,
  initialTab = 'join',
  user,
  onClose,
  onServerReady,
  onProfileUpdated,
  onSignedOut,
  onSwitchUser,
}: ServerHubModalProps) {
  const [tab, setTab] = useState<'join' | 'create' | 'profile'>(initialTab);
  const [joinCode, setJoinCode] = useState('');
  const [serverName, setServerName] = useState('');
  const [serverDescr, setServerDescr] = useState('');
  const [serverIcon, setServerIcon] = useState('📚');
  const [anyoneAdd, setAnyoneAdd] = useState(true);

  const [profName, setProfName] = useState(user.name);
  const [profAvatar, setProfAvatar] = useState(user.avatar);
  const [profBio, setProfBio] = useState(user.bio);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await rafBackend.joinServer(user.id, joinCode);
      if (res.error || !res.server) {
        setError(res.error || 'Sunucuya katılınamadı.');
      } else {
        setJoinCode('');
        onServerReady(res.server);
        onClose();
      }
    } catch {
      setError('Sunucuya katılırken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await rafBackend.createServer(user.id, {
        name: serverName,
        descr: serverDescr,
        icon: serverIcon,
        anyone_add: anyoneAdd,
      });
      if (res.error || !res.server) {
        setError(res.error || 'Sunucu oluşturulamadı.');
      } else {
        setServerName('');
        setServerDescr('');
        onServerReady(res.server);
        onClose();
      }
    } catch {
      setError('Sunucu oluşturulurken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSeedDemo() {
    setError('');
    setBusy(true);
    try {
      const res = await rafBackend.seedDemo(user.id);
      if (res.error || !res.server) {
        setError(res.error || 'Örnek sunucu oluşturulamadı.');
      } else {
        onServerReady(res.server);
        onClose();
      }
    } catch {
      setError('Örnek sunucu oluşturulurken beklenmeyen bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const res = await rafBackend.updateProfile(user.id, {
        name: profName,
        avatar: profAvatar,
        bio: profBio,
      });
      if (res.error) {
        setError(res.error);
      } else {
        setSuccess('Profil bilgileriniz kaydedildi.');
        onProfileUpdated();
      }
    } catch {
      setError('Profil kaydedilirken bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await rafBackend.signOut();
    onClose();
    onSignedOut();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#33281f]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#fffdf7] border border-[#ddd3bf] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#e8dfd0]">
          <h2 className="text-xl font-bold text-[#33281f]">
            Sunucu ve Profil
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#6b5d4f] hover:bg-[#efe8d8] hover:text-[#33281f]"
            aria-label="Kapat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex border-b border-[#e8dfd0] bg-[#f7f3e8]/60 px-4 pt-2 gap-1">
          {[
            { id: 'join' as const, label: 'Koda Katıl' },
            { id: 'create' as const, label: 'Sunucu Oluştur' },
            { id: 'profile' as const, label: 'Profilim' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setSuccess('');
              }}
              className={`px-3.5 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'border-[#56745a] text-[#33281f] bg-[#fffdf7]'
                  : 'border-transparent text-[#6b5d4f] hover:text-[#33281f]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-5 max-h-[75vh] overflow-y-auto warm-scroll">
          {error && (
            <div className="mb-4 flex items-start gap-2 text-xs text-[#a9503a] bg-[#f6e7e3] border border-[#e3c2ba] rounded-lg px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="mb-4 flex items-start gap-2 text-xs text-[#435c46] bg-[#e9efe9] border border-[#c9d6cb] rounded-lg px-3 py-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{success}</span>
            </div>
          )}

          {tab === 'join' && (
            <div className="space-y-4">
              <p className="text-sm text-[#6b5d4f] leading-relaxed">
                Arkadaşınızdan aldığınız <strong>KITAP-XXXX</strong> biçimindeki davet kodunu girin (büyük/küçük harf duyarsızdır).
              </p>
              <form onSubmit={handleJoin} className="space-y-3">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Örn. KITAP-8492"
                  required
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f] placeholder:text-[#9c8e7c] focus:border-[#56745a] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium transition-colors disabled:opacity-60"
                >
                  {busy ? 'Katılınıyor...' : 'Sunucuya Katıl'}
                </button>
              </form>

              <div className="pt-4 border-t border-[#e8dfd0]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSeedDemo}
                  className="w-full py-2.5 px-4 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#56745a] text-sm font-medium text-[#33281f] flex items-center justify-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-[#56745a]" />
                  <span>Örnek sunucu oluştur</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'create' && (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5">
                  Sunucu Simgesi
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {SERVER_ICONS.map((icon) => (
                    <button
                      key={icon}
                      type="button"
                      onClick={() => setServerIcon(icon)}
                      className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center ${
                        serverIcon === icon
                          ? 'border-[#56745a] bg-[#e9efe9]'
                          : 'border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#b8aa8f]'
                      }`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="srv-name">
                  Sunucu Adı
                </label>
                <input
                  id="srv-name"
                  type="text"
                  required
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                  placeholder="Örn. Moda Okuma Kulübü"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f] focus:border-[#56745a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="srv-descr">
                  Açıklama
                </label>
                <textarea
                  id="srv-descr"
                  rows={2}
                  value={serverDescr}
                  onChange={(e) => setServerDescr(e.target.value)}
                  placeholder="Bu kitaplıkta hangi tür kitapları paylaşıyorsunuz?"
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f] focus:border-[#56745a] focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 text-sm text-[#33281f] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={anyoneAdd}
                  onChange={(e) => setAnyoneAdd(e.target.checked)}
                  className="mt-1 accent-[#56745a]"
                />
                <span>
                  <span className="font-medium block">Herkes kitap ekleyebilir</span>
                  <span className="text-xs text-[#6b5d4f]">
                    Kapalıysa yalnızca sunucu kurucusu yeni kitap ekleyebilir.
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium transition-colors disabled:opacity-60"
              >
                {busy ? 'Oluşturuluyor...' : 'Sunucuyu Oluştur'}
              </button>

              <div className="pt-3 border-t border-[#e8dfd0]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSeedDemo}
                  className="w-full py-2 px-4 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#56745a] text-xs font-medium text-[#33281f] flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#56745a]" />
                  <span>Örnek sunucu oluştur</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'profile' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5">
                    Profil Simgesi
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PROFILE_ICONS.map((icon) => (
                      <button
                        key={icon}
                        type="button"
                        onClick={() => setProfAvatar(icon)}
                        className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center ${
                          profAvatar === icon
                            ? 'border-[#56745a] bg-[#e9efe9]'
                            : 'border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#b8aa8f]'
                        }`}
                      >
                        {icon}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="prof-name">
                    Görünen Ad
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f] focus:border-[#56745a] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="prof-bio">
                    Kısa Biyografi
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={2}
                    value={profBio}
                    onChange={(e) => setProfBio(e.target.value)}
                    placeholder="Hangi tür kitapları seversiniz?"
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f] focus:border-[#56745a] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium transition-colors disabled:opacity-60"
                >
                  Profili Kaydet
                </button>
              </form>

              {!rafBackend.isRemote && onSwitchUser && (
                <div className="pt-4 border-t border-[#e8dfd0]">
                  <p className="text-xs font-medium text-[#6b5d4f] mb-2">
                    Örnek Hesap Değiştir (Önizleme):
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['ayse', 'mehmet', 'zeynep'] as const).map((key) => {
                      const label = key === 'ayse' ? '🌿 Ayşe' : key === 'mehmet' ? '☕ Mehmet' : '📖 Zeynep';
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={async () => {
                            const next = await rafBackend.signInAsDemo(key);
                            onSwitchUser(next);
                            onClose();
                          }}
                          className="py-1.5 px-2 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#56745a] text-xs font-medium text-[#33281f]"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[#e8dfd0]">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full py-2 px-4 rounded-lg border border-[#e3c2ba] bg-[#f6e7e3] hover:bg-[#edd7d1] text-[#a9503a] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Çıkış Yap</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
