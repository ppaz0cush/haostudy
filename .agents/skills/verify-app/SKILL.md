---
name: verify-app
description: Check a change to HaoStudy in a real browser. Use after changing anything the user can see or do, before claiming that it works.
---

# Verify the app in a browser

1. Start a development server that is not in use: `PORT=5191 npm run dev`. Never use port 5180 or `npm start` without `--data` and
   `--port`; they are the user's app and data. Vite allows one development server per folder; when it names a running one, use that.
2. Use the changed feature the way the user would, with a short script. Save it outside of the repository:

   ```js
   // node /tmp/look.mjs, run from the repository
   import { createRequire } from 'node:module';
   const { chromium } = createRequire(process.cwd() + '/package.json')('@playwright/test');
   const address = 'http://localhost:5191';
   const browser = await chromium.launch();
   const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
   page.on('console', (message) => message.type() === 'error' && console.log(message.text()));
   page.on('pageerror', (error) => console.log(error.stack));

   // Every run is a new browser. The first one chooses the password and the demo content, and later ones sign in.
   while (!(await fetch(address).catch(() => null))?.ok)
     await new Promise((next) => setTimeout(next, 500));
   await page.goto(address);
   await page.getByRole('textbox', { name: /password/i }).fill('only for development');
   await page.keyboard.press('Enter');
   const demo = page.getByRole('button', { name: /demo content/ });
   const knowledge = page.getByRole('link', { name: 'Knowledge', exact: true });
   await demo.or(knowledge).first().waitFor();
   if (await demo.isVisible()) await demo.click();
   await knowledge.waitFor({ timeout: 120_000 });

   await page.goto(`${address}/boards/brd_redis-overview`);
   await page.locator('.react-flow__node').first().waitFor();
   await page.screenshot({ path: '/tmp/look-dark.png' });
   await page.getByRole('button', { name: 'Use light theme' }).click();
   await page.screenshot({ path: '/tmp/look-light.png' });
   await page.getByRole('button', { name: 'Use dark theme' }).click();
   await browser.close();
   ```

   Before signing in, the console reports 401 and 404. That is right. When the password is refused, the data for development has
   another one: stop the server and delete `.wrangler/state` and `.wrangler/copies`, which hold data for development only. With copies from
   before a migration, the app refuses to start empty.

   "504 Outdated Optimize Dep" and an empty page mean that a library is imported for the first time. Start the server again.

3. **Open the screenshots and look at them.** Check alignment, clipped text, contrast, empty states, a window of 1,000 pixels, and the layout with
   the side panel open (append `?peek=concept:cpt_redis`), also at its smallest width.
4. **Use it the wrong way**, too. Type without a click into the field first, press Enter too early and Escape in the middle, write ordinary
   sentences with the characters that your feature reacts to, do it twice, and go back. A scenario of your own only does what you have thought
   of: "@" once created concepts that nobody wanted, and whoever began to type his answer skipped the question. All tests had passed.
5. Reload the page and check that the change is still there.
6. Run the scenarios of the area. [docs/testing.md](../../../docs/testing.md#what-to-run-after-a-change-and-where-a-test-belongs) says which.
7. Turn what you just did by hand into a scenario in `tests/e2e`, unless one exists.

Useful addresses: `/knowledge?peek=concept:cpt_redis-cluster` (long document with image, table and code), `/explore/cpt_rate-limiting`,
`/topics/top_redis`, `/boards/brd_interview-big-picture` (100 nodes), `/settings/developer` (simulated failures).

Stop the server when you are done.
