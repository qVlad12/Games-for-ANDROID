import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";

// Convert common LaTeX delimiters that LLMs emit into KaTeX-friendly $$...$$.
//   \[ ... \]   ->  $$ ... $$
//   \( ... \)   ->   $ ... $
//   [ \cmd ... ] (lone-bracket math)  ->  $$ ... $$  (heuristic: contains a backslash + closing bracket on its own)
function preprocessMath(src) {
  if (!src) return src;
  let s = src;

  // \[ ... \]  →  $$...$$    (single-line or multi-line)
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_m, inner) => `\n$$${inner.trim()}$$\n`);
  // \( ... \)  →  $...$
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_m, inner) => `$${inner.trim()}$`);

  // Heuristic: lines that look like "[ \something ... ]" — typical of LLMs that drop the backslash.
  // We require a TeX command (\\word) inside to avoid catching markdown links.
  s = s.replace(
    /(^|\n)[ \t]*\[[ \t]*([^\[\]\n]*\\[a-zA-Z]+[^\[\]\n]*)[ \t]*\][ \t]*(?=$|\n)/g,
    (_m, pre, inner) => `${pre}$$${inner.trim()}$$`
  );
  // Heuristic for inline "( \cmd ... )" — only if it contains a backslash command
  s = s.replace(
    /\(([^()\n]*\\[a-zA-Z]+[^()\n]*)\)/g,
    (m, inner) => `$${inner.trim()}$`
  );

  return s;
}

export function Markdown({ children }) {
  const processed = React.useMemo(() => preprocessMath(children || ""), [children]);
  return (
    <div className="md-body" data-testid="markdown-content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false, output: "html" }]]}
        components={{
          code({ inline, className, children, ...props }) {
            const match = /language-(\w+)/.exec(className || "");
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
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
        }}
      >
        {processed}
      </ReactMarkdown>
    </div>
  );
}
