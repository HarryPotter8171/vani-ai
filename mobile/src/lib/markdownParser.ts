export type MarkdownBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'blockquote'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'bullet'; items: string[] }
  | { type: 'ordered'; items: Array<{ index: string; text: string }> }
  | { type: 'hr' }
  | { type: 'paragraph'; text: string };

export type InlineSegment =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; url: string };

export type CodeTokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number';

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

/**
 * Extract `<think>...</think>` or `<reasoning>...</reasoning>` blocks from LLM
 * outputs (including unclosed opening tags mid-stream).
 */
export function extractReasoningBlock(raw: string): {
  reasoning: string | null;
  isThinkingOpen: boolean;
  answer: string;
} {
  if (!raw) return { reasoning: null, isThinkingOpen: false, answer: '' };

  const closedMatch = raw.match(/<(think|reasoning)>([\s\S]*?)<\/\1>\s*/i);
  if (closedMatch && closedMatch.index === 0) {
    const reasoning = closedMatch[2].trim();
    const answer = raw.slice(closedMatch[0].length).replace(/^\s+/, '');
    return { reasoning: reasoning || null, isThinkingOpen: false, answer };
  }

  const openMatch = raw.match(/^<(think|reasoning)>([\s\S]*)$/i);
  if (openMatch) {
    return {
      reasoning: openMatch[2].trim(),
      isThinkingOpen: true,
      answer: '',
    };
  }

  return { reasoning: null, isThinkingOpen: false, answer: raw };
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function isTableRowCandidate(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && splitTableRow(trimmed).length >= 2;
}

/**
 * Lightweight native-friendly Markdown block parser optimized for streaming LLM
 * responses (handles unclosed fenced code blocks and tables gracefully).
 */
export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  if (!input) return [];
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block (```lang ... ``` or unclosed mid-stream)
    const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_+#.-]*)\s*$/);
    if (fenceMatch) {
      const language = (fenceMatch[1] || 'text').toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // GFM Markdown table
    if (
      isTableRowCandidate(line) &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && isTableRowCandidate(lines[i])) {
        const cols = splitTableRow(lines[i]);
        while (cols.length < headers.length) cols.push('');
        rows.push(cols.slice(0, headers.length));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2],
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join('\n').trim() });
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'bullet', items });
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: Array<{ index: string; text: string }> = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*(\d+)[.)]\s+(.+)$/);
        if (!m) break;
        items.push({ index: m[1], text: m[2].trim() });
        i += 1;
      }
      blocks.push({ type: 'ordered', items });
      continue;
    }

    // Paragraph (consume until next blank line or block starter)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*```/.test(lines[i]) &&
      !/^\s*#{1,4}\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i]) &&
      !(
        isTableRowCandidate(lines[i]) &&
        i + 1 < lines.length &&
        isTableSeparatorLine(lines[i + 1])
      )
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
    }
  }

  return blocks;
}

const INLINE_PATTERN =
  /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*[^*\n]+\*)/g;

export function parseInlineMarkdown(text: string): InlineSegment[] {
  if (!text) return [];
  const segments: InlineSegment[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_PATTERN)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      segments.push({ type: 'code', text: token.slice(1, -1) });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', text: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      segments.push({ type: 'italic', text: token.slice(1, -1) });
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        segments.push({ type: 'link', text: linkMatch[1], url: linkMatch[2] });
      } else {
        segments.push({ type: 'text', text: token });
      }
    }
    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments;
}

const CODE_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
  'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new',
  'class', 'extends', 'implements', 'interface', 'type', 'export', 'import', 'from',
  'default', 'async', 'await', 'true', 'false', 'null', 'undefined', 'void',
  'def', 'elif', 'lambda', 'yield', 'with', 'as', 'pass', 'None', 'True', 'False',
  'and', 'or', 'not', 'in', 'is', 'SELECT', 'FROM', 'WHERE', 'INSERT', 'UPDATE',
  'DELETE', 'JOIN', 'LIMIT', 'ORDER', 'BY', 'pub', 'fn', 'mut', 'impl', 'struct',
]);

const CODE_TOKEN_RE_SLASH =
  /(\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

const CODE_TOKEN_RE_HASH =
  /(#.*$|\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

/** Lightweight line-level syntax highlighter for native code blocks. */
export function tokenizeCodeLine(line: string, language = 'text'): CodeToken[] {
  if (!line) return [{ kind: 'plain', text: '' }];
  const lang = language.toLowerCase();
  const hashComment = lang === 'python' || lang === 'py' || lang === 'bash' || lang === 'sh' || lang === 'yaml' || lang === 'yml';
  const pattern = hashComment ? CODE_TOKEN_RE_HASH : CODE_TOKEN_RE_SLASH;
  const tokens: CodeToken[] = [];
  let lastIndex = 0;

  for (const match of line.matchAll(pattern)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ kind: 'plain', text: line.slice(lastIndex, idx) });
    }
    const raw = match[0];
    if (raw.startsWith('//') || (hashComment && raw.startsWith('#'))) {
      tokens.push({ kind: 'comment', text: raw });
    } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) {
      tokens.push({ kind: 'string', text: raw });
    } else if (/^\d/.test(raw)) {
      tokens.push({ kind: 'number', text: raw });
    } else if (CODE_KEYWORDS.has(raw)) {
      tokens.push({ kind: 'keyword', text: raw });
    } else {
      tokens.push({ kind: 'plain', text: raw });
    }
    lastIndex = idx + raw.length;
  }

  if (lastIndex < line.length) {
    tokens.push({ kind: 'plain', text: line.slice(lastIndex) });
  }
  return tokens;
}
