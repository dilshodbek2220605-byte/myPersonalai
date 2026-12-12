import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CodeHighlightProps {
  code: string;
  language?: string;
}

interface Token {
  type: 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'type' | 'fn';
  value: string;
}

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case',
  'break', 'continue', 'import', 'from', 'export', 'default', 'async', 'await', 'try', 'catch',
  'finally', 'throw', 'new', 'class', 'extends', 'implements', 'interface', 'type', 'enum',
  'public', 'private', 'protected', 'readonly', 'def', 'elif', 'pass', 'with', 'as', 'in', 'not',
  'and', 'or', 'True', 'False', 'None', 'true', 'false', 'null', 'undefined',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'JOIN',
  'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP', 'BY', 'ORDER', 'LIMIT', 'CREATE', 'TABLE', 'ALTER',
  'INDEX', 'PRIMARY', 'KEY', 'REFERENCES', 'CASCADE', 'NOT', 'NULL', 'DEFAULT', 'BEGIN', 'END',
]);

function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  const regex = /(\/\/.*$|#.*$|--.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|(\b[A-Z][A-Za-z0-9_]*\b)|(\b[a-zA-Z_][a-zA-Z0-9_]*(?=\s*\())|(\b[a-zA-Z_][a-zA-Z0-9_]*\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', value: line.slice(lastIndex, match.index) });
    }
    if (match[1]) {
      tokens.push({ type: 'comment', value: match[1] });
    } else if (match[2]) {
      tokens.push({ type: 'string', value: match[2] });
    } else if (match[3]) {
      tokens.push({ type: 'number', value: match[3] });
    } else if (match[4]) {
      tokens.push({ type: KEYWORDS.has(match[4]) ? 'keyword' : 'type', value: match[4] });
    } else if (match[5]) {
      tokens.push({ type: KEYWORDS.has(match[5]) ? 'keyword' : 'fn', value: match[5] });
    } else if (match[6]) {
      tokens.push({
        type: KEYWORDS.has(match[6]) || KEYWORDS.has(match[6].toUpperCase()) ? 'keyword' : 'plain',
        value: match[6],
      });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'plain', value: line.slice(lastIndex) });
  }
  return tokens;
}

const TOKEN_COLORS: Record<Token['type'], string> = {
  plain: 'text-slate-100',
  keyword: 'text-fuchsia-300 font-medium',
  string: 'text-emerald-300',
  comment: 'text-slate-400 italic',
  number: 'text-amber-300',
  type: 'text-cyan-300',
  fn: 'text-sky-300',
};

export function CodeHighlight({ code, language = 'text' }: CodeHighlightProps) {
  const [copied, setCopied] = useState(false);
  const cleanCode = code.replace(/\n$/, '');
  const lines = cleanCode.split('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-slate-700/60 bg-[#0B1120] text-slate-100 shadow-sm">
      <div className="flex items-center justify-between px-3.5 py-1.5 bg-slate-900/90 border-b border-slate-800 text-[11px] font-mono text-slate-400">
        <span className="uppercase tracking-wider">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-800 text-slate-300 transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <div className="overflow-x-auto p-3.5 text-[12.5px] leading-relaxed font-mono">
        <pre className="m-0">
          <code>
            {lines.map((line, lineIdx) => (
              <div key={lineIdx} className="min-h-[1.35em]">
                {tokenizeLine(line).map((tok, tokIdx) => (
                  <span key={tokIdx} className={TOKEN_COLORS[tok.type]}>
                    {tok.value}
                  </span>
                ))}
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
