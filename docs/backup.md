# Backups

A backup is one archive with everything that you know. It needs neither the app nor Cloudflare: any computer can open it, also in ten years.
This page is about the data on your computer and about taking a published app home. Copies that Cloudflare keeps are in
[deployment.md](deployment.md).

| Way                            | What it is for                                     | Contains                                          |
| ------------------------------ | -------------------------------------------------- | ------------------------------------------------- |
| Settings, _Data and backup_    | Now and then, and to move to another installation  | All present data and settings                     |
| `npm run tool -- backup`       | The same with history and with pages you can read  | Everything, except for [this](#what-is-not-in-it) |
| [Every day](#automatic-copies) | A broken disk, a stolen computer. You switch it on | The same                                          |

A copy on the same disk does not survive the disk. The command puts its archive next to the data (`~/.haostudy/backups`), so copy it
somewhere else, or name another folder: `npm run tool -- backup --to <folder>`.

## What is in it

| In the archive                                     | What it is                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `index.html`, `concepts`, `questions`, `documents` | Pages for reading, once for a browser and once as Markdown, with images and drawings. Without boards |
| `data.json`, `files`                               | All present data and the original files. This is what Settings downloads and restores                |
| `database.sql`, `other-files`                      | All data as SQL: also earlier versions, deleted things, data that was put aside, and settings        |
| `manifest.json`                                    | What is in here, from which version, with the SHA-256 of every file                                  |

### What is not in it

The password, the browsers that are signed in, the keys of programs, and attempts to sign in. A backup lies in more places than the app, and
nobody should get in with it. An installation that is restored keeps its own password, and a new one asks for one.

**A backup is not encrypted.** Whoever has it can read everything.

## Restoring

**In the app,** also in a published one: Settings, Data and backup, _Restore a backup_. It takes the archive of the command as well, but only the present
data out of it, without earlier versions. What was there before stays under _Earlier data_.

**With the history, on this computer.** Stop the app first:

```bash
npm run tool -- restore <backup>.zip
npm start
```

It builds everything next to the data, reads all of it back and compares it, and only then puts it in its place. What was there
before is moved to `~/.haostudy/replaced` and never deleted; the message says how to bring it back.

**On a new computer:** follow the [README](../README.md) as far as `npm ci`, then the two commands above.

**With the history, in the published app:** an agent does that with the skill `release`.

### When the backup is damaged

`npm run tool -- verify <backup>` says what is wrong. Try the other backups first. Then:

- `--without-history` uses only `data.json`, when `database.sql` cannot be read.
- `--despite-damage` restores what is left when files are damaged or missing, and lists them.
- `index.html` and the folder `files` can be read in any case.

## Is a backup good?

The command restores every backup on trial, once from SQL and once from JSON, before the archive gets its name. When
something is not right, its name ends with `-with-problems` and the exit code is 1. `verify` repeats that for an old one. To compare a backup
with the present data: `npm run tool -- compare <backup>.zip ~/.haostudy`.

`npm run tool -- health` complains when the last backup is older than a week or no longer where it was, and the app does so in its sidebar.

## Automatic copies

**Nothing is copied until you switch it on,** because writing into your OneDrive needs your permission. Nothing has to be installed for it. Every
copy is complete. `--tidy` keeps the last one of each of 7 days, 5 weeks and 12 months, so expect up to 24 times
the size of one.

Making one takes longer than restoring it, because it is restored on trial twice, once in the way of the app. With 5,000 questions, 7,500
texts and 500 images (530 MB) it took 9 minutes and 2.9 GB of memory on a computer that was busy with other work, and restoring it 1.5 minutes.
So do not stop it early.

One archive holds up to 4 GB, far more than texts will ever need (`npm run tool -- stats` shows the size of the files). Beyond that, the command
fails and says so.

### 1. A folder in OneDrive

Create it in the Explorer, for example `OneDrive\HaoStudy`, only for this purpose. Do not share it. Then try it in the folder of the project:

```bash
npm run tool -- backup --to '/mnt/c/Users/<name>/OneDrive/HaoStudy' --tidy
```

The folder has to exist: when a drive is missing, the command says so instead of writing somewhere else.

### 2. Every day, with the Windows Task Scheduler

In PowerShell, with your name and, if they are different, the distribution (`wsl -l`) and the folder of the project:

```powershell
$command = "npm run tool -- backup --to '/mnt/c/Users/<name>/OneDrive/HaoStudy' --tidy"
$action = New-ScheduledTaskAction -Execute conhost.exe -Argument "--headless wsl.exe -d Ubuntu --cd <folder of the project> --exec bash -lic `"$command`""
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "HaoStudy backup" -Action $action -Settings $settings -Trigger (New-ScheduledTaskTrigger -Daily -At 20:00)
Start-ScheduledTask -TaskName "HaoStudy backup"   # the first one, now
```

It runs while you are signed in to Windows, without a window, and catches up when the computer was off. The app may be running.

### 3. Check it

After a minute there is a new archive in the folder, and `npm run tool -- health` names it as the last backup. Look again after two days. If
nothing arrives, run the command from step 1 by hand and read what it says; `Get-ScheduledTaskInfo -TaskName "HaoStudy backup"` shows the last exit code.
To switch it off: `Unregister-ScheduledTask -TaskName "HaoStudy backup"`.

### On Linux, with cron

`crontab -e`, then one line. The folder of Node is in the output of `which node`. In WSL, cron only runs while WSL does.

```
0 20 * * * cd <folder of the project> && PATH=<folder of node>:$PATH npm run tool -- backup --to <folder> --tidy
```

### Another cloud, with rclone

[rclone](https://rclone.org) copies a folder to almost any storage. `rclone config` asks for the access and keeps it outside of the project. A
remote of the type `crypt` on top of it encrypts everything; without its password, the copies are worth nothing. Use this as `$command`:

```bash
npm run tool -- backup --to ~/haostudy-backups --tidy; rclone sync ~/haostudy-backups <remote>:HaoStudy --max-delete 5
```

`;` instead of `&&`, so that a backup with a problem gets there as well. `--max-delete 5` stops after five deleted files, in case the folder is
empty by accident.

## The published app

Create a key under Settings, Account, _Keys for programs_, and take it back afterwards:

```bash
read -rs HAOSTUDY_KEY && export HAOSTUDY_KEY     # paste the key; it does not appear
npm run tool -- backup --from https://<address>
```

This needs nothing from Cloudflare, only that the app runs. When it does not, use the copies in [deployment.md](deployment.md#going-back).

## Reading a backup without the app

Unpack the archive and open `index.html`. For searching and counting, any program that knows SQLite:

```bash
sqlite3 haostudy.sqlite < database.sql
sqlite3 haostudy.sqlite "SELECT title, description FROM concepts ORDER BY title"
```

## What is not a backup

- **Copying `~/.haostudy` while the app runs.** The latest changes are in a second file next to the database, and a copy can catch both in the
  middle of a change. Stop the app first, and then copy the whole folder.
- **`wrangler d1 export`** on its own. It damages texts that contain both a line break and the characters `\n`, which is common in code. The tools
  warn about such a file. When there is no other way: `--compatibility sqlite3_cli_only`.
