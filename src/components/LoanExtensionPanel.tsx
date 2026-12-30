import { useState, type FormEvent } from 'react';
import { CalendarPlus, Check, X, AlertCircle, Clock } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import { addDaysToDateIso, formatDateTr, todayIso } from '../lib/utils.ts';
import type { Loan } from '../types.ts';

interface LoanExtensionPanelProps {
  loan: Loan;
  bookTitle: string;
  isOwner: boolean;
  isBorrower: boolean;
  open: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export function LoanExtensionBanner({
  loan,
  bookTitle,
  isOwner,
  isBorrower,
  onRefresh,
  onToast,
}: {
  loan: Loan;
  bookTitle: string;
  isOwner: boolean;
  isBorrower: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [busy, setBusy] = useState(false);

  if (!loan.requested_due || (!isOwner && !isBorrower)) return null;

  async function handleRespond(action: 'approve' | 'reject') {
    setBusy(true);
    try {
      const res = await rafBackend.respondLoanExtension(loan.id, action);
      if (res.error) {
        onToast(res.error, 'err');
      } else if (action === 'approve') {
        onToast(`"${bookTitle}" için yeni teslim tarihi ${formatDateTr(loan.requested_due!)} olarak onaylandı.`);
        onRefresh();
      } else {
        onToast(`"${bookTitle}" ek süre isteği reddedildi.`);
        onRefresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2.5 rounded-lg border border-[#dec79c] bg-[#fbf4e4] px-3 py-2 text-xs text-[#694916] flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-start gap-1.5 min-w-0">
        <Clock className="w-3.5 h-3.5 text-[#9c621c] shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="font-medium">
            {isOwner
              ? `Ek süre istendi: ${formatDateTr(loan.requested_due)}`
              : `Ek süre isteğin onay bekliyor: ${formatDateTr(loan.requested_due)}`}
          </p>
          {loan.extension_note && (
            <p className="text-[#7e6232] mt-0.5 break-words">“{loan.extension_note}”</p>
          )}
        </div>
      </div>

      {isOwner && (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleRespond('approve')}
            className="px-2.5 py-1 rounded-md bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] font-medium inline-flex items-center gap-1 disabled:opacity-60"
          >
            <Check className="w-3 h-3" />
            Onayla
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleRespond('reject')}
            className="px-2.5 py-1 rounded-md border border-[#d6b3aa] bg-[#fffdf7] hover:bg-[#f6e7e3] text-[#a9503a] font-medium inline-flex items-center gap-1 disabled:opacity-60"
          >
            <X className="w-3 h-3" />
            Reddet
          </button>
        </div>
      )}
    </div>
  );
}

export function LoanExtensionPanel({
  loan,
  bookTitle,
  isOwner,
  isBorrower,
  open,
  onClose,
  onRefresh,
  onToast,
}: LoanExtensionPanelProps) {
  const [newDue, setNewDue] = useState(() => addDaysToDateIso(loan.due, 7));
  const [note, setNote] = useState(loan.extension_note || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  if (!open || (!isOwner && !isBorrower)) return null;

  const minDate = isBorrower
    ? addDaysToDateIso(loan.due, 1)
    : todayIso();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErr('');
    if (!newDue) {
      setErr('Lütfen bir tarih seçin.');
      return;
    }
    setBusy(true);
    try {
      if (isOwner) {
        const res = await rafBackend.extendLoanDue(loan.id, newDue);
        if (res.error) {
          setErr(res.error);
        } else {
          onToast(`"${bookTitle}" teslim tarihi ${formatDateTr(newDue)} olarak güncellendi.`);
          onClose();
          onRefresh();
        }
      } else {
        const res = await rafBackend.requestLoanExtension(loan.id, newDue, note.trim());
        if (res.error) {
          setErr(res.error);
        } else {
          onToast(`"${bookTitle}" için ${formatDateTr(newDue)} tarihine kadar ek süre istendi.`);
          onClose();
          onRefresh();
        }
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="p-3.5 sm:p-4 border-t border-[#e5dcc9] bg-[#f7f3e8] space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-[#33281f] inline-flex items-center gap-1.5">
          <CalendarPlus className="w-4 h-4 text-[#56745a]" />
          {isOwner ? 'Teslim Tarihini Uzat' : 'Ek Süre İste'}
        </h4>
        <span className="text-xs text-[#6b5d4f] tabular-nums">
          Mevcut: {formatDateTr(loan.due)}
        </span>
      </div>

      {err && (
        <div className="text-xs text-[#a9503a] flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setNewDue(addDaysToDateIso(loan.due, 7))}
            className="px-2.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f]"
          >
            +7 gün
          </button>
          <button
            type="button"
            onClick={() => setNewDue(addDaysToDateIso(loan.due, 14))}
            className="px-2.5 py-2 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f]"
          >
            +14 gün
          </button>
        </div>

        <div className="flex-1 min-w-[160px]">
          <label className="block text-[11px] font-medium text-[#5b4d3f] mb-1">
            Yeni Teslim Tarihi
          </label>
          <input
            type="date"
            min={minDate}
            value={newDue}
            onChange={(e) => setNewDue(e.target.value)}
            required
            className="w-full px-3 py-1.5 text-sm rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
          />
        </div>
      </div>

      {isBorrower && (
        <input
          type="text"
          maxLength={240}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Kısa not (isteğe bağlı, örn: Bir hafta daha okuyabilir miyim?)"
          className="w-full px-3 py-2 text-xs rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-[#33281f]"
        />
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className="px-3.5 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium disabled:opacity-60"
        >
          {busy
            ? 'Kaydediliyor...'
            : isOwner
              ? 'Tarihi Güncelle'
              : 'İstek Gönder'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] text-xs text-[#5b4d3f]"
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}
