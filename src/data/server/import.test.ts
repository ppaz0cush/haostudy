import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkspaceSnapshot } from '@/contract';
import { generateMockWorkspace } from '@/mock-data/generate';
import { connect, runSql } from '../testing-server';
import { openTab, resetBrowser } from '../testing-tabs';

beforeEach(resetBrowser);

it('an import asks for less at once when the server cannot manage it', async () => {
  const { createConnection, createServerGateway } = await openTab();
  const { ServerFailureError } = await import('../gateway/types');
  const failed: number[] = [];
  const connection = connect((options) => {
    const { send, ...others } = createConnection(options);
    return {
      ...others,
      send: (method, path, body) => {
        const { records } = (body ?? {}) as { records?: object[] };
        if (!records || records.length <= 60) return send(method, path, body);
        failed.push(records.length);
        return Promise.reject(new ServerFailureError('Worker exceeded resource limits'));
      },
    };
  });
  const snapshot = generateMockWorkspace();
  const gateway = createServerGateway(connection);
  await gateway.replaceAll(snapshot);
  expect(Math.max(...failed)).toBe(250);
  const { collections, documents } = await gateway.exportAll();
  expect(collections.questions).toHaveLength(snapshot.collections.questions.length);
  expect(collections.relationships).toHaveLength(snapshot.collections.relationships.length);
  expect(documents).toHaveLength(snapshot.documents.length);
});

describe('an import that was interrupted', () => {
  const NOW = Date.parse('2026-12-01T12:00:00.000Z');
  const source = 'backup:2026-12-01T12:00:00.000Z';
  const image = (index: number) => ({
    id: `att_${index}`,
    name: `${index}.png`,
    mimeType: 'image/png',
    size: String(index).length,
    blob: new Blob([String(index)], { type: 'image/png' }),
    createdAt: '2026-11-01T12:00:00.000Z',
  });
  const complete = generateMockWorkspace(NOW);
  /** A copy every time, as if the user had chosen the file again. Arranging the boards anew would take most of the time. */
  const backup = (): WorkspaceSnapshot => ({
    ...structuredClone(complete),
    attachments: Array.from({ length: 6 }, (_, index) => image(index)),
  });

  type Answer = Response | Promise<Response> | null;
  interface Sent {
    /** What is asked for: `files`, `records`, `lists`, `reading`, `activate` and others. */
    step: string;
    ids: string[];
  }
  /** A tab, all it sends, and what happens to it on the way. */
  async function openImporter(interrupt: (sent: Sent) => Answer = () => null) {
    const { createConnection, createServerGateway, ...tab } = await openTab();
    const requests: Sent[] = [];
    const connection = connect((options) => {
      const { fetch: request } = options as { fetch: typeof fetch };
      return createConnection({
        ...options,
        fetch: async (url, init) => {
          const { pathname } = new URL(url as string);
          const { part, records = [] } = pathname.endsWith('/import')
            ? (JSON.parse(init!.body as string) as { part: string; records: { id: string }[] })
            : {};
          const step =
            part ??
            /files|activate|reading|workspaces$/.exec(pathname.replace('records', 'reading'))?.[0];
          const sent = { step: `${step}`, ids: records.map(({ id }) => id) };
          const answer = await interrupt(sent);
          if (answer) return answer;
          requests.push(sent);
          return request(url, init);
        },
      });
    });
    const idsOf = (step: string) =>
      requests.filter((sent) => sent.step === step).flatMap(({ ids }) => ids);
    return { ...tab, gateway: createServerGateway(connection), requests, idsOf };
  }

  const TODAY = 'Today’s amount is used up. It starts again at midnight UTC';
  const refuse = (code = 'quota', message = TODAY) =>
    Response.json({ error: { code, message } }, { status: 503 });
  /** The daily limit is reached at the given request of a step, and everything after it is refused as well. */
  const limitAt = (step: string, number: number) => {
    let left = number;
    let isReached = false;
    return (sent: Sent) => {
      if (sent.step === step && left-- === 0) isReached = true;
      return isReached ? refuse() : null;
    };
  };

  const statuses = async () =>
    (await runSql('SELECT status, source FROM workspaces ORDER BY created_at, status')).flatMap(
      ({ status, source: from }) =>
        /draft|wiki|tech|life/.test(String(status)) ? [] : [`${String(status)} ${String(from)}`],
    );

  async function expectStored(
    gateway: Awaited<ReturnType<typeof openImporter>>['gateway'],
    { collections, documents, attachments }: WorkspaceSnapshot,
  ) {
    const stored = await gateway.exportAll();
    const sorted = (records: readonly { id: string }[]) =>
      records.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    for (const [name, records] of Object.entries(collections)) {
      const found = stored.collections[name as keyof typeof collections];
      // The board has positions of -0, which are 0 on the way.
      expect(sorted(found)).toEqual(JSON.parse(JSON.stringify(sorted(records))));
    }
    expect(sorted(stored.documents)).toEqual(sorted(documents));
    expect(stored.attachments.map(({ id }) => id)).toEqual(attachments.map(({ id }) => id));
  }

  it.each([
    ['at the files', 'files', 3, 0],
    ['at the records', 'records', 20, 20],
    ['at the lists', 'lists', 2, 60],
    ['when it reads everything back', 'reading', 20, 99],
    ['before the last step', 'activate', 0, 99],
  ])('by the daily limit %s goes on there', async (_, step, number, percent) => {
    const before = await statuses();
    const first = await openImporter(limitAt(step, number));
    const error = await first.gateway.replaceAll(backup(), { source }).catch(String);
    const [, stored] = /(\d+)% of it is stored/.exec(error) ?? [];
    expect(Number(stored)).toBeGreaterThanOrEqual(percent);
    expect(error).toMatch(/midnight UTC\. .* Do the same again then, and it goes on from there$/);
    expect((await statuses()).filter((status) => !status.startsWith('importing'))).toEqual(before);

    const next = await openImporter();
    await next.gateway.replaceAll(backup(), { source });
    await expectStored(next.gateway, backup());
    expect(await statuses()).toEqual(['kept null', `current ${source}`]);
    // Nothing is stored twice, because every row counts.
    for (const part of ['records', 'lists']) {
      const sent = [...first.idsOf(part), ...next.idsOf(part)];
      expect(sent).toHaveLength(new Set(sent).size);
    }
  });

  it('by the daily limit again and again gets further every day', async () => {
    const percents: number[] = [];
    for (let isStored = false; !isStored;) {
      const { gateway } = await openImporter(limitAt('records', 9));
      isStored = await gateway.replaceAll(backup(), { source }).then(
        () => true,
        (error: Error) => {
          percents.push(Number(/(\d+)%/.exec(error.message)?.[1]));
          return false;
        },
      );
    }
    expect(percents.length).toBeGreaterThan(1);
    expect(percents).toEqual([...new Set(percents)].toSorted((a, b) => a - b));
    await expectStored((await openImporter()).gateway, backup());
  });

  it('says on the same day what is stored, and that it goes on tomorrow', async () => {
    const first = await openImporter(limitAt('records', 7));
    const message = await first.gateway.replaceAll(backup(), { source }).catch(String);
    const again = await openImporter(limitAt('records', 0));
    expect(await again.gateway.replaceAll(backup(), { source }).catch(String)).toBe(message);
    const other = await openImporter(limitAt('workspaces', 0));
    await expect(other.gateway.replaceAll(backup(), { source: 'backup:other' })).rejects.toThrow(
      /midnight UTC$/,
    );
  });

  it('because the page was closed goes on there', async () => {
    let sent = 0;
    const closed = await openImporter(({ step }) =>
      step !== 'records' || ++sent <= 12 ? null : new Promise(() => {}),
    );
    void closed.gateway.replaceAll(backup(), { source });
    await expect.poll(() => sent, { timeout: 10_000 }).toBeGreaterThan(12);
    const next = await openImporter();
    await next.gateway.replaceAll(backup(), { source });
    await expectStored(next.gateway, backup());
    expect(closed.idsOf('records').length).toBeGreaterThan(500);
    expect(next.idsOf('records')).not.toContain(closed.idsOf('records')[0]);
    expect(await statuses()).toEqual(['kept null', `current ${source}`]);
  });

  it('does not send the images again that are stored', async () => {
    const first = await openImporter(limitAt('records', 3));
    await first.gateway.replaceAll(backup(), { source }).catch(() => {});
    const next = await openImporter();
    await next.gateway.replaceAll(backup(), { source });
    expect(next.requests.filter(({ step }) => step === 'files')).toEqual([]);
  });

  it('is left alone while another backup is imported, and goes on later', async () => {
    const first = await openImporter(limitAt('records', 7));
    await first.gateway.replaceAll(backup(), { source }).catch(() => {});
    const other = { ...backup(), attachments: [], documents: [] };
    other.collections = first.emptySnapshot({
      topics: [{ ...backup().collections.topics[0]!, fundamentalConceptIds: [] }],
    }).collections;
    const between = await openImporter();
    await between.gateway.replaceAll(other, { source: 'backup:other' });
    await expectStored(between.gateway, other);

    const next = await openImporter();
    await next.gateway.replaceAll(backup(), { source });
    await expectStored(next.gateway, backup());
    expect(next.idsOf('records')).not.toContain(first.idsOf('records')[0]);
    expect((await statuses()).toSorted()).toEqual([
      `current ${source}`,
      'kept backup:other',
      'kept null',
    ]);
  });

  it('by a full database leaves nothing behind that would take up its space', async () => {
    const { gateway } = await openImporter(({ step }) =>
      step === 'lists' ? refuse('storage_full', 'The database is full') : null,
    );
    await expect(gateway.replaceAll(backup(), { source })).rejects.toThrow('The database is full');
    expect(await statuses()).toEqual(['current null']);
  });

  it('starts anew when the content has changed in the meantime', async () => {
    const first = await openImporter(limitAt('records', 7));
    await first.gateway.replaceAll(backup(), { source }).catch(() => {});
    const changed = backup();
    changed.collections.topics = changed.collections.topics.map((topic) => ({
      ...topic,
      name: `${topic.name} (new)`,
    }));
    changed.collections.savedViews = [];
    const next = await openImporter();
    await next.gateway.replaceAll(changed, { source });
    await expectStored(next.gateway, changed);
    expect(next.idsOf('records')).toContain(first.idsOf('records')[0]);
  });

  it('starts anew when what is stored turned out to be different', async () => {
    const first = await openImporter(limitAt('activate', 0));
    await first.gateway.replaceAll(backup(), { source }).catch(() => {});
    await runSql(
      "UPDATE topics SET name = 'Damaged' WHERE id = ?1",
      backup().collections.topics[0]!.id,
    );
    const second = await openImporter();
    await expect(second.gateway.replaceAll(backup(), { source })).rejects.toThrow(
      /did not store everything as it is: 1 of \d+ topics/,
    );
    const third = await openImporter();
    await third.gateway.replaceAll(backup(), { source });
    await expectStored(third.gateway, backup());
  });

  it('can be started in two tabs at once', async () => {
    const [a, b] = [await openImporter(), await openImporter()];
    const ids = await Promise.all(
      [a, b].map(({ gateway }) => gateway.replaceAll(backup(), { source })),
    );
    expect(ids[0]).toBe(ids[1]);
    await expectStored(a.gateway, backup());
    expect(await statuses()).toEqual(['kept null', `current ${source}`]);
  });

  it.each(['records', 'lists', 'reading', 'activate'])(
    'changes nothing any more when another tab was faster, at the step %s',
    async (step) => {
      let goOn = () => {};
      const gate = new Promise<null>((resolve) => (goOn = () => resolve(null)));
      let isWaiting = false;
      const slow = await openImporter((sent) => {
        if (sent.step !== step) return null;
        // Reading also happens at the beginning. It is about the end.
        if (step === 'reading' && slow.idsOf('lists').length === 0) return null;
        isWaiting = true;
        return gate as unknown as Promise<Response>;
      });
      const importing = slow.gateway.replaceAll(backup(), { source });
      await expect.poll(() => isWaiting, { timeout: 10_000 }).toBe(true);
      const fast = await openImporter();
      const id = await fast.gateway.replaceAll(backup(), { source });
      const topic = backup().collections.topics[0]!;
      await runSql('UPDATE topics SET name = ?1 WHERE id = ?2', 'Edited since', topic.id);
      goOn();
      expect(await importing).toBe(id);
      const { collections } = await fast.gateway.exportAll();
      expect(collections.topics.find(({ id: found }) => found === topic.id)?.name).toBe(
        'Edited since',
      );
      expect(await statuses()).toEqual(['kept null', `current ${source}`]);
    },
  );
});
