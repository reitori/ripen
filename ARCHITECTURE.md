# How Ripen is put together

Plain JavaScript on Electron, no build step. Start it with `npm install && npm start`; run the tests with `npm test`.

- `src/main/` runs in the background: `engine.js` (the timer), `store.js` (saved data), `themes.js` (reads theme folders), `mac.js` (iCloud Drive, Calendar, app blocking, the `shortcuts` tool), `desktop.js` (Ripen as the desktop, with a small native part in `native/place.c`), `spaces.js` (keeps it in its place while the person moves between desktops), `wallpaper.js` (a still picture of Ripen as the wallpaper) and `wallpaper-store.js` (puts every wallpaper back when Ripen quits), `quiet.js` (Do Not Disturb, through the shortcut in `shortcut/`).
- `main/main.js` only puts the parts together. `core.js` holds what they share: `my` (the data, the timer, the windows), `inState` (each part adds its piece to the state that the windows draw), `changed()` (save, show, and tell the others through `bus`). The parts are `session.js` (what goes on around a session), `windows.js`, `menus.js`, `looks.js` (the theme in use and the schedule), `notices.js`, `sync.js`, `watch.js` (which app is in front), `links.js` and `morning.js`. They import each other in one direction only.
- `main/commands/` is what the windows can ask for, `ripen.cmd(name, arg)`. To add a feature, give it a file there and name it in `index.js`. Those that only touch the data are tested without a window in `test/commands.test.js`. A new list of records needs a line in `LISTS` in `store.js`, and is then checked, saved, backed up and synced like the others.
- `src/shared/` has no screen or disk code: dates, statistics, ratings and CSV.
- `src/renderer/` draws the windows. One file per screen: `home.js`, `calendar.js`, `summary.js`, `settings.js`, `rating.js`. `swipe.js` tells a new two-finger swipe from the glide of the last one. `deck.js` holds the two big tabs above and below the timer, and the two pages under each pair. A page is filled when it comes into view, by `fill(id, pane)`, and emptied once it is out of sight, so look for things in `.pane.on`. `panel.js` is the panel that a double-click on a piece slides in. What a theme adds to it comes from the theme's `facts` file, read and matched by `src/shared/facts.js`.
- `tasks.js` is the task list in the bottom left corner of the home page (Cmd+T). Its records are `{ id, text, created, done, away, updatedAt }` in the list `tasks`, where `done` is the time it was checked off or null, and `away` is set once it is cleared from the list. The logbook shows it on that day either way. `goals.js` keeps the big goals at the top of the logbook, as records with `goal: true` in the same list, and their heading as the record `goals`. `lines.js` draws the lines of both. They are saved, backed up and synced like sessions.
- `shared/tasks.js` lists the kinds of record in `tasks`: a task of the day, a weekly goal (`week`, and `from` for the goal file it came with), a goal file (`file: true`, its label is `text`) and a big goal. `isDaily` and `isWeekly` tell them apart. The Week side of the task popup shows `goalsOf` a week.
- `src/sounds/` holds the background noises, all real recordings. `SOUNDS.md` there lists them and `build/noise-sounds.py` makes them.
- As the desktop, the window gets `body.desk` and the CSS variables `--e-top`, `--e-right`, `--e-bottom` and `--e-left`: how much of each edge the menu bar and the Dock cover.
- `src/themes/<id>/` holds the built-in themes. `src/themes/README.md` lists everything a theme can set.

## Daily ratings
- `store.data.ratings` holds two kinds of record, merged by id like sessions and tags (backup, iCloud Drive): a score for a tag on a day, `{ id: '2026-12-25|deep-work', day, tagId, score }`, and a day's note, `{ id: '2026-12-25', day, note }`. The day is local time, written out, so a rating stays on its day when the Mac changes time zone.
- The page above the timer (`rating.js`) is the logbook: the day on show at its lower end, earlier days above it. The averages, line plots and patterns are the Ratings tab of the summary (`report.js`). `plot.js` draws the line plots, in the manner of matplotlib. It knows nothing about ratings, so other rows of numbers can use it.
- `src/shared/ratings.js` does the sums. A day is the mean of its ratings. A week, a month and a year are each the mean of their days, never of weeks or months, and days without a rating are left out.

## Habits
- `store.data.habits` holds two kinds of record, like the ratings: a habit, `{ id, name, color, created }`, and a day on which it was kept, `{ id: '2026-12-25|<habit>', day, habit }`. Deleting a habit leaves its days in the list, so Undo brings them back.
- `src/shared/habits.js` counts. An open today is never a missed day. The lines are always in days a week, from 0 to 7.
- `src/renderer/habits.js` draws the row above the ratings in the logbook (`habitRow`) and the Habits part of the Ratings tab (`habitReport`), as a calendar or as lines (the setting `habitView`).

## The skill tree
- `skills.js` is the second page above the timer. `rating.js` holds both and the switch between them (`tab`), so for `app.js` they are one page, `rating`. A swipe to the left scrolls the tree first and leads to the logbook only from the tree's left edge (`skillsAtLeft`).
- `store.data.skills` is a list like `tasks`, and `src/shared/skills.js` describes a record. A line is an id in `needs` of the upper box. A box with `goal` stands for that big goal in `tasks` and takes its words and whether it is done from there, so a goal is ticked off in one place only, always after the question.
- `treeOf` works out the rest: what is ready to learn, how far a goal is, and it drops lines that two Macs have turned into a circle. `tidy` says where everything goes. A box is always as wide, and as tall as the lines of its name, which `linesOf` in the page measures (`sizeOf` turns lines into pixels). When a name takes more or fewer lines than before, `makeRoom` moves what is around it, if the tree was in order.
- Scrolling stops at the edge of the tree (`scroll`), and `atEnd` lets a swipe lead home from its lower edge, as in the logbook.

## Adding to the theme system

- **A look made of colors, pictures and words** needs only a theme folder.
- **New artwork drawn by code** is a painter in `src/renderer/painters/`. Import it in `pieces.js`, add it to `PAINTERS` and name it with `"draw"` in the theme:
  `{ unique, faces(kind), draw(c, r, style, kind, look) }`. Draw centered on 0,0 within about 1.3 r. `r` is in device pixels, from about 6 (summary grid) to 90 (session finished card). `style` is the theme's `pieces.done` or `pieces.abandoned` object. `look` is `{ seed, progress, minutes, face, live }`: a stable number for each session, the share of the planned time that was finished (always 1 when completed), the minutes focused, a variant number, and `live: true` when it is being drawn behind the running clock (see `clockArt`). The same painter draws the pile, the Summary grid, all small icons and the finished card. With `unique: true` every session gets its own cached bitmap. With `pictures: true` it draws the theme's own `images` itself, and with `everyKind: true` lists show each session's own face instead of face 0.
- **A different home screen** is a scene in `src/renderer/scenes.js`, a class that takes the canvas and has `sync()`, `setActive(on)` and `destroy()`. `pile.js` is the tomato heap. `web.js` is the web of dots, whose shape comes from `web-layout.js`. The main button is 116 by 54 points, centered 188 points above the bottom edge.
- **A picture the person can swap** is a background layer with `"slot": "picture"`. Their own file is kept in the `Pictures` folder in the app's data folder, outside the theme.
- **Every window** calls `followTheme()` on each state update. It only reloads the theme when `themeStamp`, a hash of the theme's files, has changed.
- **Theme colors** are CSS variables at the top of `style.css`.

## Staying light on the battery
- Nothing runs on a fixed interval. The page (`schedule()` in `app.js`), the floating timer and the main process each set one timer for the next moment that something changes: the next second during a session or break, the next minute when idle.
- The main process sends `seen` when the window is covered, hidden or the screen is locked. The page then stops drawing and only looks after sound. The end of a session is timed in the main process, so the alarm is on time either way.
- `audio.js` lets go of the speakers four seconds after the last sound.
- Themes: keep animations finite. A painter or background that redraws all the time costs battery all day when Ripen is the desktop.

## Google Calendar
- Read only, and there is no key in this code. A calendar comes in through the secret address that Google has for it ("Secret address in iCal format"), or from the account the person signed in to. `main/google.js` holds both kinds in one list. The addresses, the key, Google's token and the last plans are in `Google Calendar` in the app's data folder, in files that only this person can read. They are in no backup and not in iCloud Drive, and a window never gets them back.
- `main/google-account.js` is the sign-in. Google wants every app that reads a calendar to be registered, and reviews it before strangers may use it. Instead, each person registers their own copy in Google's [Personal mode](https://support.google.com/cloud/answer/15549945): no review, no warning, and only their own account can sign in. `renderer/connect.js` is the guide to that. If Google changes its page, only the words in this guide have to follow. The sign-in itself is Google's usual way for desktop apps: the browser, an address on this Mac that waits for the answer, and PKCE.
- `main/feed.js` reads the file and finds the plans between two moments. The format and the repeats come from ical.js (`main/vendor`, MPL 2.0). Times are kept as the clock shows them, with their zone, and turned into moments when somebody asks.
- `renderer/plans.js` draws the plans and the switch, and `calendar.js` holds both calendars in each day (`.lay`). `data-main` says which one is in front and `data-over` whether the other shows through. The settings are `calendarMain` and `calendarOver`.
- Ripen asks Google only while the calendar page is on screen, at most every five minutes. A test can bring its own server with `RIPEN_CALENDAR`, which then stands in for all of Google.

## The time of day above the timer
`.time-now` sits just above `#clock` in the home page and follows 24-Hour Time. A theme that puts art right above the timer has to leave about 20 px for it, as `field-guide/theme.css` does.

Without a session the two change places: the time of day is in `#clock` and the length of the next session is the small `#length`.

## Theme schedule, rare finds and the weekly recap
- `shared/rotation.js` says which entry of the person's schedule counts now. `rotate()` in `main/looks.js` puts it on, once per entry, and waits for a running session. Scenes get the old places (`where()`), so nothing falls again.
- `shared/evening.js` says when to ask for a rating of the day, and `evening()` in `main/notices.js` asks, once a day. `openAtLogin` in `mac.js` writes a file for launchd, because macOS's own list of login items takes only apps that Apple has checked.
- `shared/finds.js` decides whether a completed session is a rare find. That is saved on the record as `rare: true` and never worked out again. `dress.js` draws what makes it stand out.
- `recap.js` draws the week as a picture. A scene class may have its own `static async still(c, sessions, w, h, scale)`; without one, the pieces lie in a heap.

- `tour.js` offers a tour when there was no data file yet (`welcome` in it until it is answered), and points at parts of the home screen by their selectors.
- `cheer.js` is the celebration of a goal, and `sprout` in it the tiny one of a task. It takes its pieces from the finished sessions and its line from the theme's `goalDone`. `lines.js` asks before a goal is ticked off (`sure`).
- The task button hops on every return to the home screen, from another page or another app, and when a session ends, if tasks are left (`wantHop` and `hopTasks` in `tasks.js`).

## Goal files and sessions on a task
- `shared/goal-files.js` writes the template and the export, both JSON in one format, and reads them back, or a CSV. The reader is patient, because people and AI assistants fill these files in. `goal-files.js` in the renderer is the sheet behind the folder in the task popup. Everything stays in the one data file, so there are no goal files on disk to keep in step.
- `openGoals` only reads a file, and `takeGoals` brings it in. Replacing keeps the record of a goal that is in both (`compare`). Changes to many goals run through `inOneStep` in `main/commands/goal-files.js`, which gives a number for Undo. Finished goals of a deleted file stay in the logbook (`away`).
- A session that was started from a task has its id as `taskId`, in the engine's state and on the saved record. The time spent is always added up from the sessions (`timeSpent`) and never saved with the task. `extraSec` holds what has no session: minutes from an imported file, and sessions too short to be saved.
- `Engine.stillThere` asks after each hour on a task (`askedAt`) and ends the session five minutes later at the time of the question. It works from timestamps like the rest, so sleep and a restart change nothing, and it needs no timer of its own. `still-there.js` draws the card.
- Open choices are marked in the code with `OPEN QUESTION:`.

## Pausing distracting links
- Off until the person turns it on (Settings > Focus Mode). `watchApps()` in `main/watch.js` sees which app is in front: at once when macOS tells it that another app came forward, and every two seconds until macOS has done so for the first time, then every ten. While that is a browser from the list in `pages.js` and a session or the morning block runs, `pages.js` keeps one `osascript` going, which looks two to four times a second and prints the link and title of the open tab when they change. Nothing runs otherwise. `lookAtPage()` in `main/links.js` acts at once on a new link or title, and waits only while the title is still the one of the page before or a placeholder (`Pages.settling`), or while a video that its title doesn't settle has not said its category.
- `shared/links.js` judges a page and `shared/link-topics.js` holds what the topics look for. To add a site, a word or a subject, add it there, then run `test/links.test.js`. Tools such as mail, documents and chats are left alone, whatever their titles say. A search counts for the words in its link, not for its title.
- YouTube and Reddit are the other way round: a video or a post is asked about unless it looks like learning, work or music. `main/titles.js` tells from the title, with the table `shared/title-words.json` (see `shared/TITLES.md`). `Pages.about()` asks the browser once for each video what the page says about its category and channel. Dia should allow that. Chrome, Brave, Edge, Vivaldi and Opera only do with View > Developer > Allow JavaScript from Apple Events, and Safari is not asked. Without an answer the title decides.
- The pop-up is `link` in the state, drawn by `renderer/links.js`. In a session, only Back to Work closes a tab, and only if the page is still the same. Answers count for the session and for the page, the channel or the whole site (`key`), except Always Allow, which goes into `linkAllow`.
- The morning block (`main/morning.js`, `shared/morning.js`) starts with the first use of the Mac between 4 AM and 2 PM after four hours of rest, once a day. A sleeping or locked Mac doesn't count as used. Distracting pages are then closed at once, and YouTube and Reddit as a whole unless a session runs. The card has no way around it, only the switch in Settings and Always Leave Open. When the Mac was last used is kept in the data file as `usedAt`, and the last morning as `morning`.
- Titles and links are never written to disk or to a log. A topic with `hide: true` isn't named with its page either.
- A test can bring its own `osascript`, `lsappinfo` and `open` in the folder `RIPEN_TOOLS`.

## The challenge
Only on the branch `challenge`, which is `main` plus a few commits. It takes in each new version of `main`, so nearly everything is in files of its own, and the others only have a few lines for it: `main.js`, `core.js`, `watch.js`, `links.js` and `pages.js` in `main/`, `settings.js` and `style.css` in `renderer/`.

- For as many days as the person chose, every page on YouTube and Reddit that isn't a lecture is closed, with or without a session. Ripen never comes to the front for it. `shared/challenge.js` decides, `main/challenge.js` closes, `commands/challenge.js` starts it and holds what the windows can ask for, and `renderer/challenge.js` is the row and the sheet in Settings.
- While it runs, `watchApps()` follows the browser all day. Outside a session `pages.js` then looks only once a second after the first ten (`calm`), to spare the battery. `lookAtPage()` hands pages on YouTube and Reddit to `challenge.look()`, so neither the pop-up nor the morning block sees them. All other pages go the usual way.
- Reddit, Shorts and searches for games and the like are closed by their links. A video is closed only once its title is there and the browser has said, or can't say, which channel it is from. A title that is still missing or still the one of the page before gets eight seconds.
- `lectureScore()` adds up what speaks for a lecture: words such as "lecture", course numbers such as 6.002, MIT's way of numbering, a subject together with a word of teaching, and `readTitle()`. Words that lectures don't use, and most of YouTube's categories, count against it. Channels in `CHANNELS` always pass. To let more or less through, change the lists there, then run `test/challenge.test.js`.
- Ending early takes a wait of a day (`EARLY_WAIT`). `run.quits` is when it is over, the challenge goes on until then, and `keepChallenge` takes it back. `endOf(run)` is the one place that says when a challenge stops.
- `store.data.challenge` is `{ run: { start, until, days, closed, quits? } or null, past: [], open: [] }`. An ordinary Ripen keeps it as it is, so the two can take turns with the same data. What was closed (`recent`) is never saved, only how many pages.
- Open points for the owner are marked `OPEN QUESTION:` in the code.
