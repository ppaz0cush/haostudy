/** For somebody who finds the archive in ten years. */
export const README = `This is a backup of HaoStudy, a personal knowledge base.

To read it, unpack the whole archive first and open index.html. Nothing has to be installed.

  index.html, index.md   Where to begin. The pages exist twice: for a browser and as Markdown
  concepts, questions    One page for each
  documents              Texts that belong to nothing any more
  files                  Images, drawings and other files, as they were added
  data.json              All present data of the main workspace, so not the other ones and Render
  database.sql           All data, also Draft, the Wiki, Tech, Life, Render and earlier versions, for any program that
                         knows SQLite:
                         sqlite3 haostudy.sqlite < database.sql
  other-files            Files that only earlier versions use, and the HTML of Render. Their name is their SHA-256
  manifest.json          What is in here, with the size and the SHA-256 of every file

To bring it back, use Settings in the app, or in its repository: npm run tool -- restore <this archive>

It contains neither a password nor keys. It is not encrypted: whoever has it can read everything.
`;
