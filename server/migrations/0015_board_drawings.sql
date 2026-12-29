-- What makes a board a drawing instead of a graph of concepts: the drawing that it shows, at most one. The database refuses
-- to delete a drawing as long as it is here, also when a version of the app before this one asks for it, which does not know
-- that the drawing belongs to something. As in 0007_subpages.sql, nothing checks here whether the board exists.
CREATE TABLE board_drawings (
  workspace_id TEXT NOT NULL,
  board_id TEXT NOT NULL,
  drawing_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (workspace_id, board_id, drawing_id),
  FOREIGN KEY (workspace_id, drawing_id) REFERENCES drawings (workspace_id, id)
) STRICT, WITHOUT ROWID;
CREATE INDEX board_drawings_by_drawing ON board_drawings (drawing_id);
