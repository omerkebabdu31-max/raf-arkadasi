import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { rafBackend } from '../lib/rafBackend.ts';
import { formatRelativeTimeTr } from '../lib/utils.ts';
import type { DirectMessage, MessageDraft, Profile } from '../types.ts';

interface MessagesTabProps {
  serverId: string;
  currentUser: Profile;
  serverMembers: Profile[];
  messages: DirectMessage[];
  draft?: MessageDraft | null;
  onClearDraft: () => void;
  onRefresh: () => void;
}

export function MessagesTab({
  serverId,
  currentUser,
  serverMembers,
  messages,
  draft,
  onClearDraft,
  onRefresh,
}: MessagesTabProps) {
  const others = useMemo(
    () => serverMembers.filter((m) => m.id !== currentUser.id),
    [serverMembers, currentUser.id]
  );

  const [selectedId, setSelectedId] = useState<string>(draft?.recipientId || others[0]?.id || '');
  const [text, setText] = useState(draft?.text || '');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (draft) {
      setSelectedId(draft.recipientId);
      setText(draft.text);
      onClearDraft();
    }
  }, [draft, onClearDraft]);

  useEffect(() => {
    if (!selectedId && others.length > 0) {
      setSelectedId(others[0].id);
    }
  }, [others, selectedId]);

  const activeThread = useMemo(() => {
    if (!selectedId) return [];
    return messages
      .filter(
        (m) =>
          (m.sender_id === currentUser.id && m.receiver_id === selectedId) ||
          (m.sender_id === selectedId && m.receiver_id === currentUser.id)
      )
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  }, [messages, currentUser.id, selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    const hasUnread = messages.some(
      (m) => m.sender_id === selectedId && m.receiver_id === currentUser.id && !m.read_at
    );
    if (hasUnread) {
      rafBackend.markConversationRead(serverId, currentUser.id, selectedId).then(() => {
        onRefresh();
      });
    }
  }, [selectedId, messages, serverId, currentUser.id, onRefresh]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread.length, selectedId]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!selectedId || !text.trim()) return;
    setSending(true);
    try {
      const res = await rafBackend.sendMessage(serverId, currentUser.id, selectedId, text);
      if (!res.error) {
        setText('');
        onRefresh();
      }
    } finally {
      setSending(false);
    }
  }

  const selectedMember = others.find((m) => m.id === selectedId);

  if (others.length === 0) {
    return (
      <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl p-10 text-center max-w-xl">
        <MessageSquare className="w-8 h-8 text-[#b5a68e] mx-auto mb-3" />
        <h3 className="text-lg font-bold text-[#33281f]">Henüz başka üye yok</h3>
        <p className="text-sm text-[#6b5d4f] mt-1">
          Davet kodunu paylaşarak arkadaşlarınızı sunucuya eklediğinizde burada mesajlaşabilirsiniz.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[#fffdf7] border border-[#ddd3bf] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-[260px_1fr] min-h-[500px]">
      {/* Member List */}
      <aside className="border-b md:border-b-0 md:border-r border-[#e5dcc9] bg-[#f7f3e8]/60 p-2 space-y-1">
        <div className="px-2.5 py-2 text-xs font-semibold text-[#6b5d4f]">
          Sunucu Üyeleri
        </div>
        {others.map((member) => {
          const unread = messages.filter(
            (m) => m.sender_id === member.id && m.receiver_id === currentUser.id && !m.read_at
          ).length;
          const last = messages
            .filter(
              (m) =>
                (m.sender_id === member.id && m.receiver_id === currentUser.id) ||
                (m.sender_id === currentUser.id && m.receiver_id === member.id)
            )
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];

          return (
            <button
              key={member.id}
              type="button"
              onClick={() => setSelectedId(member.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center gap-2.5 transition-colors ${
                selectedId === member.id
                  ? 'bg-[#fffdf7] border border-[#ddd3bf] shadow-xs'
                  : 'border border-transparent hover:bg-[#efe8d8]'
              }`}
            >
              <span className="text-xl shrink-0">{member.avatar}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#33281f] truncate">
                    {member.name}
                  </span>
                  {unread > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#a9503a] text-[#fffdf7] text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {unread}
                    </span>
                  )}
                </div>
                {last && (
                  <p className="text-xs text-[#6b5d4f] truncate mt-0.5">{last.body}</p>
                )}
              </div>
            </button>
          );
        })}
      </aside>

      {/* Active Chat */}
      <section className="flex flex-col h-[500px] md:h-[560px]">
        <div className="px-4 py-3 border-b border-[#e5dcc9] bg-[#fffdf7] flex items-center gap-2.5">
          <span className="text-xl">{selectedMember?.avatar}</span>
          <div>
            <h3 className="text-base font-bold text-[#33281f] leading-tight">
              {selectedMember?.name}
            </h3>
            {selectedMember?.bio && (
              <p className="text-xs text-[#6b5d4f] line-clamp-1">{selectedMember.bio}</p>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto warm-scroll p-4 space-y-3 bg-[#f7f3e8]/35">
          {activeThread.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-[#8a7c6b]">
              İlk mesajı göndererek sohbeti başlatın.
            </div>
          ) : (
            activeThread.map((msg) => {
              const isMine = msg.sender_id === currentUser.id;
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-xl px-3.5 py-2 text-sm leading-relaxed border ${
                      isMine
                        ? 'bg-[#56745a] text-[#fffdf7] border-[#4b674f]'
                        : 'bg-[#fffdf7] text-[#33281f] border-[#ddd3bf]'
                    }`}
                  >
                    {msg.body}
                  </div>
                  <span className="text-[10px] text-[#8a7c6b] mt-1 px-1">
                    {formatRelativeTimeTr(msg.created_at)}
                  </span>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="p-3 border-t border-[#e5dcc9] bg-[#fffdf7] flex items-end gap-2"
        >
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(e);
              }
            }}
            placeholder="Mesajınızı yazın..."
            className="flex-1 resize-none max-h-28 px-3.5 py-2.5 text-sm rounded-lg border border-[#ddd3bf] bg-[#f7f3e8]/50 focus:bg-[#fffdf7] focus:border-[#56745a] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="px-4 py-2.5 rounded-lg bg-[#56745a] hover:bg-[#435c46] text-[#fffdf7] text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Gönder</span>
          </button>
        </form>
      </section>
    </div>
  );
}
