-- AIs that the user has connected, next to browsers and keys in "sessions" (kind "ai"), and what each of them may do. The version of the
-- app before this one does not know the column. So a key that may only read has the kind "reader", which that version refuses, instead
-- of letting it change something.
ALTER TABLE sessions ADD COLUMN permission TEXT NOT NULL DEFAULT 'before';  -- read, or write: read and change. "before" for a key that is
                                                                           -- older than this: it may also correct attempts from practice
ALTER TABLE sessions ADD COLUMN client_id TEXT;    -- how an AI names itself to the server; null for all others
ALTER TABLE sessions ADD COLUMN address TEXT;      -- where an AI is, for the user, such as "chatgpt.com"; null for all others

-- What an AI gets after the user has let it in, each for a while. Only hashes are stored.
CREATE TABLE ai_tokens (
  token_hash TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,              -- the AI; no reference, because disconnecting it must always work
  kind TEXT NOT NULL,                    -- code, access or refresh
  expires_at TEXT NOT NULL,
  used_at TEXT,                          -- when a code or a refresh token was exchanged for others
  request TEXT                           -- for a code: what the exchange has to repeat, as JSON
) STRICT, WITHOUT ROWID;
CREATE INDEX ai_tokens_by_session ON ai_tokens (session_id);
