import { useState } from 'react';
import { BookOpen, AlertCircle } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import type { Profile } from '../types.ts';

interface AuthViewProps {
  pendingInviteCode?: string;
  onAuthenticated: (user: Profile) => void;
}

export function AuthView({ pendingInviteCode, onAuthenticated }: AuthViewProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleGoogleSignIn() {
    setError('');
    setBusy(true);
    try {
      const res = await rafBackend.signInWithGoogle();
      if (res.error || !res.user) {
        setError(res.error || 'Giriş tamamlanamadı.');
      } else {
        onAuthenticated(res.user);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f3e8] text-[#33281f] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#56745a] text-[#fffdf7] mb-4 shadow-sm">
            <BookOpen className="w-7 h-7" strokeWidth={1.75} />
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#33281f]">
            Raf Arkadaşı
          </h1>
          <p className="mt-2 text-sm text-[#6b5d4f] max-w-xs mx-auto leading-relaxed">
            Arkadaşlarınızla, komşularınızla ve okuma kulübünüzle kitap paylaşın ve ödünç takibi yapın.
          </p>
          {pendingInviteCode && (
            <p className="mt-3 text-xs font-medium text-[#56745a] bg-[#e9efe9] border border-[#c9d6cb] rounded-lg px-3 py-2 inline-block">
              Davet kodu algılandı: <span className="font-mono font-bold">{pendingInviteCode}</span> — giriş yapınca sunucuya katılacaksınız.
            </p>
          )}
        </div>

        <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-6 shadow-[0_2px_12px_rgba(51,40,31,0.05)] space-y-5">
          <div className="text-center space-y-1.5">
            <h2 className="text-xl font-bold text-[#33281f]">Ortak Kitaplığa Katılın</h2>
            <p className="text-xs text-[#6b5d4f] leading-relaxed">
              Tüm kitaplar, ödünçler, davet kodları ve mesajlar tüm cihazlarınız arasında anlık olarak senkronize edilir.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 text-xs text-[#a9503a] bg-[#f6e7e3] border border-[#e3c2ba] rounded-lg px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="w-full py-3 px-4 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium transition-colors flex items-center justify-center gap-2.5 disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{busy ? 'Giriş yapılıyor...' : 'Google ile Giriş Yap'}</span>
          </button>

          <p className="text-[11px] text-[#8a7c6b] text-center leading-relaxed">
            Giriş yaptıktan sonra profil adınızı ve simgenizi istediğiniz zaman düzenleyebilirsiniz.
          </p>
        </div>
        <div className="mt-5 flex justify-center">
          <PWAInstallButton />
        </div>
      </div>
    </div>
  );
}
