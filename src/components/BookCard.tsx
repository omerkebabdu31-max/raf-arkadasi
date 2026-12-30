import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BookOpen,
  MessageSquare,
  Pencil,
  Trash2,
  Check,
  Clock,
  Users,
  AlertCircle,
  Upload,
  ZoomIn,
  CalendarPlus,
} from 'lucide-react';
import { ImageLightbox } from './ImageLightbox.tsx';
import { LoanExtensionBanner, LoanExtensionPanel } from './LoanExtensionPanel.tsx';
import { rafBackend } from '../lib/rafBackend.ts';
import {
  addDaysIso,
  compressCoverImage,
  formatDateTr,
  formatDueLabel,
  formatFileSizeTr,
  isSafeCoverUrl,
  todayIso,
} from '../lib/utils.ts';
import type {
  Book,
  BookCondition,
  Loan,
  Profile,
  QueueEntry,
} from '../types.ts';

const CONDITIONS: BookCondition[] = ['Yeni', 'Çok İyi', 'Hafif Yıpranmış', 'Notlu'];

interface BookCardProps {
  book: Book;
  currentUser: Profile;
  profiles: Profile[];
  members: Profile[];
  activeLoan?: Loan;
  queue: QueueEntry[];
  onRefresh: () => void;
  onMessageOwner: (ownerId: string, draft: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function BookCard({
  book,
  currentUser,
  profiles,
  members,
  activeLoan,
  queue,
  onRefresh,
  onMessageOwner,
  onToast,
}: BookCardProps) {
  const isOwner = book.owner === currentUser.id;
  const isAvailable = book.status === 'Müsait';
  const ownerProf = profiles.find((p) => p.id === book.owner);
  const borrowerProf = activeLoan
    ? profiles.find((p) => p.id === activeLoan.borrower_id)
    : undefined;
  const inQueue = queue.some((q) => q.user_id === currentUser.id);
  const isCurrentBorrower = activeLoan?.borrower_id === currentUser.id;

  const [showLend, setShowLend] = useState(false);
  const [lendTo, setLendTo] = useState(
    members.find((m) => m.id !== currentUser.id)?.id || ''
  );
  const [dueDate, setDueDate] = useState(addDaysIso(14));

  const [showEdit, setShowEdit] = useState(false);
  const [editTitle, setEditTitle] = useState(book.title);
  const [editAuthor, setEditAuthor] = useState(book.author);
  const [editCategory, setEditCategory] = useState(book.category);
  const [editPages, setEditPages] = useState(book.pages ? String(book.pages) : '');
  const [editCond, setEditCond] = useState<BookCondition>(book.cond);
  const [editDescr, setEditDescr] = useState(book.descr);
  const [editCover, setEditCover] = useState(book.cover);
  const [editCoverNote, setEditCoverNote] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [busy, setBusy] = useState(false);
  const [panelError, setPanelError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showExtend, setShowExtend] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [book.cover]);

  const otherMembers = members.filter((m) => m.id !== currentUser.id);
  const dueInfo = activeLoan ? formatDueLabel(activeLoan.due) : null;

  async function handleLend(e: FormEvent) {
    e.preventDefault();
    setPanelError('');
    setBusy(true);
    try {
      const res = await rafBackend.lendBook(
        currentUser.id,
        book.id,
        lendTo,
        dueDate,
        book.server_id,
        book.title
      );
      if (res.error) {
        setPanelError(res.error);
      } else {
        setShowLend(false);
        onToast(`"${book.title}" ödünç verildi.`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReturn() {
    setBusy(true);
    try {
      const res = await rafBackend.giveBackBook(
        currentUser.id,
        book.id,
        book.server_id,
        book.title
      );
      if (res.error) {
        onToast(res.error, 'err');
      } else {
        const extra = res.notifiedName ? ` ${res.notifiedName} bilgilendirildi.` : '';
        onToast(`"${book.title}" iade alındı.${extra}`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleQueue() {
    setBusy(true);
    try {
      const res = await rafBackend.toggleQueue(book.server_id, book.id, currentUser.id);
      if (res.error) {
        onToast(res.error, 'err');
      } else {
        onToast(res.joined ? 'Sıraya eklendiniz.' : 'Sıradan çıkıldı.');
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEditCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    setPanelError('');
    setEditCoverNote('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const res = await compressCoverImage(file);
      if (res.error || !res.dataUrl) {
        setPanelError(res.error || 'Fotoğraf işlenemedi.');
      } else {
        setEditCover(res.dataUrl);
        if (res.originalBytes && res.finalBytes) {
          setEditCoverNote(
            res.originalBytes > res.finalBytes + 1024
              ? `Optimize edildi: ${formatFileSizeTr(res.originalBytes)} → ${formatFileSizeTr(res.finalBytes)}`
              : `Hazır (${formatFileSizeTr(res.finalBytes)}).`
          );
        }
      }
    } finally {
      setCompressing(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    setPanelError('');
    setBusy(true);
    try {
      const pagesNum = editPages.trim() ? Number(editPages) : null;
      const res = await rafBackend.updateBook(currentUser.id, book.id, {
        server_id: book.server_id,
        title: editTitle.trim(),
        author: editAuthor.trim(),
        category: editCategory.trim() || 'Genel',
        pages: pagesNum && pagesNum > 0 ? pagesNum : null,
        cond: editCond,
        descr: editDescr.trim(),
        cover: editCover.trim(),
      });
      if (res.error) {
        setPanelError(res.error);
      } else {
        setShowEdit(false);
        setEditCoverNote('');
        onToast('Kitap bilgileri güncellendi.');
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      const res = await rafBackend.deleteBook(currentUser.id, book.id, book.server_id);
      if (res.error) {
        onToast(res.error, 'err');
      } else {
        onToast(`"${book.title}" silindi.`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const orderedQueueText = queue
    .map((q, idx) => {
      const p = profiles.find((u) => u.id === q.user_id);
      return `${idx + 1}. ${p?.name || 'Üye'}`;
    })
    .join(', ');

  return (
    <article
      className={`bg-[#fffdf7] border border-[#ddd3bf] border-l-[8px] rounded-xl overflow-hidden shadow-[0_1px_4px_rgba(51,40,31,0.04)] transition-colors ${
        isAvailable ? 'border-l-[#56745a]' : 'border-l-[#a9503a]'
      }`}
    >
      <div className="p-4 sm:p-5 flex gap-4">
        {/* Book Cover */}
        <div className="relative w-[74px] sm:w-[86px] h-[108px] sm:h-[124px] shrink-0 rounded-md overflow-hidden border border-[#ddd3bf] bg-[#efe8d8] flex items-center justify-center">
          {!imgFailed && isSafeCoverUrl(book.cover) ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              title="Fotoğrafı büyüt"
              aria-label={`${book.title} kapağını büyüt`}
              className="group relative w-full h-full block cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[#56745a]"
            >
              <img
                src={book.cover}
                alt={`${book.title} kapağı`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 ${
                  !isAvailable ? 'opacity-65' : ''
                }`}
              />
              {isAvailable && (
                <span className="absolute bottom-1 right-1 p-1 rounded bg-[#33281f]/65 text-[#fffdf7] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                  <ZoomIn className="w-3 h-3" />
                </span>
              )}
              {!isAvailable && (
                <div className="absolute inset-0 bg-[#33281f]/35 group-hover:bg-[#33281f]/45 transition-colors flex items-center justify-center p-1">
                  <span className="bg-[#a9503a] text-[#fffdf7] text-[10px] font-bold uppercase tracking-wide leading-tight text-center px-1.5 py-1 rounded shadow-sm border border-[#fffdf7]/30">
                    Ödünç Alındı
                  </span>
                </div>
              )}
            </button>
          ) : (
            <>
              <div className={`p-2 text-center text-[#6b5d4f] ${!isAvailable ? 'opacity-55' : ''}`}>
                <BookOpen className="w-5 h-5 mx-auto mb-1 opacity-70" />
                <span className="text-[10px] leading-tight line-clamp-2 font-serif">
                  {book.title}
                </span>
              </div>
              {!isAvailable && (
                <div className="absolute inset-0 bg-[#33281f]/35 flex items-center justify-center p-1">
                  <span className="bg-[#a9503a] text-[#fffdf7] text-[10px] font-bold uppercase tracking-wide leading-tight text-center px-1.5 py-1 rounded shadow-sm border border-[#fffdf7]/30">
                    Ödünç Alındı
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Book Meta */}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-[#33281f] leading-snug">
                {book.title}
              </h3>
              <p className="text-sm text-[#5b4d3f] mt-0.5">{book.author}</p>
            </div>
            <span
              className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                isAvailable ? 'text-[#56745a]' : 'text-[#a9503a]'
              }`}
            >
              {isAvailable ? 'Müsait' : 'Ödünç Alındı'}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6b5d4f]">
            <span>{book.category}</span>
            <span aria-hidden="true">·</span>
            <span>{book.cond}</span>
            {book.pages ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{book.pages} s.</span>
              </>
            ) : null}
          </div>

          {book.descr && (
            <p className="mt-2 text-xs text-[#6b5d4f] leading-relaxed line-clamp-2">
              {book.descr}
            </p>
          )}

          <div className="mt-2.5 text-xs text-[#6b5d4f] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Sahibi:{' '}
              <strong className="font-medium text-[#33281f]">
                {ownerProf ? `${ownerProf.avatar} ${ownerProf.name}` : 'Üye'}
              </strong>
            </span>
            {activeLoan && borrowerProf && dueInfo && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#a9503a]" />
                  <strong className="font-medium text-[#33281f]">{borrowerProf.name}</strong>
                  <span>(Teslim: {formatDateTr(activeLoan.due)}, </span>
                  <span className={dueInfo.isLate ? 'text-[#a9503a] font-semibold' : ''}>
                    {dueInfo.text}
                  </span>
                  <span>)</span>
                </span>
              </>
            )}
          </div>

          {queue.length > 0 && (
            <div className="mt-2 text-xs text-[#5b4d3f] flex items-start gap-1.5 bg-[#f7f3e8] border border-[#e5dcc9] rounded-md px-2.5 py-1.5">
              <Users className="w-3.5 h-3.5 text-[#a9503a] shrink-0 mt-0.5" />
              <span>
                <strong className="font-medium">Sıra:</strong> {orderedQueueText}
              </span>
            </div>
          )}

          {activeLoan && (
            <LoanExtensionBanner
              loan={activeLoan}
              bookTitle={book.title}
              isOwner={isOwner}
              isBorrower={isCurrentBorrower}
              onRefresh={onRefresh}
              onToast={onToast}
            />
          )}
        </div>
      </div>

      {/* Actions Bar */}
      <div className="px-4 sm:px-5 py-3 border-t border-[#ece3d2] bg-[#f7f3e8]/55 flex flex-wrap items-center gap-2">
        {isOwner && isAvailable && (
          <button
            type="button"
            onClick={() => {
              setShowLend((v) => !v);
              setShowEdit(false);
              setPanelError('');
            }}
            className="px-3 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium transition-colors whitespace-nowrap"
          >
            Ödünç Ver
          </button>
        )}

        {isOwner && !isAvailable && (
          <button
            type="button"
            disabled={busy}
            onClick={handleReturn}
            className="px-3 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Check className="w-3.5 h-3.5" />
            İade Edildi
          </button>
        )}

        {activeLoan && (isOwner || isCurrentBorrower) && (
          <button
            type="button"
            onClick={() => {
              setShowExtend((v) => !v);
              setShowEdit(false);
              setShowLend(false);
            }}
            className="px-3 py-1.5 rounded-lg border border-[#56745a] bg-[#fffdf7] hover:bg-[#e9efe9] text-[#56745a] text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            {isOwner ? 'Süre Uzat' : activeLoan.requested_due ? 'İsteği Güncelle' : 'Süre Uzat'}
          </button>
        )}

        {!isOwner && !isAvailable && !isCurrentBorrower && (
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleQueue}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              inQueue
                ? 'border-[#a9503a] bg-[#f6e7e3] text-[#a9503a] hover:bg-[#edd7d1]'
                : 'border-[#56745a] bg-[#fffdf7] text-[#56745a] hover:bg-[#e9efe9]'
            }`}
          >
            {inQueue ? 'Sıradan çık' : 'Sıraya gir'}
          </button>
        )}

        {!isOwner && (
          <button
            type="button"
            onClick={() =>
              onMessageOwner(
                book.owner,
                `Merhaba ${ownerProf?.name?.split(' ')[0] || ''}, "${book.title}" kitabını ödünç alabilir miyim?`
              )
            }
            className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#56745a]" />
            Mesaj at / Ödünç iste
          </button>
        )}

        {isOwner && (
          <button
            type="button"
            onClick={() => {
              setShowEdit((v) => !v);
              setShowLend(false);
              setPanelError('');
            }}
            className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Pencil className="w-3.5 h-3.5" />
            Düzenle
          </button>
        )}
      </div>

      {/* Extend Loan Panel */}
      {activeLoan && (isOwner || isCurrentBorrower) && (
        <LoanExtensionPanel
          key={`${activeLoan.id}-${activeLoan.due}-${activeLoan.requested_due || ''}`}
          loan={activeLoan}
          bookTitle={book.title}
          isOwner={isOwner}
          isBorrower={isCurrentBorrower}
          open={showExtend}
          onClose={() => setShowExtend(false)}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}

      {/* Lend Panel */}
      {showLend && isOwner && isAvailable && (
        <form
          onSubmit={handleLend}
          className="p-4 border-t border-[#e5dcc9] bg-[#f7f3e8] space-y-3"
        >
          <h4 className="text-sm font-bold text-[#33281f]">Ödünç Verme Bilgileri</h4>
          {panelError && (
            <div className="text-xs text-[#a9503a] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{panelError}</span>
            </div>
          )}
          {otherMembers.length === 0 ? (
            <p className="text-xs text-[#6b5d4f]">
              Ödünç verebilmek için sunucuya en az bir başka üye katılmalı. Davet kodunu paylaşabilirsiniz.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5b4d3f] mb-1">
                  Üye Seçin
                </label>
                <select
                  value={lendTo}
                  onChange={(e) => setLendTo(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
                >
                  {otherMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.avatar} {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5b4d3f] mb-1">
                  Teslim Tarihi
                </label>
                <input
                  type="date"
                  min={todayIso()}
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
                />
              </div>
            </div>
          )}
          <div className="flex items-center gap-2">
            {otherMembers.length > 0 && (
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium"
              >
                Onayla ve Bildir
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLend(false)}
              className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-xs text-[#5b4d3f]"
            >
              İptal
            </button>
          </div>
        </form>
      )}

      {/* Edit Collapsible Panel */}
      {showEdit && isOwner && (
        <form
          onSubmit={handleSaveEdit}
          className="p-4 border-t border-[#e5dcc9] bg-[#f7f3e8] space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#33281f]">Kitabı Düzenle</h4>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="text-xs text-[#a9503a] hover:underline inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Sil
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#a9503a]">Emin misiniz?</span>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="px-2 py-0.5 rounded bg-[#a9503a] text-[#fffdf7] font-medium"
                >
                  Evet, sil
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-[#6b5d4f]"
                >
                  Vazgeç
                </button>
              </div>
            )}
          </div>

          {panelError && (
            <div className="text-xs text-[#a9503a] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{panelError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Kitap adı"
              required
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
            <input
              type="text"
              value={editAuthor}
              onChange={(e) => setEditAuthor(e.target.value)}
              placeholder="Yazar"
              required
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
            <input
              type="text"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              placeholder="Kategori"
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                value={editPages}
                onChange={(e) => setEditPages(e.target.value)}
                placeholder="Sayfa"
                className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
              />
              <select
                value={editCond}
                onChange={(e) => setEditCond(e.target.value as BookCondition)}
                className="px-2 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            rows={2}
            value={editDescr}
            onChange={(e) => setEditDescr(e.target.value)}
            placeholder="Kısa açıklama"
            className="w-full px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7]"
          />

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#56745a]" />
                {compressing ? 'Optimize ediliyor...' : 'Kapak Fotoğrafı Değiştir'}
                <input
                  type="file"
                  accept="image/*"
                  disabled={compressing}
                  onChange={handleEditCoverUpload}
                  className="hidden"
                />
              </label>
              {editCover && (
                <button
                  type="button"
                  onClick={() => {
                    setEditCover('');
                    setEditCoverNote('');
                  }}
                  className="text-xs text-[#a9503a] hover:underline"
                >
                  Kapağı kaldır
                </button>
              )}
              {editCoverNote && (
                <span className="text-xs text-[#435c46]">{editCoverNote}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={busy}
              className="px-3.5 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium"
            >
              Kaydet
            </button>
            <button
              type="button"
              onClick={() => {
                setShowEdit(false);
                setConfirmDelete(false);
              }}
              className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-xs text-[#5b4d3f]"
            >
              İptal
            </button>
          </div>
        </form>
      )}

      {lightboxOpen && !imgFailed && isSafeCoverUrl(book.cover) && (
        <ImageLightbox
          src={book.cover}
          alt={`${book.title} kapağı`}
          title={book.title}
          badge={!isAvailable ? 'Ödünç Alındı' : undefined}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </article>
  );
}
