import { useState } from 'react';
import { Download, Share, PlusSquare, X, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Uygulamayı Yükle</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9d6cb] bg-[#e9efe9] hover:bg-[#dce6dd] text-[#33281f] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#56745a] shrink-0" />
          <span>iPhone’a Ekle</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#33281f]/45 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl bg-[#fffdf7] border border-[#ddd3bf] p-6 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#33281f]">
                    iPhone / iPad’e Yükle
                  </h3>
                  <p className="text-xs text-[#6b5d4f] mt-0.5">
                    Raf Arkadaşı’nı ana ekrandan tam ekran uygulama olarak açın.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Kapat"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 rounded-lg text-[#6b5d4f] hover:bg-[#efe8d8]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-3 text-sm text-[#33281f]">
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#e9efe9] text-[#56745a] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Safari’de alt çubuktaki{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#56745a]">
                      <Share className="w-3.5 h-3.5" /> Paylaş
                    </span>{' '}
                    düğmesine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#e9efe9] text-[#56745a] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Listeyi aşağı kaydırıp{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#56745a]">
                      <PlusSquare className="w-3.5 h-3.5" /> Ana Ekrana Ekle
                    </span>{' '}
                    seçeneğine dokunun.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-[#e9efe9] text-[#56745a] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Sağ üstteki <strong>Ekle</strong> düğmesine basın. Simge ana ekranınızda görünecektir.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] py-2.5 text-sm font-medium transition-colors"
              >
                Anladım
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
