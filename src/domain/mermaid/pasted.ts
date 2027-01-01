import { beginningOfMermaid, isCertainlyMermaid } from './kinds';

const FENCE = /^[ \t]*(`{3,}|~{3,})[ \t]*(\w*)[ \t]*([^\n]*)\n([\s\S]*?)\n[ \t]*\1[`~]*[ \t]*$/m;
const EMBED = /<mermaid-embed\b[^>]*>([\s\S]*?)<\/mermaid-embed>/i;
const SCRIPT = /<script\b[^>]*>[\s\S]*?<\/script>/gi;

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
  if (embed) {
    const code = embed[1]!.replace(/&(lt|gt|quot|#39|amp);/g, (_, sign: string) => SIGNS[sign]!);
    return { code, name: '', around: text.replace(embed[0], '').replace(SCRIPT, '') };
  }
  const fence = FENCE.exec(text);
  const [whole = '', , language, name = '', code = ''] = fence ?? [];
  const isDiagram =
    language?.toLowerCase() === 'mermaid' || (!language && beginningOfMermaid(code));
  return fence && isDiagram ? { code, name: name.trim(), around: text.replace(whole, '') } : null;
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
