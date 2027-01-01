/** For somebody who finds the archive in ten years. */
export const README = `This is a backup of HaoStudy, a personal knowledge base with two workspaces, Tech and Life.

To read it, unpack the whole archive first and open index.html. Nothing has to be installed.

  tech, life             One folder for each workspace:
    index.html, index.md   Where to begin. The pages exist twice: for a browser and as Markdown
    concepts               One page for each
    documents              Texts that belong to nothing any more
    files                  Images and other files, as they were added
    data.json              All present data of the workspace
  database.sql           All data, also the pages of Render, earlier versions and the trash, for any program that knows
                         SQLite: sqlite3 haostudy.sqlite < database.sql
  other-files            Files that only earlier versions use, and the HTML of Render. Their name is their SHA-256
  manifest.json          What is in here, with the size and the SHA-256 of every file

To bring it back, choose this archive in the settings of the app, once in Tech and once in Life. Each takes its own
present data out of it. Or in the repository of the app, with everything: npm run tool -- restore <this archive>

It contains neither a password nor keys. It is not encrypted: whoever has it can read everything.
`;

/** Leads to the first page of each workspace. */
export const INDEX = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>HaoStudy</title>
<link rel="stylesheet" href="tech/style.css">
<h1>HaoStudy</h1>
<ul>
<li><a href="tech/index.html">Tech</a></li>
<li><a href="life/index.html">Life</a></li>
</ul>
</html>
`;
