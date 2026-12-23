import { useEffect } from "react";

/** Browser tab title and search-result description of a public page; restored when leaving it. */
export function usePageMeta(title?: string, description?: string) {
  useEffect(() => {
    if (!title) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const before = { title: document.title, description: meta?.content ?? "" };
    document.title = title;
    if (meta && description) meta.content = description;
    return () => {
      document.title = before.title;
      if (meta) meta.content = before.description;
    };
  }, [title, description]);
}
