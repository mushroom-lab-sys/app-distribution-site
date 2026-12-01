/** サイト共通の情報(構造化データ・サイトマップで使う。HTML 側の表記と合わせること) */
export const SITE_NAME = 'Mushroom Lab';
export const SITE_AUTHOR = 'mushroom-lab';
export const SITE_AUTHOR_URL = 'https://github.com/mushroom-lab-sys';

/** HTML に文字列として埋め込むためのエスケープ */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
}

/** <script type="application/ld+json"> に安全に埋め込める JSON(</script> などで HTML を壊さない) */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\u003c').replace(/>/g, '\u003e').replace(/&/g, '\u0026');
}

/** D1 の datetime('now')(UTC, 'YYYY-MM-DD HH:MM:SS')を ISO 8601 にする */
export function toIsoDate(value: string): string {
  return value ? `${value.replace(' ', 'T')}Z` : '';
}
