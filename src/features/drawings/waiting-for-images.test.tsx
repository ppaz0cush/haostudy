import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { StayWhile, useImages } from './waiting-for-images';

/** What a page with a canvas does. */
function Board() {
  const { isBusy, isHolding, letGo, noteBusy } = useImages();
  return (
    <>
      <button onClick={() => noteBusy(true)}>Paste</button>
      <button onClick={() => noteBusy(false)}>Arrive</button>
      <Link to="/questions">Questions</Link>
      <Link to="/board?peek=concept">Concept</Link>
      {isHolding && <StayWhile isBusy={isBusy} onDone={letGo} />}
    </>
  );
}

function openBoard() {
  const router = createMemoryRouter(
    [
      { path: '/board', element: <Board /> },
      { path: '/questions', element: <h1>All questions</h1> },
    ],
    { initialEntries: ['/board'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const press = (name: string) => userEvent.click(screen.getByText(name));

describe('leaving a drawing while a pasted image is on its way', () => {
  it('waits for the image', async () => {
    openBoard();
    await press('Paste');
    await press('Questions');
    expect(screen.queryByText('All questions')).toBeNull();
    await press('Arrive');
    expect(await screen.findByText('All questions')).toBeVisible();
  });

  it('is not forgotten when the image arrives in the same moment', async () => {
    openBoard();
    await press('Paste');
    act(() => {
      screen.getByText('Questions').click();
      screen.getByText('Arrive').click();
    });
    expect(await screen.findByText('All questions')).toBeVisible();
  });

  it('waits again after something was opened beside it', async () => {
    const router = openBoard();
    await press('Paste');
    await press('Concept');
    expect(router.state.location.search).toBe('');
    await press('Arrive');
    expect(router.state.location.search).toBe('?peek=concept');

    await press('Paste');
    await press('Questions');
    expect(screen.queryByText('All questions')).toBeNull();
    await press('Arrive');
    expect(await screen.findByText('All questions')).toBeVisible();
  });
});
