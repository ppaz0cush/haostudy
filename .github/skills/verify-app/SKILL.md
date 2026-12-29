---
name: verify-app
description: Check a change to HaoStudy in a real browser. Use after changing anything the user can see or do, before claiming that it works.
---

# Verify the app in a browser

1. `npm run dev` says at which address. Never use another one: 5180 belongs to the user, the others to other agents.
2. `docs/testing.md`, "Looking at the app", has a script to begin with, good places in the demo content, and what has to look right.
3. **Open the screenshots and look at them.** Then use what is new the wrong way, and reload.
4. Run the scenarios of the area ("Which tests belong to what"), and turn what you did by hand into one, unless it exists.

Stop the server when you are done.
