import type { ServerSnapshot } from '../types.ts';
import { addDaysIso, buildBookCoverSvg } from './utils.ts';

export const DEMO_USERS = {
  ayse: {
    id: 'demo-ayse',
    name: 'Ayşe Yılmaz',
    email: 'ayse@ornek.tr',
    avatar: '🌿',
    bio: 'Türk edebiyatı ve mimari tarih okumayı seviyorum. Kadıköy sakinlerinden.',
  },
  mehmet: {
    id: 'demo-mehmet',
    name: 'Mehmet Demir',
    email: 'mehmet@ornek.tr',
    avatar: '☕',
    bio: 'Sabah kahvesi eşliğinde roman ve deneme okurluğu.',
  },
  zeynep: {
    id: 'demo-zeynep',
    name: 'Zeynep Kaya',
    email: 'zeynep@ornek.tr',
    avatar: '📖',
    bio: 'Öykü, gezi yazıları ve çağdaş klasikler peşinde.',
  },
};

export const DEMO_SERVER_ID = 'demo-server-mahalle';
export const DEMO_SERVER_CODE = 'KITAP-8492';

export function buildInitialDemoSnapshot(): ServerSnapshot {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600 * 1000).toISOString();

  return {
    profiles: [
      { ...DEMO_USERS.ayse, created_at: daysAgo(40) },
      { ...DEMO_USERS.mehmet, created_at: daysAgo(35) },
      { ...DEMO_USERS.zeynep, created_at: daysAgo(30) },
    ],
    servers: [
      {
        id: DEMO_SERVER_ID,
        name: 'Mahalle Kitaplığı',
        descr: 'Komşular ve dostlar arasında klasik ve çağdaş kitap paylaşımı. Kahveyi al, rafı karıştır.',
        icon: '🏡',
        code: DEMO_SERVER_CODE,
        owner: DEMO_USERS.ayse.id,
        anyone_add: true,
        created_at: daysAgo(40),
      },
    ],
    members: [
      { server_id: DEMO_SERVER_ID, user_id: DEMO_USERS.ayse.id, joined_at: daysAgo(40) },
      { server_id: DEMO_SERVER_ID, user_id: DEMO_USERS.mehmet.id, joined_at: daysAgo(35) },
      { server_id: DEMO_SERVER_ID, user_id: DEMO_USERS.zeynep.id, joined_at: daysAgo(30) },
    ],
    books: [
      {
        id: 'demo-book-madonna',
        server_id: DEMO_SERVER_ID,
        owner: DEMO_USERS.ayse.id,
        title: 'Kürk Mantolu Madonna',
        author: 'Sabahattin Ali',
        category: 'Roman',
        pages: 160,
        descr: 'Raif Efendi’nin iç dünyasını ve Berlin’de Maria Puder ile kesişen unutulmaz hikayesini anlatan başyapıt.',
        cover: buildBookCoverSvg('Kürk Mantolu Madonna', 'Sabahattin Ali', '#7c4335', '#52281e'),
        cond: 'Çok İyi',
        status: 'Ödünç Verildi',
        created_at: daysAgo(28),
      },
      {
        id: 'demo-book-saatler',
        server_id: DEMO_SERVER_ID,
        owner: DEMO_USERS.mehmet.id,
        title: 'Saatleri Ayarlama Enstitüsü',
        author: 'Ahmet Hamdi Tanpınar',
        category: 'Roman',
        pages: 382,
        descr: 'Hayri İrdal’ın anıları üzerinden Doğu ile Batı arasında salınan toplumun zarif bir hicvi.',
        cover: buildBookCoverSvg('Saatleri Ayarlama', 'A. H. Tanpınar', '#48604b', '#314434'),
        cond: 'Yeni',
        status: 'Müsait',
        created_at: daysAgo(21),
      },
      {
        id: 'demo-book-memed',
        server_id: DEMO_SERVER_ID,
        owner: DEMO_USERS.zeynep.id,
        title: 'İnce Memed',
        author: 'Yaşar Kemal',
        category: 'Roman',
        pages: 436,
        descr: 'Çukurova ve Toroslar’ın eşsiz doğasında adalet arayan genç Memed’in destansı yolculuğu.',
        cover: buildBookCoverSvg('İnce Memed', 'Yaşar Kemal', '#56473a', '#3a2f26'),
        cond: 'Hafif Yıpranmış',
        status: 'Müsait',
        created_at: daysAgo(14),
      },
    ],
    loans: [
      {
        id: 'demo-loan-active',
        server_id: DEMO_SERVER_ID,
        book_id: 'demo-book-madonna',
        owner_id: DEMO_USERS.ayse.id,
        borrower_id: DEMO_USERS.mehmet.id,
        due: addDaysIso(2),
        created_at: daysAgo(12),
        returned_at: null,
      },
      {
        id: 'demo-loan-completed',
        server_id: DEMO_SERVER_ID,
        book_id: 'demo-book-saatler',
        owner_id: DEMO_USERS.mehmet.id,
        borrower_id: DEMO_USERS.ayse.id,
        due: addDaysIso(-10),
        created_at: daysAgo(20),
        returned_at: daysAgo(11),
      },
    ],
    queue: [
      {
        id: 'demo-queue-1',
        server_id: DEMO_SERVER_ID,
        book_id: 'demo-book-madonna',
        user_id: DEMO_USERS.zeynep.id,
        created_at: daysAgo(3),
      },
    ],
    messages: [
      {
        id: 'demo-msg-1',
        server_id: DEMO_SERVER_ID,
        sender_id: DEMO_USERS.mehmet.id,
        receiver_id: DEMO_USERS.ayse.id,
        body: 'Merhaba Ayşe, Kürk Mantolu Madonna’yı neredeyse bitirdim. Cuma akşamı kahve eşliğinde teslim edebilirim!',
        read_at: null,
        created_at: hoursAgo(3),
      },
    ],
    wishes: [
      {
        id: 'demo-wish-1',
        server_id: DEMO_SERVER_ID,
        user_id: DEMO_USERS.zeynep.id,
        title: 'Tutunamayanlar',
        author: 'Oğuz Atay',
        note: 'Kış tatilinde okumak istiyorum, elinde olan varsa ödünç alabilir miyim?',
        created_at: daysAgo(2),
      },
    ],
    reviews: [
      {
        id: 'demo-review-1',
        server_id: DEMO_SERVER_ID,
        book_id: 'demo-book-saatler',
        user_id: DEMO_USERS.ayse.id,
        rating: 5,
        comment: 'Her okunuşta yeni bir ayrıntı keşfedilen, tertemiz muhafaza edilmiş bir baskıydı. Teşekkürler Mehmet!',
        created_at: daysAgo(10),
        updated_at: daysAgo(10),
      },
    ],
    notifications: [
      {
        id: 'demo-notif-queue',
        server_id: DEMO_SERVER_ID,
        user_id: DEMO_USERS.ayse.id,
        kind: 'queue',
        title: 'Sıraya yeni katılım',
        body: 'Zeynep Kaya, "Kürk Mantolu Madonna" kitabı için sıraya girdi.',
        read_at: null,
        created_at: daysAgo(3),
      },
    ],
  };
}
