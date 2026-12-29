-- Titled areas behind the concepts of a board, and which of them a concept was put into (src/domain/queries/frames.ts).
-- Nothing checks here whether the board or the workspace exists, or the frame that a node names: the version of the app before
-- this one does not know frames, and could not delete a board or a workspace that has some otherwise. What is left over from that
-- means nothing.
CREATE TABLE board_frames (
  workspace_id TEXT NOT NULL,
  id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  title TEXT NOT NULL,
  color TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX board_frames_by_board ON board_frames (board_id);

ALTER TABLE board_nodes ADD COLUMN frame_id TEXT;
-- Only of those that are in a frame, so that moving any other costs no more than before.
CREATE INDEX board_nodes_by_frame ON board_nodes (frame_id) WHERE frame_id IS NOT NULL;
