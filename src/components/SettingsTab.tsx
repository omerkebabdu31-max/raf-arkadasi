import { useState } from 'react';
import { Copy, Check, RefreshCw, Link as LinkIcon, LogOut } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import type { Profile, Server } from '../types.ts';

interface SettingsTabProps {
  server: Server;
  currentUser: Profile;
  serverMembers: Profile[];
  onRefresh: () => void;
  onLeft: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function SettingsTab({
  server,
  currentUser,
  serverMembers,
  onRefresh,
  onLeft,
  onToast,
}: SettingsTabProps) {
  const isOwner = server.owner === currentUser.id;
  const isAlone = serverMembers.length <= 1;
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busy, setBusy] = useState(false);

  const inviteUrl = `${window.location.origin}${window.location.pathname}?kod=${encodeURIComponent(
    server.code
  )}`;

  async function copyText(text: string, type: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'code') {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      } else {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      }
      onToast(type === 'code' ? 'Davet kodu kopyalandı.' : 'Davet bağlantısı kopyalandı.');
    } catch {
      onToast('Kopyalama desteklenmedi; lütfen metni elle seçin.', 'err');
    }
  }

  async function handleRegenerate() {
    setBusy(true);
    try {
      const res = await rafBackend.regenerateCode(server.id, currentUser.id);
      if (res.error) {
        onToast(res.error, 'err');
      } else {
        onToast(`Yeni davet kodu oluşturuldu: ${res.code}`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAnyoneAdd() {
    setBusy(true);
    try {
      const res = await rafBackend.toggleAnyoneAdd(
        server.id,
        currentUser.id,
        !server.anyone_add
      );
      if (res.error) {
        onToast(res.error, 'err');
      } else {
        onToast(
          !server.anyone_add
            ? 'Artık tüm üyeler kitap ekleyebilir.'
            : 'Kitap ekleme yalnızca kurucuya sınırlandı.'
        );
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveServer() {
    setBusy(true);
    try {
      const res = await rafBackend.leaveServer(server.id);
      if (res.error) {
        onToast(res.error, 'err');
      } else if (res.deleted) {
        onToast(`"${server.name}" sunucusu silindi ve ayrıldınız.`);
        onLeft();
      } else if (res.newOwnerName) {
        onToast(`Ayrıldınız. Kuruculuk ${res.newOwnerName} adlı üyeye devredildi.`);
        onLeft();
      } else {
        onToast(`"${server.name}" sunucusundan ayrıldınız.`);
        onLeft();
      }
    } finally {
      setBusy(false);
      setConfirmLeave(false);
    }
  }

  return (
    <div className="space-y-5 max-w-2xl">
      {/* Server Info & Invite Code */}
      <section className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#efe8d8] border border-[#ddd3bf] flex items-center justify-center text-2xl shrink-0">
            {server.icon}
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#33281f]">{server.name}</h2>
            {server.descr && (
              <p className="text-sm text-[#6b5d4f] mt-0.5 leading-relaxed">{server.descr}</p>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[#e8dfd0] space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5">
              Davet Kodu
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-4 py-2 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] font-mono text-base font-bold text-[#33281f] tracking-wider">
                {server.code}
              </div>
              <button
                type="button"
                onClick={() => copyText(server.code, 'code')}
                className="px-3.5 py-2 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium inline-flex items-center gap-1.5"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Kopyalandı' : 'Kodu Kopyala'}
              </button>
              <button
                type="button"
                onClick={() => copyText(inviteUrl, 'link')}
                className="px-3.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1.5"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-[#56745a]" /> : <LinkIcon className="w-3.5 h-3.5 text-[#56745a]" />}
                Bağlantı Kopyala
              </button>
              {isOwner && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRegenerate}
                  className="px-3.5 py-2 rounded-lg border border-[#e3c2ba] bg-[#f6e7e3] hover:bg-[#edd7d1] text-[#a9503a] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Kodu Yenile
                </button>
              )}
            </div>
          </div>

          {isOwner && (
            <div className="pt-3 border-t border-[#e8dfd0] flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#33281f]">Herkes kitap ekleyebilir</p>
                <p className="text-xs text-[#6b5d4f]">
                  Kapatırsanız yalnızca sunucu kurucusu yeni kitap ekleyebilir.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={server.anyone_add}
                disabled={busy}
                onClick={handleToggleAnyoneAdd}
                className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                  server.anyone_add ? 'bg-[#56745a]' : 'bg-[#cfc4ae]'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full bg-[#fffdf7] shadow-sm transition-transform absolute top-0.5 ${
                    server.anyone_add ? 'translate-x-5.5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Member Directory */}
      <section className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-[#33281f]">Üyeler</h3>
          <span className="text-xs text-[#6b5d4f] tabular-nums">
            {serverMembers.length} üye
          </span>
        </div>

        <div className="divide-y divide-[#e8dfd0]">
          {serverMembers.map((m) => {
            const isSrvOwner = m.id === server.owner;
            return (
              <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl shrink-0">{m.avatar}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[#33281f] truncate">
                        {m.name}
                      </span>
                      {isSrvOwner && (
                        <span className="text-[11px] font-medium text-[#56745a]">
                          Kurucu
                        </span>
                      )}
                      {m.id === currentUser.id && !isSrvOwner && (
                        <span className="text-[11px] text-[#8a7c6b]">Siz</span>
                      )}
                    </div>
                    {m.bio && (
                      <p className="text-xs text-[#6b5d4f] truncate">{m.bio}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Self-Leave Section (available to every member including the owner) */}
      <section className="bg-[#fffdf7] border border-[#e3c2ba] rounded-xl p-5 space-y-3">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-[#a9503a]">Sunucudan Ayrıl</h3>
          <p className="text-xs text-[#6b5d4f] leading-relaxed">
            {isOwner
              ? isAlone
                ? 'Bu sunucudaki tek üyesiniz. Ayrıldığınızda sunucu kalıcı olarak silinir.'
                : 'Kurucu dahil hiç kimse başka bir üyeyi çıkaramaz. Siz ayrıldığınızda kuruculuk en eski üyeye devredilir.'
              : 'İstediğiniz zaman bu sunucudan ayrılabilirsiniz. Daha sonra davet koduyla yeniden katılabilirsiniz.'}
          </p>
        </div>

        {!confirmLeave ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmLeave(true)}
            className="px-3.5 py-2 rounded-lg border border-[#e3c2ba] bg-[#f6e7e3] hover:bg-[#edd7d1] text-[#a9503a] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sunucudan Ayrıl
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={handleLeaveServer}
              className="px-3.5 py-2 rounded-lg bg-[#a9503a] hover:bg-[#8c3f2c] text-[#fffdf7] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              {busy ? 'Ayrılınıyor...' : 'Ayrılmayı Onayla'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmLeave(false)}
              className="px-3.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:bg-[#efe8d8] text-[#33281f] text-xs font-medium"
            >
              Vazgeç
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
