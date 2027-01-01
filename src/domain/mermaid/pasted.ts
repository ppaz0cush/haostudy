import { beginningOfMermaid, isCertainlyMermaid } from './kinds';

const FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*(\w*)[ \t]*(.*)$/;
const EMBED = /<mermaid-embed\b[^<>]*>/i;
const EMBED_END = '</mermaid-embed>';
const SCRIPT = /<script\b[^<>]*>[^<]*<\/script>/gi;

const SIGNS: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  amp: '&',
};

const withoutEmptyLines = (code: string): string => code.replace(/^(?:[ \t]*\n)+/, '').trimEnd();

/** What becomes the properties of a block. */
export interface PastedDiagram {
  code: string;
  name: string;
}

/** The code between the signs or tags that came along with it, and what else stands around them. Null when there are none. */
function takeOut(text: string): (PastedDiagram & { around: string }) | null {
  const embed = EMBED.exec(text);
  const embedEnd = embed ? text.toLowerCase().indexOf(EMBED_END, embed.index) : -1;
  if (embed && embedEnd >= 0) {
    const code = text
      .slice(embed.index + embed[0].length, embedEnd)
      .replace(/&(lt|gt|quot|#39|amp);/g, (_, sign: string) => SIGNS[sign]!);
    const around = text.slice(0, embed.index) + text.slice(embedEnd + EMBED_END.length);
    return { code, name: '', around: around.replace(SCRIPT, '') };
  }
  const lines = text.split('\n');
  const start = lines.findIndex((line) => FENCE.test(line));
  const [, signs = '', language, name = ''] = FENCE.exec(lines[start] ?? '') ?? [];
  const isEnd = (line: string) =>
    line.trim().startsWith(signs) && !line.trim().replaceAll(signs[0]!, '');
  const end = signs ? lines.findIndex((line, index) => index > start && isEnd(line)) : -1;
  if (end < 0) return null;
  const code = lines.slice(start + 1, end).join('\n');
  const isDiagram =
    language?.toLowerCase() === 'mermaid' || (!language && beginningOfMermaid(code));
  const around = [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n');
  return isDiagram ? { code, name: name.trim(), around } : null;
}

/** What somebody means who was asked for code: what is between the signs around it, or all of it. */
export function mermaidCodeIn(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n');
  return withoutEmptyLines(takeOut(lines)?.code ?? lines);
}

/** The same for what was pasted without having been asked. Null unless it is certainly a diagram and nothing else. */
export function pastedMermaid(text: string): PastedDiagram | null {
  const lines = text.replace(/\r\n?/g, '\n');
  const taken = takeOut(lines);
  if (!taken)
    return isCertainlyMermaid(lines) ? { code: withoutEmptyLines(lines), name: '' } : null;
  const { code, name, around } = taken;
  return around.trim() || !code.trim() ? null : { code: withoutEmptyLines(code), name };
}
