-- Whether the drawing of a board is a mindmap. The list of boards says so without loading what is drawn, and an empty one takes
-- its place when it is lost. All drawings from before are free ones.
ALTER TABLE boards ADD COLUMN is_mindmap INTEGER NOT NULL DEFAULT 0;
