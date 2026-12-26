import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useComputer, type ComputerStatus } from '@/data';
import { BUILD } from '@/shared/config/build-info';
import { UpdateNotice } from './UpdateNotice';
import { UpdateSettings } from './UpdateSettings';

type Version = NonNullable<ComputerStatus['version']>;

const NEWEST: NonNullable<Version['newest']> = {
  commit: 'b',
  news: [
    { kind: 'fix', text: 'a note stays open' },
    { kind: 'feat', text: 'cards can be arranged' },
  ],
  isDeclined: false,
};
const statusWith = (version: Partial<Version>): ComputerStatus => ({
  backup: { last: null, problem: null, second: null },
  version: {
    current: `${BUILD.commit}0000`,
    newest: NEWEST,
    before: null,
    isChanging: false,
    problem: null,
    ...version,
  },
});
const says = (version: Partial<Version>) =>
  act(() => useComputer.setState({ status: statusWith(version) }));

beforeEach(() => useComputer.setState({ status: null }));
afterEach(() => vi.unstubAllGlobals());

describe('the notice of a new version', () => {
  const notice = () => (screen.queryByRole('link') ?? screen.queryByRole('button'))?.textContent;

  it('stays away when nothing in it is for the user, or when he has gone back from it', () => {
    render(<UpdateNotice />, { wrapper: MemoryRouter });
    says({});
    expect(notice()).toBe('New version');
    says({ newest: { ...NEWEST, news: [] } });
    expect(notice()).toBeUndefined();
    says({ newest: { ...NEWEST, isDeclined: true } });
    expect(notice()).toBeUndefined();
    says({ newest: null, current: 'another' });
    expect(notice()).toBe('Reload for the new version');
  });
});

describe('the settings for updates', () => {
  it('say what is new, and go on by themselves until the other version answers', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    const answers = [
      statusWith({ isChanging: true }),
      null,
      statusWith({ newest: null, current: 'another' }),
    ];
    const asked = vi.fn();
    vi.stubGlobal('fetch', async (path: string, { method }: RequestInit) => {
      asked(method, path);
      const answer = answers.shift();
      if (!answer) throw new TypeError('Failed to fetch');
      return Response.json(answer);
    });
    render(<UpdateSettings />, { wrapper: MemoryRouter });
    says({});
    const listed = (name: string) =>
      within(screen.getByRole('region', { name })).getByRole('listitem').textContent;
    expect([listed('New'), listed('Fixed')]).toEqual([
      'Cards can be arranged',
      'A note stays open',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Update' }));
    expect(screen.getByText('Changing the version…')).toBeVisible();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce(), { timeout: 10_000 });
    expect(asked.mock.calls).toEqual([
      ['POST', '/computer/update'],
      ['GET', '/computer'],
      ['GET', '/computer'],
    ]);
  });

  it('offer the way back only where it is safe', () => {
    render(<UpdateSettings />, { wrapper: MemoryRouter });
    const before = { committedAt: '2026-12-26T12:37:13+07:00', isCompatible: true };
    says({ before });
    expect(screen.getByRole('button', { name: 'Go back' })).toBeVisible();
    says({ before: { ...before, isCompatible: false } });
    expect(screen.queryByRole('button', { name: 'Go back' })).toBeNull();
    expect(screen.getByText(/An agent can, without losing anything/)).toBeVisible();
  });
});
