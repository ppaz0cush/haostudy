---
name: verify-app
description: Check a change to HaoStudy in a real browser. Use after changing anything the user can see or do, before claiming that it works.
---

# Verify the app in a browser

1. Start a development server that is not in use: `PORT=5191 npm run dev`. Never use port 5180 or `npm start`;
   they are the user's app and data. Vite allows one development server per folder; when it names a running one, use that.
2. Use the changed feature the way the user would, with a short script. Save it outside of the repository:

   ```js
   // node /tmp/look.mjs, run from the repository
   import { createRequire } from 'node:module';
   const { chromium } = createRequire(process.cwd() + '/package.json')('@playwright/test');
   const browser = await chromium.launch();
   const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
   page.on('console', (message) => message.type() === 'error' && console.log(message.text()));
   page.on('pageerror', (error) => console.log(error.stack));
   await page.goto('http://localhost:5191/boards/brd_redis-overview');
   await page.waitForSelector('.react-flow__node');
   await page.screenshot({ path: '/tmp/look.png' });
   await browser.close();
   ```

   For the light theme, add before `goto`:
   `await page.addInitScript(() => localStorage.setItem('haostudy:preferences', '{"state":{"theme":"light"},"version":1}'));`

3. **Open the screenshots and look at them.** Check alignment, clipped text, contrast, empty states, and the layout with the side panel
   open (append `?peek=concept:cpt_redis`).
4. Reload the page and check that the change is still there.
5. Run the scenarios of the area: `E2E_PORT=5191 npx playwright test --project=e2e <name>.spec`.
6. Turn what you just did by hand into a scenario in `tests/e2e`, unless one exists.

Useful addresses: `/knowledge?peek=concept:cpt_redis-cluster` (long document with image, table and code), `/explore/cpt_rate-limiting`,
`/topics/top_redis`, `/boards/brd_interview-big-picture` (100 nodes), `/settings/developer` (simulated failures).

Stop the server when you are done.
