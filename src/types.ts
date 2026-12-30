export type BookCondition = 'Yeni' | 'Çok İyi' | 'Hafif Yıpranmış' | 'Notlu';
export type BookStatus = 'Müsait' | 'Ödünç Verildi';

export type ServerTab =
  | 'library'
  | 'loans'
  | 'wishes'
  | 'messages'
  | 'notifications'
  | 'add'
  | 'settings';

export interface Profile {
  id: string;
  name: string;
  email?: string;
  avatar: string;
  bio: string;
  created_at?: string;
}

export interface Server {
  id: string;
  name: string;
  descr: string;
  icon: string;
  code: string;
  owner: string;
  anyone_add: boolean;
  created_at: string;
}

export interface Member {
  server_id: string;
  user_id: string;
  joined_at: string;
}

export interface Book {
  id: string;
  server_id: string;
  owner: string;
  title: string;
  author: string;
  category: string;
  pages: number | null;
  descr: string;
  cover: string;
  cond: BookCondition;
  status: BookStatus;
  created_at: string;
}

export interface Loan {
  id: string;
  server_id: string;
  book_id: string;
  owner_id: string;
  borrower_id: string;
  due: string; // YYYY-MM-DD
  requested_due?: string | null;
  extension_note?: string;
  created_at: string;
  returned_at: string | null;
}

export interface QueueEntry {
  id: string;
  server_id: string;
  book_id: string;
  user_id: string;
  created_at: string;
}

export interface DirectMessage {
  id: string;
  server_id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export interface Wish {
  id: string;
  server_id: string;
  user_id: string;
  title: string;
  author: string;
  note: string;
  created_at: string;
}

export interface Review {
  id: string;
  server_id: string;
  book_id: string;
  user_id: string;
  rating: number; // 1..5
  comment: string;
  created_at: string;
  updated_at: string;
}

export type NotificationKind =
  | 'loan'
  | 'return'
  | 'queue'
  | 'reminder'
  | 'message'
  | 'member';

export interface NotificationItem {
  id: string;
  server_id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  dedupe_key?: string | null;
  read_at: string | null;
  created_at: string;
}

export interface ServerSnapshot {
  profiles: Profile[];
  servers: Server[];
  members: Member[];
  books: Book[];
  loans: Loan[];
  queue: QueueEntry[];
  messages: DirectMessage[];
  wishes: Wish[];
  reviews: Review[];
  notifications: NotificationItem[];
}

export interface MessageDraft {
  recipientId: string;
  text: string;
}

export interface BookPrefill {
  title?: string;
  author?: string;
  category?: string;
}
