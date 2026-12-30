import { Bell, CheckCheck, Clock, RefreshCw } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import { formatRelativeTimeTr } from '../lib/utils.ts';
import type { NotificationItem, Profile } from '../types.ts';

interface NotificationsTabProps {
  serverId: string;
  currentUser: Profile;
  notifications: NotificationItem[];
  onRefresh: () => void;
  onToast: (msg: string) => void;
}

const KIND_LABELS: Record<NotificationItem['kind'], string> = {
  loan: 'Ödünç',
  return: 'İade',
  queue: 'Sıra',
  reminder: 'Hatırlatma',
  message: 'Mesaj',
  member: 'Üye',
};

export function NotificationsTab({
  serverId,
  currentUser,
  notifications,
  onRefresh,
  onToast,
}: NotificationsTabProps) {
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  async function handleMarkRead(id: string) {
    await rafBackend.markNotificationRead(currentUser.id, id);
    onRefresh();
  }

  async function handleMarkAllRead() {
    await rafBackend.markAllNotificationsRead(currentUser.id);
    onRefresh();
  }

  async function handleCheckReminders() {
    const count = await rafBackend.runReminders(serverId);
    onRefresh();
    onToast(
      count > 0
        ? `${count} yeni hatırlatma bildirimi oluşturuldu.`
        : 'Yeni hatırlatma gerektiren gecikmiş veya yaklaşan ödünç yok.'
    );
  }

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#33281f]">Bildirimler</h2>
          <p className="text-xs text-[#6b5d4f] mt-0.5 tabular-nums">
            {unreadCount > 0 ? `${unreadCount} okunmamış bildirim` : 'Tüm bildirimler okundu'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCheckReminders}
            className="px-3 py-1.5 rounded-lg border border-[#ddd3bf] bg-[#fffdf7] hover:border-[#56745a] text-xs font-medium text-[#33281f] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#56745a]" />
            Hatırlatmaları Kontrol Et
          </button>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-3 py-1.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Tümünü Okundu İşaretle
            </button>
          )}
        </div>
      </div>

      {notifications.length === 0 ? (
        <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-10 text-center">
          <Bell className="w-8 h-8 text-[#b5a68e] mx-auto mb-3" />
          <h3 className="text-lg font-bold text-[#33281f]">Henüz bildirim yok</h3>
          <p className="text-sm text-[#6b5d4f] mt-1">
            Ödünç, iade, sıra ve teslim tarihi hatırlatmaları burada görünür.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((item) => {
            const isReminder = item.kind === 'reminder';
            const unread = !item.read_at;
            return (
              <div
                key={item.id}
                onClick={() => {
                  if (unread) handleMarkRead(item.id);
                }}
                className={`bg-[#fffdf7] border rounded-xl p-4 flex items-start justify-between gap-3 transition-colors ${
                  unread
                    ? isReminder
                      ? 'border-[#e0b8ae] border-l-[6px] border-l-[#a9503a] cursor-pointer'
                      : 'border-[#c6d6c9] border-l-[6px] border-l-[#56745a] cursor-pointer'
                    : 'border-[#ddd3bf] opacity-80'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        isReminder ? 'text-[#a9503a]' : 'text-[#56745a]'
                      }`}
                    >
                      {KIND_LABELS[item.kind]}
                    </span>
                    <span aria-hidden="true" className="text-[#b5a68e]">
                      ·
                    </span>
                    <span className="font-bold text-[#33281f] text-sm">{item.title}</span>
                    <span aria-hidden="true" className="text-[#b5a68e]">
                      ·
                    </span>
                    <span className="text-[#8a7c6b] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatRelativeTimeTr(item.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-[#5b4d3f] leading-relaxed">{item.body}</p>
                </div>

                {unread && (
                  <span className="text-[11px] font-medium text-[#56745a] shrink-0 whitespace-nowrap">
                    Yeni
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
