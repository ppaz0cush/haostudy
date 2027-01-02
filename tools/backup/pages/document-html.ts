import {
  CALLOUT_BLOCK,
  COLUMN_LIST,
  MERMAID_BLOCK,
  calloutKind,
  cellContent,
  columnsOf,
  groupByNote,
  readNote,
  DRAWING_BLOCK,
  inlineToText,
  isFoldable,
  isTable,
  withFittingColumns,
  type DocBlock,
  type DocInline,
  type DocTable,
} from '@/domain';
import type { Addresses } from './page.ts';

type Props = Readonly<Record<string, string | number | boolean | undefined>>;

const ESCAPED: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** The browser would leave out the character with the number zero without a trace. */
export const escapeHtml = (text: string): string =>
  text.replaceAll(/[&<>"]/g, (character) => ESCAPED[character]!).replaceAll('\0', '\uFFFD');

export const link = (address: string | null, original: string, content: string): string =>
  address
    ? `<a href="${escapeHtml(address)}">${content}</a>`
    : `<span class="no-link" title="${escapeHtml(original)}">${content}</span>`;

/** The same structure as DocumentReader in the app, for a browser without the app. */
export function blocksToHtml(blocks: readonly DocBlock[], addresses: Addresses): string {
  return writeBlocks(withFittingColumns(blocks));

  function writeBlocks(list: readonly DocBlock[]): string {
    const result: string[] = [];
    for (let index = 0; index < list.length; index++) {
      const block = list[index]!;
      const tag = LISTS[block.type];
      if (!tag) {
        result.push(writeBlock(block));
        continue;
      }
      // Neighboring items of the same kind form one list.
      const items = [block];
      while (list[index + 1]?.type === block.type) items.push(list[++index]!);
      const start = Number(block.props.start);
      const from = tag === 'ol' && Number.isInteger(start) ? ` start="${start}"` : '';
      result.push(
        `<${tag} class="${block.type}"${from}>${items.map(writeItem).join('\n')}</${tag}>`,
      );
    }
    return result.join('\n');
  }

  function writeItem({ type, props, content, children }: DocBlock): string {
    const mark =
      type === 'checkListItem'
        ? `<input type="checkbox" disabled${props.checked ? ' checked' : ''}> `
        : '';
    return `<li${look(props)}><div>${mark}${writeContent(content)}${writeNote(props)}</div>${writeBlocks(children)}</li>`;
  }

  function writeBlock(block: DocBlock): string {
    if (block.type === CALLOUT_BLOCK) return writeCallout(block);
    if (block.type === COLUMN_LIST) return writeColumns(block);
    const own = writeOwn(block);
    if (isFoldable(block)) return writeFoldable(block, own);
    if (block.children.length === 0) return own;
    return `<div>${own}<div class="nested">${writeBlocks(block.children)}</div></div>`;
  }

  /** Below each other where there is no room, as on a phone. */
  function writeColumns({ children }: DocBlock): string {
    const columns = children.map((column) => {
      const width = Number(column.props.width) || 1;
      return `<div style="flex-grow:${width}">${writeBlocks(column.children)}</div>`;
    });
    return `<div class="columns">${columns.join('\n')}</div>`;
  }

  /** Says its kind in a word, because nothing here has an icon and paper may have no color. */
  function writeCallout({ props, content, children }: DocBlock): string {
    const kind = calloutKind(props);
    const own = `<p>${writeContent(content)}${writeNote(props)}</p>`;
    return `<aside class="callout is-${kind}"><p class="kind">${kind}</p>${own}${writeBlocks(children)}</aside>`;
  }

  /** Open, so that nobody misses what is in it, on paper or when searching in the page. */
  function writeFoldable({ children }: DocBlock, title: string): string {
    return `<details open><summary>${title}</summary><div class="nested">${writeBlocks(children)}</div></details>`;
  }

  function writeOwn(block: DocBlock): string {
    return writeWords(block) + writeNote(block.props);
  }

  function writeWords({ type, props, content }: DocBlock): string {
    switch (type) {
      case 'paragraph':
        return `<p${look(props)}>${writeContent(content)}</p>`;
      case 'heading': {
        const tag = `h${Math.min(6, Math.max(1, Number(props.level) || 1) + 1)}`;
        return `<${tag}${look(props)}>${writeContent(content)}</${tag}>`;
      }
      case 'toggleListItem':
        return `<span${look(props)}>${writeContent(content)}</span>`;
      case 'quote':
        return `<blockquote${look(props)}>${writeContent(content)}</blockquote>`;
      case 'table':
        return writeContent(content);
      case 'codeBlock': {
        const code = isTable(content) ? '' : inlineToText(content ?? []);
        const language = String(props.language ?? 'text');
        const name = language === 'text' ? '' : `<figcaption>${escapeHtml(language)}</figcaption>`;
        return `<figure class="code">${name}<pre><code>${escapeHtml(code)}</code></pre></figure>`;
      }
      case MERMAID_BLOCK: {
        const name = ['Mermaid', props.name].filter(Boolean).join(' · ');
        return `<figure class="code"><figcaption>${escapeHtml(name)}</figcaption><pre><code>${escapeHtml(String(props.code ?? ''))}</code></pre></figure>`;
      }
      case 'divider':
        return '<hr>';
      case 'image':
      case 'video':
      case 'audio':
      case 'file':
        return figure(writeFile(type, props), props);
      case DRAWING_BLOCK: {
        const { picture, text, notes } = addresses.drawing(String(props.drawingId ?? ''));
        const missing = `<p class="note">This drawing has no picture. Its text:</p><p>${escapeHtml(text)}</p>`;
        const caption = escapeHtml(String(props.caption || 'Drawing'));
        const shown = picture
          ? `<img class="drawing" src="${picture}" alt="${caption}"${widthOf(props.width)}>`
          : missing;
        const list = notes.map(
          ({ on, note }) => `<li>${escapeHtml(on)}${writeNote({ note })}</li>`,
        );
        return figure(shown, props) + (list.length > 0 ? `<ul>${list.join('\n')}</ul>` : '');
      }
      case 'question': {
        const href = String(props.href ?? '');
        return `<p>${link(addresses.resolve(href), href, escapeHtml(addresses.title(href)))}</p>`;
      }
      default:
        return `<div class="unknown"><p class="note">“${escapeHtml(type)}” is not known to the version that made this page</p><div>${writeContent(content)}</div>${
          props.caption ? `<p>${escapeHtml(String(props.caption))}</p>` : ''
        }</div>`;
    }
  }

  function writeFile(kind: string, props: Props): string {
    const url = String(props.url ?? '');
    if (!url) return '';
    const address = addresses.resolve(url);
    const name = escapeHtml(String(props.name || props.caption || url));
    if (!address) return `<p class="note">${name} is not part of this backup</p>`;
    const source = `src="${escapeHtml(address)}"`;
    switch (kind) {
      case 'image':
        return `<img ${source} alt="${name}"${widthOf(props.previewWidth)}>`;
      case 'video':
        return `<video ${source} controls${widthOf(props.previewWidth)}></video>${link(address, url, name)}`;
      case 'audio':
        return `<audio ${source} controls></audio>${link(address, url, name)}`;
      default:
        return link(address, url, name);
    }
  }

  function writeContent(content: DocBlock['content']): string {
    if (isTable(content)) return writeTable(content);
    return groupByNote(content ?? [])
      .map(({ note, content: items }) => {
        const words = items.map(writeInline).join('');
        return note ? `<span class="noted">${words}</span>${writeNote({ note })}` : words;
      })
      .join('');
  }

  /** Behind what it is on, because nothing can be hovered over on paper. */
  function writeNote({ note }: Props): string {
    if (!note) return '';
    const lines = readNote(String(note)).map(({ kind, number, content }) => {
      const sign = { text: '', bullet: '• ', number: `${number}. ` }[kind];
      return sign + content.map(writeInline).join('');
    });
    return ` <span class="note-text">(${lines.join('<br>')})</span>`;
  }

  function writeInline(item: DocInline): string {
    if (item.type === 'link') {
      const words = item.content.every(({ styles }) => styles.note === item.content[0]?.styles.note)
        ? item.content.map(writeInline).join('')
        : writeContent(item.content);
      return link(addresses.resolve(item.href), item.href, words);
    }
    if (item.type !== 'text') {
      // Written by a newer version of the app.
      const { type, content } = item as { type: string; content?: DocInline[] };
      return `<span class="note">“${escapeHtml(type)}”</span> ${(content ?? []).map(writeInline).join('')}`;
    }
    const { text, styles } = item;
    let result = escapeHtml(text);
    if (styles.code) result = `<code>${result}</code>`;
    if (styles.bold) result = `<strong>${result}</strong>`;
    if (styles.italic) result = `<em>${result}</em>`;
    if (styles.underline) result = `<u>${result}</u>`;
    if (styles.strike) result = `<s>${result}</s>`;
    const colors = look(styles);
    return colors ? `<span${colors}>${result}</span>` : result;
  }

  function writeTable(table: DocTable): string {
    const { rows, columnWidths = [], headerRows = 0, headerCols = 0 } = table;
    const begins = columnsOf(table);
    const columns = columnWidths.map(
      (width) => `<col${width ? ` style="width:${Math.round(width)}px"` : ''}>`,
    );
    const lines = rows.map(({ cells }, row) => {
      const written = cells.map((cell, index) => {
        const props: Props = Array.isArray(cell) ? {} : (cell.props ?? {});
        const tag = row < headerRows || begins[row]![index]! < headerCols ? 'th' : 'td';
        const span = (['colspan', 'rowspan'] as const)
          .filter((name) => Number(props[name]) > 1)
          .map((name) => ` ${name}="${Number(props[name])}"`)
          .join('');
        return `<${tag}${span}${look(props)}>${writeContent(cellContent(cell))}</${tag}>`;
      });
      return `<tr>${written.join('')}</tr>`;
    });
    return `<div class="table"><table><colgroup>${columns.join('')}</colgroup><tbody>${lines.join('\n')}</tbody></table></div>`;
  }
}

const LISTS: Record<string, 'ul' | 'ol'> = {
  bulletListItem: 'ul',
  checkListItem: 'ul',
  numberedListItem: 'ol',
};

/** Colors and alignment. Names that nobody knows have no effect, and nothing else gets into the page through them. */
function look({ textColor, backgroundColor, textAlignment }: Props): string {
  const isName = (value: unknown) =>
    typeof value === 'string' && /^\w+$/.test(value) && value !== 'default';
  const rules = [
    ...(isName(textColor) ? [`color:var(--text-${textColor})`] : []),
    ...(isName(backgroundColor) ? [`background:var(--mark-${backgroundColor})`] : []),
    ...(isName(textAlignment) && textAlignment !== 'left' ? [`text-align:${textAlignment}`] : []),
  ];
  return rules.length > 0 ? ` style="${rules.join(';')}"` : '';
}

const widthOf = (width: Props[string]): string =>
  typeof width === 'number' && width > 0 ? ` width="${Math.round(width)}"` : '';

const figure = (content: string, props: Props): string =>
  `<figure${look(props)}>${content}${
    props.caption ? `<figcaption>${escapeHtml(String(props.caption))}</figcaption>` : ''
  }</figure>`;
