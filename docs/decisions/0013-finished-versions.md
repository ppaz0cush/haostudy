# 0013 Finished versions next to the data

**Context.** The user starts the app in the same folder in which agents change it. `npm start` built whatever was there at that moment, and applied
its migrations to the only copy of his knowledge. Two agents have already had a "version 2" of the database at the same time.

**Decision.**

- _A version is finished when it is committed on `main`._ The checks run before every commit, and Git can say exactly what belongs to it.
- _It gets a folder of its own next to the data:_ a clone of the project at that commit, its libraries, and the app that is built from both. The
  tools find migrations, configuration and libraries relative to themselves, so all of them are right without further work.
- _It proves itself before it is used:_ the whole start, with the migrations, against a copy of the databases. Whatever can fail does so there. Images are not
  copied, because the start does not read them.
- _Libraries come from npm's store on this computer_ (`npm ci --offline`, 20 seconds), or from the version before when nothing has changed (hard links, one
  second and no space). Never from the project, where an agent may be replacing them.
- _The data is only opened by such a version,_ also for commands such as `restore`. The folder of the project prepares it and calls it, with nothing but
  Node, so that a broken `node_modules` does not keep the user from his notes.
- _The user decides when._ A start never updates. The running app offers what is new, prepares it beside itself after a click, and ends. The program that
  `npm start` has left waiting then starts the new version. A server that exchanges itself would have to keep old and new code apart in one process.
- _The version before stays responsible until the new one answers._ `in-use.json` names both until then, and the databases are copied while nobody
  writes. Whoever starts next can therefore finish or undo the change, also after a power failure.
- _Going back takes the present data along,_ so it is only offered when both versions store the same. Otherwise the older one would drop what it does not
  know.

**Considered**

- _Refusing to start while somebody is working:_ then an agent decides when the user can learn.
- _`git worktree`:_ it leaves traces in the user's project, and `git worktree prune` or a deleted project would take the running app with it.
- _Copying `node_modules` of the project:_ fast, but nobody knows what is in it.
- _Updating at every start:_ then the user meets a new version when he wants to learn, and not when he has a minute for it.
- _A question before updating or going back:_ both can be undone with one click.
- _A container, or a package with an installer:_ more to maintain than the problem is worth, for one user on one computer.

**Consequences.** Versions take 1 GB, once. The first start takes a minute and a half, an update about half a minute, with a few seconds in which nothing
is saved. `start`, the layout of a version and the answer at `/computer` are an interface between versions now, and may only grow ([tools/README.md](../../tools/README.md#finished-versions)).
