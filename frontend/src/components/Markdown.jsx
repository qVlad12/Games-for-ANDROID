import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

// Convert / fix common LaTeX patterns that LLMs emit so KaTeX can render them.
function preprocessMath(src) {
  if (!src) return src;
  let s = src;

  // 1. Fix common malformed sequences from the model.
  //    \left$ ... \right$  ->  \left( ... \right)
  s = s.replace(/\\left\$/g, "\\left(").replace(/\\right\$/g, "\\right)");
  //    \left . ... \right .  (escaped dot delimiter, sometimes broken with spaces)
  s = s.replace(/\\left\s*\.\s*/g, "\\left.").replace(/\\right\s*\.\s*/g, "\\right.");
  //    Stray "$'" suffix after \right (LLMs often append derivative quote outside math) — keep it.
  //    Doubled dollars from naive concat:  $$$  ->  $$
  s = s.replace(/\${3,}/g, "$$");

  // 2. Convert delimiter styles to KaTeX-friendly $$...$$ / $...$
  //    \[ ... \]  →  $$...$$
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner) => `\n$$${inner.trim()}$$\n`);
  //    \( ... \)  →  $...$
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_m, inner) => `$${inner.trim()}$`);

  // 3. Heuristic: standalone "[ \cmd ... ]" line  →  $$ ... $$
  s = s.replace(
    /(^|\n)[ \t]*\[[ \t]*([^\[\]\n]*\\[a-zA-Z]+[^\[\]\n]*)[ \t]*\][ \t]*(?=$|\n)/g,
    (_m, pre, inner) => `${pre}$$${inner.trim()}$$`
  );
  // 4. Inline "( \cmd ... )" with a backslash command  →  $...$
  s = s.replace(
    /\(([^()\n]*\\[a-zA-Z]+[^()\n]*)\)/g,
    (_m, inner) => `$${inner.trim()}$`
  );

  return s;
}

// Try to render a single LaTeX string with KaTeX directly. If it throws, return null.
let _katexCache = null;
async function ensureKatex() {
  if (_katexCache) return _katexCache;
  const mod = await import("katex");
  _katexCache = mod.default || mod;
  return _katexCache;
}

function FallbackMath({ source, displayMode }) {
  // Renders the raw LaTeX as a subtle code-styled chunk so it is still readable
  // (no scary red error) when KaTeX can't parse it.
  const cls = displayMode
    ? "block my-2 rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2 font-mono text-sm text-amber-200/90 overflow-x-auto"
    : "rounded px-1 font-mono text-sm bg-amber-500/10 text-amber-200/90";
  return (
    <span className={cls} title="Could not render as math — showing source">
      {source}
    </span>
  );
}

// Wrap a KaTeX render attempt — if KaTeX would throw, render the fallback.
function SafeMath({ value, displayMode }) {
  const [html, setHtml] = React.useState(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    (async () => {
      try {
        const katex = await ensureKatex();
        const out = katex.renderToString(value, {
          displayMode,
          throwOnError: true,
          strict: "ignore",
          output: "html",
        });
        if (active) { setHtml(out); setFailed(false); }
      } catch {
        if (active) { setHtml(null); setFailed(true); }
      }
    })();
    return () => { active = false; };
  }, [value, displayMode]);
  if (failed) return <FallbackMath source={value} displayMode={displayMode} />;
  if (!html) return null;
  // eslint-disable-next-line react/no-danger
  const Tag = displayMode ? "div" : "span";
  return <Tag className={displayMode ? "katex-display" : ""} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Markdown({ children }) {
  const processed = React.useMemo(() => preprocessMath(children || ""), [children]);
  return (
    <div className="md-body" data-testid="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: "ignore", throwOnError: false, errorColor: "#FF9F0A", output: "html" }]]}
        components={{
          // Replace KaTeX error spans with our friendly fallback
          span({ className, children, ...props }) {
            const cls = className || "";
            if (cls.includes("katex-error")) {
              const src = (children && children[0] && children[0].toString()) || "";
              return <FallbackMath source={src} displayMode={false} />;
            }
            return <span className={className} {...props}>{children}</span>;
          },
          code({ inline, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
            if (!inline && match?.[1] === "math") {
              return <SafeMath value={String(children).trim()} displayMode={true} />;
            }
            if (!inline && match) {
              return (
                <SyntaxHighlighter
                  language={match[1]}
                  style={vscDarkPlus}
                  customStyle={{
                    margin: 0,
                    background: "rgba(0,0,0,0.6)",
                    fontFamily: "JetBrains Mono, monospace",
                    fontSize: "13px",
                    padding: "14px 16px",
                  }}
                  PreTag="div"
                  {...props}
                >
                  {String(children).replace(/\n$/, "")}
                </SyntaxHighlighter>
              );
            }
            return <code className={className} {...props}>{children}</code>;
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
