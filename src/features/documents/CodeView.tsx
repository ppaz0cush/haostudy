import type { ThemedToken } from '@shikijs/core';
import { useEffect, useState } from 'react';
import { useResolvedTheme } from '@/shared/preferences';
import { CODE_LANGUAGES, highlightCode, resolveLanguage } from './highlight';

/** Read-only code. Shown immediately as plain text and colored once the language has loaded. */
export function CodeView({ code, language }: { code: string; language: string }) {
  const theme = useResolvedTheme();
  const [lines, setLines] = useState<ThemedToken[][] | null>(null);
  useEffect(() => {
    let current = true;
    highlightCode(code, language, theme).then(
      (result) => {
        if (current) setLines(result);
      },
      () => {
        // Highlighting is optional; plain code stays visible.
      },
    );
    return () => {
      current = false;
    };
  }, [code, language, theme]);

  return (
    <figure className="doc-code">
      {language !== 'text' && (
        <figcaption>{CODE_LANGUAGES[resolveLanguage(language)].name}</figcaption>
      )}
      <pre>
        <code>
          {lines
            ? lines.map((tokens, line) => (
                <span key={line}>
                  {tokens.map((token) => (
                    <span key={token.offset} style={{ color: token.color }}>
                      {token.content}
                    </span>
                  ))}
                  {line < lines.length - 1 && '\n'}
                </span>
              ))
            : code}
        </code>
      </pre>
    </figure>
  );
}
