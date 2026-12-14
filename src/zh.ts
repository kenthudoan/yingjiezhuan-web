/**
 * 简繁显示层。原版 DOS 的剧本、武将名、道具、地名全是繁体，数据文件与存档保持原样，
 * 只在显示时按用户选择转成简体。每个文本节点都记下原文，切回繁体是无损还原而不是反向猜。
 *
 * 注意：原版像素图里烧死的字（标题图、按钮框、章节横幅背景）不在 DOM 里，改不了。
 */
import { ConverterBuilder } from 'opencc-js/core';
import { Locale } from 'opencc-js/t2cn';

// 人名的「乾」保留原字，普通词仍按 OpenCC 词典转换。
const names = [['孫乾', '孙乾'], ['孙乾', '孙乾']] as const;
const toHans = ConverterBuilder({
  ...Locale,
  configs: { t2s: {
    ...Locale.configs.t2s,
    conversionChain: Locale.configs.t2s.conversionChain.map((group) => [...group, names]),
  } },
})({ from: 't', to: 'cn' });
import type { Locale as GameLocale } from './i18n/catalog';
import { sourceText } from './i18n/catalog';
import { vietnameseText } from './i18n/translate';
import type { TextSurface } from './i18n/runtime-text';

export type Script = 'hans' | 'hant' | 'vi';
const SCRIPT_KEY = 'yjz.script';
let sessionScript: Script = 'hans';
export const toSimplified = (text: string): string => toHans(text);

export function currentScript(): Script {
  try {
    const stored = localStorage.getItem(SCRIPT_KEY);
    return stored === 'hant' || stored === 'vi' || stored === 'hans' ? stored : sessionScript;
  } catch { return sessionScript; }
}
export const currentLocale = (): GameLocale => ({ hans: 'zh-CN', hant: 'zh-TW', vi: 'vi-VN' } as const)[currentScript()];
export function setScript(s: Script): void {
  sessionScript = s;
  try { localStorage.setItem(SCRIPT_KEY, s); } catch { /* session fallback */ }
}
export const gameFont = (): string => currentScript() === 'vi' ? '"PixelVN", "Pixel", monospace' : '"Pixel", monospace';

export function convert(text: string, surface: TextSurface = 'ui'): string {
  const script = currentScript();
  return script === 'vi' ? vietnameseText(text, toSimplified, surface) : script === 'hans' ? toHans(text) : text;
}
export const scriptLabel = (): string => currentScript() === 'vi' ? 'Việt (Beta)' : currentScript() === 'hans' ? '文字 简体' : '文字 繁体';

const ATTRS = ['title', 'placeholder', 'alt', 'aria-label', 'data-reason', 'label'] as const;
type AttrName = (typeof ATTRS)[number];
type Snapshot = { raw: string; rendered: string };
const rawText = new WeakMap<Text, Snapshot>();
const rawAttrs = new WeakMap<Element, Partial<Record<AttrName, Snapshot>>>();
const SKIP = 'script,style,noscript,textarea,[contenteditable]:not([contenteditable="false"]),[data-no-localize],[data-script-label],[data-script]';
function skipped(el: Element | null): boolean { return !!el?.closest(SKIP); }

function applyText(node: Text): void {
  if (skipped(node.parentElement)) return;
  const value = node.nodeValue ?? '';
  const prior = rawText.get(node);
  // MutationObserver also sees its own writes. Keep canonical text when it sees
  // the last rendered value, but accept genuine in-place updates by the game.
  const raw = prior && value === prior.rendered ? prior.raw : value;
  const parent = node.parentElement;
  const surface: TextSurface = parent?.closest('#log,#report-lines') ? 'report' : parent?.closest('#forecast') ? 'forecast' : 'ui';
  const rendered = convert(raw, surface);
  rawText.set(node, { raw, rendered });
  if (rendered !== value) node.nodeValue = rendered;
}
function applyAttrs(el: Element): void {
  if (skipped(el)) return;
  let saved = rawAttrs.get(el);
  if (!saved) { saved = {}; rawAttrs.set(el, saved); }
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value === null) { delete saved[name]; continue; }
    const prior = saved[name];
    const raw = prior && value === prior.rendered ? prior.raw : value;
    const rendered = convert(raw);
    saved[name] = { raw, rendered };
    if (rendered !== value) el.setAttribute(name, rendered);
  }
}
function applyNode(node: Node): void {
  if (node.nodeType === Node.TEXT_NODE) return applyText(node as Text);
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (skipped(el)) return;
  applyAttrs(el);
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      return n.nodeType === Node.ELEMENT_NODE && skipped(n as Element)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    },
  });
  let n: Node | null;
  while ((n = tw.nextNode())) {
    if (n.nodeType === Node.TEXT_NODE) applyText(n as Text);
    else applyAttrs(n as Element);
  }
}
export function refreshScript(): void {
  document.documentElement.lang = currentLocale();
  document.documentElement.dataset.locale = currentLocale();
  applyNode(document.body);
  document.title = convert(sourceText('title'));
}
let observer: MutationObserver | undefined;
export function initScript(): void {
  if (observer) return;
  observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'characterData') applyText(r.target as Text);
      else if (r.type === 'attributes') applyAttrs(r.target as Element);
      else for (const n of r.addedNodes) applyNode(n);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
  refreshScript();
}
export function toggleScript(): Script {
  const current = currentScript();
  const next: Script = current === 'hans' ? 'hant' : current === 'hant' ? 'vi' : 'hans';
  setScript(next);
  refreshScript();
  return next;
}
