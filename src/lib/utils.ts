export function normalizeTr(input: string): string {
  return (input || '').toLocaleLowerCase('tr-TR').trim();
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `KITAP-${suffix}`;
}

export function makeId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysToDateIso(baseIso: string, days: number): string {
  const today = todayIso();
  const effectiveBase = baseIso && baseIso > today ? baseIso : today;
  const [y, m, day] = effectiveBase.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1, day || 1);
  d.setDate(d.getDate() + days);
  const ny = d.getFullYear();
  const nm = String(d.getMonth() + 1).padStart(2, '0');
  const nd = String(d.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function daysUntilDue(dueDate: string): number {
  const [y, m, d] = dueDate.split('-').map(Number);
  const due = new Date(y, (m || 1) - 1, d || 1);
  due.setHours(0, 0, 0, 0);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatDueLabel(dueDate: string): { text: string; isLate: boolean; isSoon: boolean } {
  const diff = daysUntilDue(dueDate);
  if (diff < 0) {
    return { text: `${Math.abs(diff)} gün gecikti`, isLate: true, isSoon: false };
  }
  if (diff === 0) {
    return { text: 'Bugün teslim', isLate: true, isSoon: true };
  }
  if (diff <= 2) {
    return { text: `${diff} gün kaldı`, isLate: false, isSoon: true };
  }
  return { text: `${diff} gün kaldı`, isLate: false, isSoon: false };
}

export function formatDateTr(iso: string): string {
  if (!iso) return '';
  const datePart = iso.includes('T') ? iso.split('T')[0] : iso;
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatRelativeTimeTr(iso: string): string {
  const now = Date.now();
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diffMin = Math.floor((now - then) / 60000);
  if (diffMin < 1) return 'Az önce';
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay} gün önce`;
  return formatDateTr(iso);
}

export function isSafeCoverUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:image/')) {
    return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface CompressedCoverResult {
  dataUrl?: string;
  originalBytes?: number;
  finalBytes?: number;
  error?: string;
}

export function formatFileSizeTr(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64Len = dataUrl.length - commaIdx - 1;
  return Math.floor((b64Len * 3) / 4);
}

export async function compressCoverImage(
  file: File,
  targetDataUrlMaxChars = 300_000
): Promise<CompressedCoverResult> {
  if (!file.type.startsWith('image/')) {
    return { error: 'Lütfen geçerli bir görsel dosyası seçin (JPG, PNG, WebP).' };
  }
  // Guard against extremely large raw files that could exhaust mobile tab memory
  const MAX_INPUT_BYTES = 25 * 1024 * 1024;
  if (file.size > MAX_INPUT_BYTES) {
    return { error: 'Görsel dosyası çok büyük (en fazla 25 MB seçilebilir).' };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load_error'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) {
      return { error: 'Görsel boyutları okunamadı.' };
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { error: 'Tarayıcı görsel sıkıştırmayı desteklemiyor.' };
    }

    const maxDims = [960, 760, 600, 480, 360, 280];
    const qualities = [0.84, 0.76, 0.68, 0.58, 0.48, 0.38, 0.28];

    // Prefer JPEG for maximum cross-browser compatibility and crisp photo compression
    let bestUrl = '';

    for (const maxEdge of maxDims) {
      const scale = Math.min(1, maxEdge / Math.max(natW, natH));
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      canvas.width = w;
      canvas.height = h;
      // Fill warm cream background so transparent PNGs don't turn black in JPEG
      ctx.fillStyle = '#fffdf7';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      for (const q of qualities) {
        const candidate = canvas.toDataURL('image/jpeg', q);
        bestUrl = candidate;
        if (candidate.length <= targetDataUrlMaxChars) {
          return {
            dataUrl: candidate,
            originalBytes: file.size,
            finalBytes: estimateDataUrlBytes(candidate),
          };
        }
      }
    }

    if (bestUrl && bestUrl.length <= 345_000) {
      return {
        dataUrl: bestUrl,
        originalBytes: file.size,
        finalBytes: estimateDataUrlBytes(bestUrl),
      };
    }

    return { error: 'Fotoğraf istenen boyuta küçültülemedi. Lütfen başka bir görsel deneyin.' };
  } catch {
    return { error: 'Görsel okunamadı. Lütfen JPG, PNG veya WebP biçiminde bir fotoğraf seçin.' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readCoverFileUnder300KB(file: File): Promise<{ dataUrl?: string; error?: string }> {
  const res = await compressCoverImage(file);
  return { dataUrl: res.dataUrl, error: res.error };
}

export function buildBookCoverSvg(title: string, author: string, bg: string, accent: string): string {
  const safeTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);
  const safeAuthor = author
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="400" viewBox="0 0 280 400">
    <rect width="280" height="400" fill="${bg}"/>
    <rect x="0" y="0" width="16" height="400" fill="${accent}" opacity="0.9"/>
    <rect x="34" y="34" width="218" height="332" fill="none" stroke="#fffdf7" stroke-opacity="0.32" stroke-width="1.5"/>
    <circle cx="143" cy="148" r="34" fill="none" stroke="#fffdf7" stroke-opacity="0.35" stroke-width="1.5"/>
    <path d="M127 148h32M143 132v32" stroke="#fffdf7" stroke-opacity="0.35" stroke-width="1.5"/>
    <text x="143" y="236" text-anchor="middle" fill="#fffdf7" font-family="Georgia, serif" font-size="18" font-weight="bold">${safeTitle}</text>
    <text x="143" y="274" text-anchor="middle" fill="#fffdf7" fill-opacity="0.82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1">${safeAuthor}</text>
  </svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
