import { deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { isMermaidLink, mermaidAddress, readMermaidLink } from './address';

const CODE = 'sequenceDiagram\n    Tú->>API: Chào 👋 “hỏi”';
const inLink = (diagram: unknown): Buffer => Buffer.from(JSON.stringify(diagram));
const packed = (diagram: unknown): string => deflateSync(inLink(diagram)).toString('base64url');

describe('the address of a diagram', () => {
  // The second one is longer than one part of what zlib writes.
  it.each([[CODE], [`${CODE}\n${'    A->>B: again\n'.repeat(9000)}`]])(
    'has what mermaid.live reads',
    async (code) => {
      const address = mermaidAddress(code, 'dark');
      const [website, data] = address.split('#pako:');
      expect(website).toBe('https://mermaid.live/view');
      expect(JSON.parse(inflateSync(Buffer.from(data!, 'base64url')).toString())).toEqual({
        code,
        mermaid: '{"theme":"dark"}',
        autoSync: true,
        updateDiagram: true,
        panZoom: true,
      });
      expect(await readMermaidLink(address)).toBe(code);
    },
  );

  it('has the repaired code', async () => {
    const address = mermaidAddress('flowchart TD\n    A[a (b)] --> end', 'light');
    expect(await readMermaidLink(address)).toBe('flowchart TD\n    A["a (b)"] --> End');
  });
});

describe('a link of mermaid.live', () => {
  it.each([
    [`https://mermaid.live/edit#pako:${packed({ code: CODE })}`],
    [`  https://mermaid.live/view#pako:${packed({ code: CODE, mermaid: '{}' })}\n`],
    [`https://mermaid.live/embed?theme=dark#pako:${packed({ code: CODE })}`],
    [`https://mermaid.live/edit#base64:${inLink({ code: CODE }).toString('base64')}`],
  ])('gives its code: %s', async (link) => {
    expect(isMermaidLink(link)).toBe(true);
    expect(await readMermaidLink(link)).toBe(CODE);
  });

  it.each([
    ['cut off', `https://mermaid.live/edit#pako:${packed({ code: CODE }).slice(0, -20)}`],
    ['without code', `https://mermaid.live/edit#pako:${packed({ code: '  ' })}`],
    ['not packed', 'https://mermaid.live/edit#pako:hello'],
  ])('that is %s gives nothing', async (_, link) => {
    expect(isMermaidLink(link)).toBe(true);
    expect(await readMermaidLink(link)).toBeNull();
  });

  it.each([
    ['https://mermaid.live/edit'],
    ['https://example.com/?to=https://mermaid.live/edit#pako:abc'],
    ['see https://mermaid.live/edit#pako:abc'],
  ])('is not: %s', (text) => {
    expect(isMermaidLink(text)).toBe(false);
  });
});
