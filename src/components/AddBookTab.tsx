import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Upload,
  AlertCircle,
  CheckCircle2,
  BookOpen,
  ZoomIn,
} from 'lucide-react';
import { ImageLightbox } from './ImageLightbox.tsx';
import { rafBackend } from '../lib/rafBackend.ts';
import { compressCoverImage, formatFileSizeTr, isSafeCoverUrl } from '../lib/utils.ts';
import type { BookCondition, BookPrefill, Profile, Server } from '../types.ts';

const CONDITIONS: BookCondition[] = ['Yeni', 'Çok İyi', 'Hafif Yıpranmış', 'Notlu'];

interface AddBookTabProps {
  server: Server;
  currentUser: Profile;
  prefill?: BookPrefill | null;
  onClearPrefill: () => void;
  onAdded: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function AddBookTab({
  server,
  currentUser,
  prefill,
  onClearPrefill,
  onAdded,
  onToast,
}: AddBookTabProps) {
  const canAdd = server.anyone_add || server.owner === currentUser.id;

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('Roman');
  const [pages, setPages] = useState('');
  const [cond, setCond] = useState<BookCondition>('Çok İyi');
  const [cover, setCover] = useState('');
  const [coverNote, setCoverNote] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [descr, setDescr] = useState('');

  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (prefill) {
      if (prefill.title) setTitle(prefill.title);
      if (prefill.author) setAuthor(prefill.author);
      if (prefill.category) setCategory(prefill.category);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    setError('');
    setCoverNote('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCompressing(true);
    try {
      const res = await compressCoverImage(file);
      if (res.error || !res.dataUrl) {
        setError(res.error || 'Fotoğraf işlenemedi.');
      } else {
        setCover(res.dataUrl);
        if (res.originalBytes && res.finalBytes) {
          if (res.originalBytes > res.finalBytes + 1024) {
            setCoverNote(
              `Fotoğraf otomatik optimize edildi: ${formatFileSizeTr(res.originalBytes)} → ${formatFileSizeTr(res.finalBytes)}`
            );
          } else {
            setCoverNote(`Fotoğraf hazır (${formatFileSizeTr(res.finalBytes)}).`);
          }
        }
      }
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (cover.trim() && !isSafeCoverUrl(cover.trim())) {
      setError('Kapak bağlantısı geçerli bir https:// URL veya görsel olmalıdır.');
      return;
    }
    setBusy(true);
    try {
      const pagesNum = pages.trim() ? Number(pages) : null;
      const res = await rafBackend.addBook(currentUser.id, {
        server_id: server.id,
        title,
        author,
        category,
        pages: pagesNum && pagesNum > 0 ? pagesNum : null,
        descr,
        cover,
        cond,
      });
      if (res.error) {
        setError(res.error);
      } else {
        setTitle('');
        setAuthor('');
        setPages('');
        setDescr('');
        setCover('');
        setCoverNote('');
        onToast('Kitap rafınıza eklendi.');
        onAdded();
      }
    } finally {
      setBusy(false);
    }
  }

  if (!canAdd) {
    return (
      <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-8 text-center max-w-xl mx-auto">
        <BookOpen className="w-8 h-8 text-[#b5a68e] mx-auto mb-3" />
        <h2 className="text-xl font-bold text-[#33281f]">Kitap ekleme kısıtlı</h2>
        <p className="text-sm text-[#6b5d4f] mt-2 leading-relaxed">
          Bu sunucuda “Herkes kitap ekleyebilir” ayarı kapalı. Yeni kitap eklemek için sunucu kurucusuyla iletişime geçin.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      {/* Main Add Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-5 space-y-4"
      >
        <h2 className="text-xl font-bold text-[#33281f]">Kitap Bilgileri</h2>

        {error && (
          <div className="flex items-start gap-2 text-xs text-[#a9503a] bg-[#f6e7e3] border border-[#e3c2ba] rounded-lg px-3 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-title">
              Kitap Adı *
            </label>
            <input
              id="bk-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn. Tutunamayanlar"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-author">
              Yazar *
            </label>
            <input
              id="bk-author"
              type="text"
              required
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Örn. Oğuz Atay"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-cat">
              Kategori
            </label>
            <input
              id="bk-cat"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Roman, Öykü, Tarih..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-pages">
                Sayfa
              </label>
              <input
                id="bk-pages"
                type="number"
                min={1}
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                placeholder="320"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-cond">
                Kondisyon
              </label>
              <select
                id="bk-cond"
                value={cond}
                onChange={(e) => setCond(e.target.value as BookCondition)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-cover">
            Kapak Fotoğrafı (URL veya fotoğraf yükle — büyük fotoğraflar otomatik küçültülür)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="bk-cover"
              type="text"
              value={cover.startsWith('data:') ? '' : cover}
              onChange={(e) => {
                setCover(e.target.value);
                setCoverNote('');
              }}
              placeholder={
                cover.startsWith('data:')
                  ? 'Fotoğraf eklendi (değiştirmek için URL yazın veya yeniden seçin)'
                  : 'https://...'
              }
              className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
            <label className="px-3.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#f7f3e8] hover:border-[#56745a] text-sm font-medium text-[#33281f] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Upload className="w-4 h-4 text-[#56745a]" />
              {compressing ? 'Optimize ediliyor...' : 'Fotoğraf Yükle'}
              <input
                type="file"
                accept="image/*"
                disabled={compressing}
                onChange={handleCoverUpload}
                className="hidden"
              />
            </label>
          </div>
          {coverNote && (
            <p className="mt-1.5 text-xs text-[#435c46] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{coverNote}</span>
            </p>
          )}
          {cover && isSafeCoverUrl(cover) && (
            <div className="mt-2.5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                title="Fotoğrafı büyüt"
                aria-label="Kapak önizlemesini büyüt"
                className="group relative w-12 h-16 rounded overflow-hidden border border-[#ddd3bf] cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[#56745a]"
              >
                <img
                  src={cover}
                  alt="Kapak önizlemesi"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
                <span className="absolute bottom-0.5 right-0.5 p-0.5 rounded bg-[#33281f]/65 text-[#fffdf7] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                  <ZoomIn className="w-3 h-3" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCover('');
                  setCoverNote('');
                }}
                className="text-xs text-[#a9503a] hover:underline"
              >
                Kapağı kaldır
              </button>
            </div>
          )}
          {previewOpen && cover && isSafeCoverUrl(cover) && (
            <ImageLightbox
              src={cover}
              alt="Kapak önizlemesi"
              title="Kapak Önizlemesi"
              onClose={() => setPreviewOpen(false)}
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5b4d3f] mb-1.5" htmlFor="bk-descr">
            Kısa Not / Açıklama
          </label>
          <textarea
            id="bk-descr"
            rows={3}
            value={descr}
            onChange={(e) => setDescr(e.target.value)}
            placeholder="Baskı yılı, okuma notunuz veya teslim tercihiniz..."
            className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="px-5 py-2.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium transition-colors disabled:opacity-60"
        >
          {busy ? 'Ekleniyor...' : 'Kitaplığa Ekle'}
        </button>
      </form>
    </div>
  );
}
