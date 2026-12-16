import translations from './vi-story.json';
import type { Locale } from './catalog';

type Entry = { source: string; vi: string };
const catalog = translations as Record<string, Record<string, Entry>>;
/** Scope and step identify a line; canonical-source guard prevents misapplied
 * translations when upstream changes or reorders a script. Never mutate Step. */
export function storyText(locale: Locale, scope: string, step: number, source: string): string {
  if (locale !== 'vi-VN') return source;
  const entry = catalog[scope]?.[String(step)];
  return entry?.source === source ? entry.vi : source;
}

/** Presentation-only reference. Keep canonical source and identity until a text node
 * is rendered so locale refresh never has to reverse a translated sentence. */
export interface StoryTextRef { readonly scope: string; readonly step: number; readonly source: string }
export const storyRef = (scope: string, step: number, source: string): StoryTextRef => ({ scope, step, source });
