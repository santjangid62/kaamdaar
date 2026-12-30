"use client";

import { useEffect, useRef } from "react";

type Translator = (text: string, lang: string) => string;

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_SELECTOR = "script,style,noscript,textarea,code,pre,[data-no-translate]";

function translatePreservingSpace(raw: string, translate: Translator, lang: string): string {
  const match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match) return raw;
  const [, lead, core, trail] = match;
  if (!core || !/[A-Za-z]/.test(core)) return raw;
  const out = translate(core, lang);
  return out === core ? raw : lead + out + trail;
}

/**
 * Translates the visible text and placeholder/title/aria-label/alt attributes
 * of the page to Hindi while `lang === "hi"`. New content rendered by React is
 * translated through a MutationObserver, and English is restored when the
 * language switches back. Elements with `data-no-translate` are skipped.
 */
export function useDomTranslate(lang: string, translate: Translator) {
  const restoreRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (lang !== "hi") {
      restoreRef.current?.();
      restoreRef.current = null;
      return;
    }

    const textOriginals = new Map<Text, string>();
    const attrOriginals = new Map<Element, Map<string, string>>();
    const translatedTexts = new Map<Text, string>();
    const translatedAttrs = new Map<Element, Map<string, string>>();
    let applying = false;
    let timer = 0;
    const root = document.body;

    const processText = (node: Text) => {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP_SELECTOR)) return;
      const current = node.nodeValue ?? "";
      if (!current.trim()) return;
      let original = textOriginals.get(node);
      if (original === undefined) {
        original = current;
        textOriginals.set(node, original);
      } else if (current !== original && current !== translatedTexts.get(node)) {
        // React rendered new text into the same node.
        original = current;
        textOriginals.set(node, original);
      }
      const translated = translatePreservingSpace(original, translate, lang);
      if (translated !== original) translatedTexts.set(node, translated);
      else translatedTexts.delete(node);
      if (translated !== current) node.nodeValue = translated;
    };

    const processAttr = (el: Element, name: string) => {
      if (el.closest(SKIP_SELECTOR)) return;
      const current = el.getAttribute(name);
      if (current == null || !current.trim()) return;
      let originals = attrOriginals.get(el);
      if (!originals) {
        originals = new Map();
        attrOriginals.set(el, originals);
      }
      let translatedMap = translatedAttrs.get(el);
      if (!translatedMap) {
        translatedMap = new Map();
        translatedAttrs.set(el, translatedMap);
      }
      let original = originals.get(name);
      if (original === undefined) {
        original = current;
        originals.set(name, original);
      } else if (current !== original && current !== translatedMap.get(name)) {
        original = current;
        originals.set(name, original);
      }
      const translated = translatePreservingSpace(original, translate, lang);
      if (translated !== original) translatedMap.set(name, translated);
      else translatedMap.delete(name);
      if (translated !== current) el.setAttribute(name, translated);
    };

    let observer: MutationObserver | null = null;

    const apply = () => {
      applying = true;
      observer?.disconnect();
      try {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          processText(node as Text);
          node = walker.nextNode();
        }
        const selector = ATTRS.map((name) => `[${name}]`).join(",");
        root.querySelectorAll(selector).forEach((el) => {
          for (const name of ATTRS) {
            if (el.hasAttribute(name)) processAttr(el, name);
          }
        });
      } finally {
        observer?.observe(root, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: [...ATTRS],
        });
        applying = false;
      }
    };

    const schedule = () => {
      if (applying || timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        apply();
      }, 25);
    };

    observer = new MutationObserver(schedule);
    apply();

    const restore = () => {
      observer?.disconnect();
      if (timer) window.clearTimeout(timer);
      for (const [node, original] of textOriginals) {
        if (node.nodeValue !== original) node.nodeValue = original;
      }
      for (const [el, attrs] of attrOriginals) {
        for (const [name, original] of attrs) {
          if (el.getAttribute(name) !== original) el.setAttribute(name, original);
        }
      }
      textOriginals.clear();
      attrOriginals.clear();
      translatedTexts.clear();
      translatedAttrs.clear();
    };
    restoreRef.current = restore;

    return () => {
      observer?.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [lang, translate]);
}
