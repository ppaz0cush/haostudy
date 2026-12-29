# 0001 All metadata in memory, saving in the background

_Since 2026-12-25 a server keeps the data instead of the browser: [0010](0010-server.md). What it says about memory, saving in the background, merging and undo still holds._

**Context.** The app has to react within a frame, keep working when saving fails, and later move from the browser's
storage to a server. A personal workspace has thousands of small records and hundreds of documents.

**Decision.** Load all metadata at the start and keep it in one store. Changes are domain operations that run in a
transaction, apply immediately, and are saved afterwards in coalesced atomic batches through a `DataGateway`. Documents
and files load on demand. Undo works on recorded field changes instead of being programmed per action.

**Considered**

- _TanStack Query with per-entity requests:_ made for server state. Filters across everything, graph traversal and undo
  would need the complete data in memory anyway, and its cache would be a second store.
- _Reading from IndexedDB with live queries (Dexie):_ every filter becomes asynchronous, and components would depend on
  the storage library.
- _CRDTs (Yjs, Automerge):_ solve simultaneous editing by several people, which is not a requirement. Merging by field
  and by document block covers several tabs. Can be added for documents alone if collaboration ever matters.

**Consequences.** Everything is synchronous and simple for features. The start loads all metadata, which takes well under
a second today and is fine up to tens of thousands of records. The journal in localStorage cannot hold images, so the
browser asks before leaving while an image is unsaved.

**Lessons.** The first version merged changes when a message from another tab arrived. A review showed several
sequences in which two tabs could overwrite each other between message and write. Merging therefore happens inside the
write transaction, and messages only refresh what is shown. A second review found that waiting a fixed time for
other tabs, and comparing timestamps to recognize a version, both fail in rare cases. Use locks and fingerprints. A computer
whose clock jumped back by ten seconds then showed that deleted records could return: the time decided, although nobody
else had changed them.
