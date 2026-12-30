import { useState } from 'react';
import { CalendarPlus, Check, Clock, MessageSquare, Users } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import { formatDateTr, formatDueLabel } from '../lib/utils.ts';
import { LoanExtensionBanner, LoanExtensionPanel } from './LoanExtensionPanel.tsx';
import type { Book, Loan, Profile, QueueEntry } from '../types.ts';

interface LoansTabProps {
  loans: Loan[];
  books: Book[];
  queue: QueueEntry[];
  profiles: Profile[];
  currentUser: Profile;
  onRefresh: () => void;
  onMessageUser: (userId: string, draft: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function LoansTab({
  loans,
  books,
  queue,
  profiles,
  currentUser,
  onRefresh,
  onMessageUser,
  onToast,
}: LoansTabProps) {
  const [extendingLoanId, setExtendingLoanId] = useState<string | null>(null);

  const activeLoans = loans
    .filter((l) => !l.returned_at)
    .sort((a, b) => a.due.localeCompare(b.due));

  async function handleReturn(bookId: string, serverId: string, title: string) {
    const res = await rafBackend.giveBackBook(currentUser.id, bookId, serverId, title);
    if (res.error) {
      onToast(res.error, 'err');
    } else {
      const extra = res.notifiedName ? ` ${res.notifiedName} bilgilendirildi.` : '';
      onToast(`"${title}" iade alındı.${extra}`);
      onRefresh();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#33281f]">Ödünçteki Kitaplar</h2>
          <p className="text-xs text-[#6b5d4f] mt-0.5">
            Teslim tarihine göre sıralanmış aktif ödünçler.
          </p>
        </div>
        <span className="text-xs font-medium text-[#6b5d4f] tabular-nums">
          {activeLoans.length} aktif ödünç
        </span>
      </div>

      {activeLoans.length === 0 ? (
        <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-10 text-center">
          <Clock className="w-8 h-8 text-[#b5a68e] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#33281f]">Şu an ödünçte kitap yok</h3>
          <p className="text-sm text-[#6b5d4f] mt-1">
            Kitaplık sekmesindeki müsait kitaplardan birini ödünç verebilirsiniz.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeLoans.map((loan) => {
            const book = books.find((b) => b.id === loan.book_id);
            const bookTitle = book?.title || 'Kitap';
            const owner = profiles.find((p) => p.id === loan.owner_id);
            const borrower = profiles.find((p) => p.id === loan.borrower_id);
            const bookQueue = queue
              .filter((q) => q.book_id === loan.book_id)
              .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            const dueInfo = formatDueLabel(loan.due);
            const isOwner = loan.owner_id === currentUser.id;
            const isBorrower = loan.borrower_id === currentUser.id;
            const counterpartId = isOwner ? loan.borrower_id : loan.owner_id;
            const isExtending = extendingLoanId === loan.id;

            return (
              <div
                key={loan.id}
                className="bg-[#fffdf7] border border-[#ddd3bf] border-l-[8px] border-l-[#a9503a] rounded-xl overflow-hidden"
              >
                <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-bold text-[#33281f]">
                        {bookTitle}
                      </h3>
                      <span
                        className={`text-xs font-semibold tabular-nums ${
                          dueInfo.isLate
                            ? 'text-[#a9503a]'
                            : dueInfo.isSoon
                              ? 'text-[#9c621c]'
                              : 'text-[#56745a]'
                        }`}
                      >
                        {dueInfo.text}
                      </span>
                    </div>

                    <p className="text-xs text-[#6b5d4f] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span>{book?.author}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <strong className="text-[#33281f]">
                          {owner ? `${owner.avatar} ${owner.name}` : 'Sahip'}
                        </strong>{' '}
                        →{' '}
                        <strong className="text-[#33281f]">
                          {borrower ? `${borrower.avatar} ${borrower.name}` : 'Üye'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Teslim: {formatDateTr(loan.due)}</span>
                    </p>

                    {bookQueue.length > 0 && (
                      <p className="text-xs text-[#5b4d3f] inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#a9503a]" />
                        <span>
                          Sıra:{' '}
                          {bookQueue
                            .map((q, idx) => {
                              const p = profiles.find((u) => u.id === q.user_id);
                              return `${idx + 1}. ${p?.name || 'Üye'}`;
                            })
                            .join(', ')}
                        </span>
                      </p>
                    )}

                    <LoanExtensionBanner
                      loan={loan}
                      bookTitle={bookTitle}
                      isOwner={isOwner}
                      isBorrower={isBorrower}
                      onRefresh={onRefresh}
                      onToast={onToast}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isOwner && book && (
                      <button
                        type="button"
                        onClick={() => handleReturn(book.id, book.server_id, book.title)}
                        className="px-3.5 py-2 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        İade Edildi
                      </button>
                    )}
                    {(isOwner || isBorrower) && (
                      <button
                        type="button"
                        onClick={() => setExtendingLoanId(isExtending ? null : loan.id)}
                        className="px-3.5 py-2 rounded-lg border border-[#56745a] bg-[#fffdf7] hover:bg-[#e9efe9] text-xs font-medium text-[#56745a] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        {isOwner ? 'Süre Uzat' : loan.requested_due ? 'İsteği Güncelle' : 'Süre Uzat'}
                      </button>
                    )}
                    {counterpartId !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() =>
                          onMessageUser(
                            counterpartId,
                            `Merhaba, "${bookTitle}" teslimi (${formatDateTr(loan.due)}) hakkında yazıyorum.`
                          )
                        }
                        className="px-3.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#56745a]" />
                        Mesaj at
                      </button>
                    )}
                  </div>
                </div>

                <LoanExtensionPanel
                  key={`${loan.id}-${loan.due}-${loan.requested_due || ''}`}
                  loan={loan}
                  bookTitle={bookTitle}
                  isOwner={isOwner}
                  isBorrower={isBorrower}
                  open={isExtending}
                  onClose={() => setExtendingLoanId(null)}
                  onRefresh={onRefresh}
                  onToast={onToast}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
