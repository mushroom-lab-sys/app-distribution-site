import { parseStringArray } from './http';
import type { AppRow } from '../types';

/** アプリ管理で受け付ける入力(フロントとやり取りする camelCase 形式) */
export interface AppInput {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  features: string[];
  usageSteps: string[];
  version: string;
  platform: string;
  language: string;
  fileSize: string;
  license: string;
  downloadUrl: string;
  repoUrl: string;
  screenshotUrl: string;
  isPublished: boolean;
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 文字列項目の上限文字数。required は空文字を許さない */
const TEXT_FIELDS = {
  slug: { max: 64, required: true },
  name: { max: 100, required: true },
  tagline: { max: 200, required: false },
  description: { max: 5000, required: false },
  version: { max: 50, required: false },
  platform: { max: 100, required: false },
  language: { max: 100, required: false },
  fileSize: { max: 50, required: false },
  license: { max: 100, required: false },
  downloadUrl: { max: 500, required: false },
  repoUrl: { max: 500, required: false },
  screenshotUrl: { max: 500, required: false },
} as const satisfies Record<string, { max: number; required: boolean }>;

const URL_FIELDS = ['downloadUrl', 'repoUrl', 'screenshotUrl'] as const;
const LIST_FIELDS = ['features', 'usageSteps'] as const;
export const LIST_MAX_ITEMS = 30;
export const LIST_ITEM_MAX = 300;

type TextField = keyof typeof TEXT_FIELDS;

/** http(s) の絶対URLか空文字だけを許可する */
export function isHttpUrlOrEmpty(v: string): boolean {
  if (v === '') return true;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export type ValidationResult = { ok: true; value: AppInput } | { ok: false; field: string };

/** 管理画面から送られたアプリ情報を検証・正規化する */
export function validateAppInput(input: Record<string, unknown> | null): ValidationResult {
  if (!input) return { ok: false, field: 'body' };

  const text = {} as Record<TextField, string>;
  for (const [field, rule] of Object.entries(TEXT_FIELDS) as [TextField, { max: number; required: boolean }][]) {
    const raw = input[field] ?? '';
    if (typeof raw !== 'string') return { ok: false, field };
    const v = raw.trim();
    if ((rule.required && v.length === 0) || v.length > rule.max) return { ok: false, field };
    text[field] = v;
  }
  if (!SLUG_PATTERN.test(text.slug)) return { ok: false, field: 'slug' };
  for (const field of URL_FIELDS) {
    if (!isHttpUrlOrEmpty(text[field])) return { ok: false, field };
  }

  const lists = {} as Record<(typeof LIST_FIELDS)[number], string[]>;
  for (const field of LIST_FIELDS) {
    const raw = input[field] ?? [];
    if (!Array.isArray(raw) || !raw.every((x) => typeof x === 'string')) return { ok: false, field };
    const items = (raw as string[]).map((x) => x.trim()).filter(Boolean);
    if (items.length > LIST_MAX_ITEMS || items.some((x) => x.length > LIST_ITEM_MAX)) return { ok: false, field };
    lists[field] = items;
  }

  const isPublished = input.isPublished ?? false;
  if (typeof isPublished !== 'boolean') return { ok: false, field: 'isPublished' };

  return { ok: true, value: { ...text, ...lists, isPublished } };
}

/** DBの行を管理画面向けの形に変換する */
export function toAdminApp(row: AppRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    features: parseStringArray(row.features),
    usageSteps: parseStringArray(row.usage_steps),
    version: row.version,
    platform: row.platform,
    language: row.language,
    fileSize: row.file_size,
    license: row.license,
    downloadUrl: row.download_url,
    repoUrl: row.repo_url,
    screenshotUrl: row.screenshot_url,
    isPublished: row.is_published === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
