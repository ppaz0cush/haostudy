-- What a concept is called as well: ["K8s"] for "Kubernetes". No other concept is called like that.
ALTER TABLE concepts ADD COLUMN other_names TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(other_names));
-- Most concepts have none, so looking for a name reads only these few, and a new concept costs no row more.
CREATE INDEX concepts_with_other_names ON concepts (workspace_id) WHERE other_names <> '[]';
