import { Component, useEffect, useRef, type ErrorInfo, type ReactNode } from "react";
import { RouterProvider } from "react-router";
import { router } from "./routes";
import { translateText, useLanguage } from "./lib/i18n";

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("SHABA app rendering failed", error, info.componentStack);
  }

  render() {
    if (this.state.error) return <main className="grid min-h-screen place-items-center bg-sand px-6 text-center text-forest"><section className="max-w-2xl"><h1 className="font-serif text-4xl">SHABA could not load this page.</h1><p className="mt-4 text-sm text-forest/60">The app encountered a rendering error.</p><pre className="mt-5 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-white p-4 text-left text-xs text-red-800">{this.state.error.stack ?? this.state.error.message}</pre><button className="button mt-6" onClick={() => window.location.reload()}>Reload page</button></section></main>;
    return this.props.children;
  }
}

export default function App() {
  return <><LocalizationObserver /><AppErrorBoundary><RouterProvider router={router} /></AppErrorBoundary></>;
}

/**
 * Localizes legacy literal copy throughout the storefront and admin, including
 * lazily-rendered panels and accessible labels that do not use the `t()` hook.
 * Original values are retained so switching back to English is lossless.
 */
function LocalizationObserver() {
  const { language } = useLanguage();
  const textValues = useRef(new WeakMap<CharacterData, { source: string; rendered: string }>());
  const attributeValues = useRef(new WeakMap<Element, Map<string, { source: string; rendered: string }>>());

  useEffect(() => {
    const root = document.body;
    const translateTextNode = (node: CharacterData) => {
      const currentValue = node.data;
      const previous = textValues.current.get(node);
      const source = previous && currentValue === previous.rendered ? previous.source : currentValue;
      if (!source.trim()) return;
      const leading = source.match(/^\s*/)?.[0] ?? "";
      const trailing = source.match(/\s*$/)?.[0] ?? "";
      const content = source.slice(leading.length, source.length - trailing.length || undefined);
      const rendered = `${leading}${translateText(content, language)}${trailing}`;
      textValues.current.set(node, { source, rendered });
      if (rendered !== currentValue) node.data = rendered;
    };

    const translateAttributes = (element: Element) => {
      if (element.matches("[contenteditable='true']")) return;
      for (const name of ["aria-label", "aria-description", "title", "placeholder", "alt"]) {
        if (!element.hasAttribute(name)) continue;
        const currentValue = element.getAttribute(name) ?? "";
        const values = attributeValues.current.get(element) ?? new Map();
        const previous = values.get(name);
        const source = previous && currentValue === previous.rendered ? previous.source : currentValue;
        const rendered = translateText(source, language);
        values.set(name, { source, rendered });
        attributeValues.current.set(element, values);
        if (rendered !== currentValue) element.setAttribute(name, rendered);
      }
    };

    const translateTree = (node: Node) => {
      if (node instanceof Element && (node.matches("script, style, noscript, [data-no-translate]") || node.closest("[data-no-translate]"))) return;
      if (node instanceof CharacterData) {
        if (node.parentElement?.closest("script, style, noscript, textarea, [contenteditable='true'], [data-no-translate]")) return;
        translateTextNode(node);
        return;
      }
      if (node instanceof Element) translateAttributes(node);
      node.childNodes.forEach(translateTree);
    };

    translateTree(root);
    const observer = new MutationObserver((records) => {
      records.forEach((record) => {
        if (record.type === "characterData") translateTree(record.target);
        if (record.type === "attributes") translateTree(record.target);
        record.addedNodes.forEach(translateTree);
      });
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["aria-label", "aria-description", "title", "placeholder", "alt"] });
    return () => observer.disconnect();
  }, [language]);

  return null;
}
