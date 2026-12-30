import { useMemo, useState } from 'react';
import { Search, Plus, BookOpen } from 'lucide-react';
import { normalizeTr } from '../lib/utils.ts';
import { BookCard } from './BookCard.tsx';
import type {
  Book,
  BookCondition,
  BookStatus,
  Loan,
  Profile,
  QueueEntry,
} from '../types.ts';

interface LibraryTabProps {
  books: Book[];
  loans: Loan[];
  queue: QueueEntry[];
  profiles: Profile[];
  serverMembers: Profile[];
  currentUser: Profile;
  canAddBook: boolean;
  onRefresh: () => void;
  onMessageOwner: (ownerId: string, draft: string) => void;
  onOpenAdd: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function LibraryTab({
  books,
  loans,
  queue,
  profiles,
  serverMembers,
  currentUser,
  canAddBook,
  onRefresh,
  onMessageOwner,
  onOpenAdd,
  onToast,
}: LibraryTabProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookStatus>('all');
  const [condFilter, setCondFilter] = useState<'all' | BookCondition>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'title' | 'author'>('newest');

  const filteredBooks = useMemo(() => {
    const q = normalizeTr(query);
    const list = books.filter((b) => {
      if (statusFilter === 'Müsait' && b.status !== 'Müsait') return false;
      if (statusFilter !== 'all' && statusFilter !== 'Müsait' && b.status === 'Müsait') return false;
      if (condFilter !== 'all' && b.cond !== condFilter) return false;
      if (!q) return true;
      return (
        normalizeTr(b.title).includes(q) ||
        normalizeTr(b.author).includes(q) ||
        normalizeTr(b.category).includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title, 'tr-TR');
      }
      if (sortBy === 'author') {
        return a.author.localeCompare(b.author, 'tr-TR');
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [books, query, statusFilter, condFilter, sortBy]);

  const availableCount = books.filter((b) => b.status === 'Müsait').length;
  const loanedCount = books.length - availableCount;

  return (
    <div className="space-y-5">
      {/* Search & Filters */}
      <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8a7c6b] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Başlık, yazar veya kategori ara..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#f7f3e8]/60 text-[#33281f] placeholder:text-[#8a7c6b] focus:bg-[#fffdf7] focus:border-[#56745a] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | BookStatus)}
              aria-label="Durum filtresi"
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
            >
              <option value="all">Tüm Durumlar</option>
              <option value="Müsait">Müsait</option>
              <option value="Ödünç Verildi">Ödünç Alındı</option>
            </select>

            <select
              value={condFilter}
              onChange={(e) => setCondFilter(e.target.value as 'all' | BookCondition)}
              aria-label="Kondisyon filtresi"
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
            >
              <option value="all">Tüm Kondisyonlar</option>
              <option value="Yeni">Yeni</option>
              <option value="Çok İyi">Çok İyi</option>
              <option value="Hafif Yıpranmış">Hafif Yıpranmış</option>
              <option value="Notlu">Notlu</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'title' | 'author')}
              aria-label="Sıralama"
              className="px-3 py-2 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
            >
              <option value="newest">En yeni</option>
              <option value="title">Ada göre</option>
              <option value="author">Yazara göre</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b5d4f] pt-1">
          <div className="flex items-center gap-2 tabular-nums">
            <span>{books.length} kitap</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#56745a] font-medium">{availableCount} müsait</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#a9503a] font-medium">{loanedCount} ödünçte</span>
          </div>
          {canAddBook && (
            <button
              type="button"
              onClick={onOpenAdd}
              className="text-[#56745a] font-medium hover:underline inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Yeni kitap ekle
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {filteredBooks.length === 0 ? (
        <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-10 text-center">
          <BookOpen className="w-8 h-8 text-[#b5a68e] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#33281f]">
            {books.length === 0 ? 'Raf henüz boş' : 'Aramanızla eşleşen kitap yok'}
          </h3>
          <p className="text-sm text-[#6b5d4f] mt-1">
            {books.length === 0
              ? 'İlk kitabı ekleyerek komşularınızla paylaşmaya başlayın.'
              : 'Filtreleri temizleyip tekrar deneyebilirsiniz.'}
          </p>
          {books.length === 0 && canAddBook && (
            <button
              type="button"
              onClick={onOpenAdd}
              className="mt-4 px-4 py-2 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium"
            >
              + Kitap Ekle
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredBooks.map((book) => {
            const activeLoan = loans.find((l) => l.book_id === book.id && !l.returned_at);
            const bookQueue = queue
              .filter((q) => q.book_id === book.id)
              .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

            return (
              <BookCard
                key={book.id}
                book={book}
                currentUser={currentUser}
                profiles={profiles}
                members={serverMembers}
                activeLoan={activeLoan}
                queue={bookQueue}
                onRefresh={onRefresh}
                onMessageOwner={onMessageOwner}
                onToast={onToast}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
