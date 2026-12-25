import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';

/**
 * Локальное хранилище фотографий.
 *
 * ВАЖНО: файлы намеренно лежат НЕ в /public.
 * Next.js составляет список файлов /public на старте сервера, поэтому всё,
 * что загружено после запуска `next start`, отдавалось бы как 404.
 * Каталог по умолчанию — <проект>/data/uploads, отдача идёт через
 * route-handler /uploads/[...path]. Путь можно переопределить UPLOAD_DIR
 * (удобно, чтобы фото пережили пересборку/деплой).
 */

export const UPLOAD_DIR =
  process.env.UPLOAD_DIR && process.env.UPLOAD_DIR.trim()
    ? path.resolve(process.env.UPLOAD_DIR.trim())
    : path.join(process.cwd(), 'data', 'uploads');

export const PUBLIC_PREFIX = '/uploads';

/** Разрешённые типы картинок → расширение файла. */
export const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/gif': '.gif',
};

/**
 * Видео: короткие ролики автомобилей и «живой фон» первого экрана.
 * MP4 (H.264) понимают все браузеры, WEBM — вариант поменьше.
 */
export const VIDEO_MIME: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

/**
 * Звук: фоновая мелодия сайта. MP3 понимают все браузеры, OGG и M4A —
 * варианты полегче.
 */
export const AUDIO_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
};

/** Обратное соответствие для отдачи файла. */
export const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
};

export const VIDEO_EXT_TO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

/** Всё, что вообще может лежать в хранилище. */
export const AUDIO_EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
};

export const ALL_EXT_TO_MIME: Record<string, string> = {
  ...EXT_TO_MIME,
  ...VIDEO_EXT_TO_MIME,
  ...AUDIO_EXT_TO_MIME,
};

export const MAX_BYTES = Number(process.env.UPLOAD_MAX_BYTES ?? 8 * 1024 * 1024);

/** Видео тяжелее картинок, поэтому у него свой лимит. */
export const MAX_VIDEO_BYTES = Number(
  // BRAND_VIDEO_MAX_BYTES — прежнее имя, когда видео было только у фона.
  process.env.VIDEO_MAX_BYTES ?? process.env.BRAND_VIDEO_MAX_BYTES ?? 40 * 1024 * 1024,
);

/**
 * Мелодия весит меньше видео, но больше картинки. Восьми мегабайт хватает
 * на пять минут в 192 кбит/с — больше для фона и не нужно.
 */
export const MAX_AUDIO_BYTES = Number(process.env.AUDIO_MAX_BYTES ?? 8 * 1024 * 1024);

export class UploadError extends Error {}

/**
 * Проверка содержимого по первым байтам («магическим числам»).
 *
 * Тип файла из формы (`file.type`) присылает браузер, то есть его можно
 * подделать: отправить что угодно под видом image/jpeg. Здесь сверяем
 * настоящее начало файла с заявленным форматом. Проверка намеренно
 * мягкая — отсекает чужой формат, но не придирается к деталям кодека.
 */
function hasSignature(mime: string, b: Buffer): boolean {
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  switch (mime) {
    case 'image/jpeg':
      return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png':
      return ascii(1, 4) === 'PNG' && b[0] === 0x89;
    case 'image/gif':
      return ascii(0, 4) === 'GIF8';
    case 'image/webp':
      return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
    case 'image/avif':
      return ascii(4, 8) === 'ftyp' && /avif|avis/.test(ascii(8, 16));
    case 'video/mp4':
    case 'audio/mp4':
    case 'audio/x-m4a':
      return ascii(4, 8) === 'ftyp';
    case 'video/webm':
      return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3;
    case 'audio/mpeg':
    case 'audio/mp3':
      return ascii(0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
    case 'audio/ogg':
      return ascii(0, 4) === 'OggS';
    case 'audio/aac':
      return (b[0] === 0xff && (b[1] & 0xf0) === 0xf0) || ascii(0, 4) === 'ADIF' || ascii(4, 8) === 'ftyp';
    default:
      return false;
  }
}

/**
 * Сохраняет один файл и возвращает публичный путь вида /uploads/<имя>.
 * `allowVideo` включает приём коротких роликов (карточки автомобилей),
 * `allowAudio` — мелодий для плейлиста фоновой музыки.
 */
export async function saveUploadedFile(
  file: File,
  {
    allowVideo = false,
    allowAudio = false,
  }: { allowVideo?: boolean; allowAudio?: boolean } = {},
): Promise<string> {
  if (!(file instanceof File) || file.size === 0) {
    throw new UploadError('Пустой файл');
  }

  // Звук просят отдельно от картинок: в плейлист незачем класть фотографии.
  const allowed = allowAudio
    ? AUDIO_MIME
    : allowVideo
      ? { ...ALLOWED_MIME, ...VIDEO_MIME }
      : ALLOWED_MIME;
  const ext = allowed[file.type];
  if (!ext) {
    const formats = allowAudio
      ? 'MP3, OGG, M4A, AAC'
      : allowVideo
        ? 'JPG, PNG, WEBP, AVIF, GIF и видео MP4, WEBM'
        : 'JPG, PNG, WEBP, AVIF, GIF';
    throw new UploadError(
      `Недопустимый формат: ${file.type || 'неизвестно'}. Разрешены ${formats}`,
    );
  }

  const isVideo = file.type in VIDEO_MIME;
  const isAudio = file.type in AUDIO_MIME;
  const limit = isVideo ? MAX_VIDEO_BYTES : isAudio ? MAX_AUDIO_BYTES : MAX_BYTES;
  if (file.size > limit) {
    const advice = isVideo
      ? '. Сожмите ролик или сократите его до 10–15 секунд'
      : isAudio
        ? '. Пережмите мелодию в 128 кбит/с или возьмите отрывок покороче'
        : '';
    throw new UploadError(
      `Файл «${file.name}» больше ${Math.round(limit / 1024 / 1024)} МБ${advice}`,
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (!hasSignature(file.type, buffer.subarray(0, 32))) {
    throw new UploadError(
      `Файл «${file.name}» не похож на заявленный формат ${file.type}. Загрузите настоящее изображение, видео или аудио`,
    );
  }

  await mkdir(UPLOAD_DIR, { recursive: true });

  const name = `${Date.now()}-${randomBytes(8).toString('hex')}${ext}`;
  await writeFile(path.join(UPLOAD_DIR, name), buffer);

  return `${PUBLIC_PREFIX}/${name}`;
}

/**
 * Безопасно превращает публичный путь в путь на диске.
 * Защита от path traversal: берём только basename и проверяем префикс.
 */
export function resolveUploadPath(publicPathOrName: string): string | null {
  const base = path.basename(publicPathOrName);
  if (!base || base.startsWith('.')) return null;
  if (!ALL_EXT_TO_MIME[path.extname(base).toLowerCase()]) return null;
  const target = path.join(UPLOAD_DIR, base);
  if (!target.startsWith(UPLOAD_DIR + path.sep)) return null;
  return target;
}

/** Удаляет файл по публичному пути. */
export async function removeUploadedFile(publicPath: string): Promise<void> {
  if (!publicPath.startsWith(`${PUBLIC_PREFIX}/`)) return;
  const target = resolveUploadPath(publicPath);
  if (!target) return;
  await unlink(target).catch(() => undefined);
}
