# Ripen

A quiet focus timer for Mac and Windows. Every session you finish grows something: a tomato,
a mushroom, a mended tea bowl, a galaxy. They pile up on your home screen until the
month is over.

**Cedar Pass** is the hiking timer on the `focus-traveller` branch. Choose **Focus**, set a timer
or stopwatch, optionally choose or add a task and press **Go**. Click the progress bar to see
the live map. A stopwatch reaches the peak at 25 minutes and keeps running until you finish.
Use **Dusk** to change the light. Turn off **Hiking Timer** in Settings to see your usual theme.

On a Mac with this Git branch available locally, double-click **build/Preview Cedar Pass.command**
to build and run a temporary copy. Its sessions and preferences disappear when you quit.
The preview leaves your installed Ripen in place.

**In a browser** run `node phone/portable.mjs` from this checkout and open `dist/Cedar Pass.html`.
The file includes the artwork, timer and bell. Keep the tab visible to hear the alarm.
Use **Today** to review completed hikes, tasks and habits. Data stays in that browser.

**On Android or iPhone** the web app built from this branch opens directly on the trail.
Use **Settings > Connect** for a separate synced list, or scan an invitation from the computer.
Browser-only records stay separate. A local build with `node phone/build.mjs` writes the installable
web app to `phone/dist`. Hosting it with the Ripen service enables pairing and notifications.

**Challenge** is also available. For as many days as you
choose, it closes YouTube and Reddit in your browser, except for educational videos and
workouts to follow along with. It also hides YouTube's home feed, suggestions, Shorts and
comments if your browser lets it. Start it in Settings > Challenge. The app takes the place of
the ordinary Ripen and keeps your sessions and settings. It was made for a Mac and not tried on
Windows. The downloads are the ordinary Ripen, so [build this one yourself](#build-it-yourself).

![Ripen's home screen with a heap of tomatoes](docs/regular.jpg)

| | |
| --- | --- |
| ![Night Sky](docs/night-sky.jpg) | ![Field Guide](docs/field-guide.jpg) |
| ![Tea](docs/tea.jpg) | ![Zen](docs/zen.jpg) |
| ![Old Maps](docs/old-maps.jpg) | ![Kintsugi](docs/kintsugi.jpg) |
| ![Web](docs/web.jpg) | ![The skill tree in Night Sky](docs/skill-tree.jpg) |

- **Ten themes**, each with its own pieces, background and alarm sound. You can make your own, too.
- **Calendar, charts and a weekly recap** of where your time went. You can see your Google Calendar
  next to your focus sessions, or one over the other. Read only: paste a calendar's address, or sign in
  with a key of your own that Ripen helps you make.
- **A logbook** with big goals, a score for each day, and habits to tick off.
- **A gallery** of everything you have collected in each theme, and what is still to find.
- **Tasks for today and goals for the week**, with your daily habits beside them. Start a session right from one, and see how much time went into it. Goals for a whole semester or year come in from a file.
- **A skill tree** to plan how you get to a big goal: add the skills it takes, connect them, and mark each one as you learn it.
- **Fewer distractions:** app blocking, a pop-up that asks "Are you on track?" on distracting pages, and on a Mac
  Do Not Disturb while you focus. Choose which browsers can block websites under **Settings > Focus Mode > Browsers**.
  The page pop-up stays quiet during workouts.
- **Ripen as your desktop**, on a Mac and only if you like: it sits behind your windows, and a still picture of it
  becomes your wallpaper. Your own comes back when you quit Ripen, or turn off **Match the
  Wallpaper** or **Use Ripen as My Desktop** under Settings > Your Mac.
- **Android and iPhone** share the timer, today's tasks and your habits through a web app in your own free
  Cloudflare account. It can remind you to rate your day. Your statistics, ratings and notes stay on your computer.
- **White noise** from real recordings of rain, waves, a campfire and more.
- **Yours alone:** no ads, no tracking, and no account with us. Everything stays on your computer, unless you turn on
  your own iCloud Drive or the phone app.

Ripen needs macOS 13 or later, or 64-bit Windows 10 or 11.

## Download

| For | File |
| --- | --- |
| Mac with an M1 or newer | [Ripen-Apple-silicon.zip](../../releases/latest/download/Ripen-Apple-silicon.zip) |
| Mac with an Intel chip | [Ripen-Intel.zip](../../releases/latest/download/Ripen-Intel.zip) |
| Windows PC | [Ripen-Windows-Setup.exe](../../releases/latest/download/Ripen-Windows-Setup.exe) |

What is new in each version is on the [releases page](../../releases).

### On a Mac

1. Get the zip for your Mac. Apple menu > About This Mac shows which chip it has.
2. Double-click the zip, then drag Ripen into your Applications folder.
3. Open Ripen. The first time, macOS says that it could not verify the app, because Ripen
   isn't registered with Apple. Click **Done**.
4. Open System Settings > Privacy & Security, scroll down, and click **Open Anyway**
   next to the line about Ripen.

You only do this once. If there is no Open Anyway button, or macOS says that Ripen is
damaged, paste this into Terminal and open Ripen again:

```sh
xattr -dr com.apple.quarantine /Applications/Ripen.app
```

### On Windows

1. Get **Ripen-Windows-Setup.exe**. If your browser warns that it isn't commonly downloaded, choose to keep it.
2. Open it. Windows may say that it protected your PC, because Ripen isn't registered with
   Microsoft. Click **More info**, then **Run anyway**.
3. Ripen installs just for you, without an administrator, and is then in the Start menu.

If there is no **Run anyway**, that is Windows' Smart App Control. It makes no exceptions for
single apps, so Ripen can't run on that PC while it is on.

The Windows version is new. It was tested in Wine, a stand-in for Windows, but not yet on a real PC.
Please [open an issue](../../issues) if something doesn't work.

### On Android and iPhone

Open **Settings > Sync > Phone** on your computer and follow the steps to get a QR code. Scan it with
your phone within ten minutes. Each code works once.

- **Android** — Open the link in Chrome. Once connected, use **Install Ripen** if offered, or
  [install the web app from Chrome’s menu](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en).
- **iPhone** — Copy the code, choose **Share > Add to Home Screen**, then open Ripen from the Home Screen.
  Open **Settings > Connect** and paste the code if asked.

Tap **Turn On** to get notifications for sessions and breaks started on the phone. The optional Clock
shortcut for Silent Mode is available on iPhone only.

### Website blocking

With **Pause Distracting Links**, **Morning Block** or a challenge active, Ripen asks to add a supported browser
when you switch to it, even outside a session. **Not Now** skips this visit. **Do not ask again** skips
that browser until you change its setting under **Settings > Focus Mode > Browsers**. You can also add
or remove browsers there. On macOS, allow Ripen to control the browser under **Privacy & Security > Automation**.

Ripen checks the active tab only in browsers you add, during focus sessions, the morning block, a challenge or a manual
page check. If a browser cannot share its active tab, **Block Distracting Apps** can block the whole app instead.

## Build it yourself

These steps are for a Mac. An app that you build on your own Mac opens without that warning.

1. Install [Node.js](https://nodejs.org) 22.12 or newer. The LTS version is fine.
2. On this page, click the green **Code** button, then **Download ZIP**. Leave the file in your Downloads folder.
3. Open Terminal, paste this and press Return:

```sh
cd ~/Downloads
[ -d ripen-focus-traveller ] || unzip -q ripen-focus-traveller.zip
cd ripen-focus-traveller
npm ci
npm run app
```

It takes a few minutes, puts Ripen in your Applications folder and opens it.
Keep the source folder for updates. Your sessions are stored separately.

### Update Ripen on a Mac

Open the `build` folder in Finder and double-click **Update Ripen Main.command** for the regular
app or **Update Ripen Challenge.command** for Challenge. Keep the launchers beside `update-mac.zsh`.
Both replace the same Ripen app and keep your sessions and settings. Choose Challenge to keep its blocking features.

The updater needs Git and internet access. It builds the selected GitHub branch in a temporary folder,
including any newer local commits on that branch. It leaves uncommitted edits and your checkout alone.
If the branches have diverged, it stops. If Node.js or npm is missing, it downloads and verifies a temporary copy.
Once the build is signed and checked, the updater quits Ripen, replaces it and opens it again.
It restores the previous app if the replacement fails to launch.

To test a build without installing it, run either launcher with `--check` from the repository folder.

```sh
"./build/Update Ripen Main.command" --check
"./build/Update Ripen Challenge.command" --check
```

### Other commands

| Command | What it does |
| --- | --- |
| `npm start` | Runs Ripen without installing it |
| `npm test` | Runs the tests |
| `npm run package` | Makes the zips for both kinds of Mac, in `dist` |
| `npm run package-windows` | Makes the installer for Windows, in `dist-win`. It needs [NSIS](https://nsis.sourceforge.io). |

`npm run package` also works on Linux with
[rcodesign](https://github.com/indygreg/apple-platform-rs) for the signing.

GitHub builds the downloads by itself when a version tag such as `v1.14.7` is pushed, see
[release.yml](.github/workflows/release.yml).

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the code is put together, and
[src/themes/README.md](src/themes/README.md) how to make a theme.

## Where your data is

**On a Mac**, in `~/Library/Application Support/Ripen`. To remove Ripen completely, delete the app and
that folder. If Ripen is your desktop, turn that off in Settings first and visit each of your
desktops once, so that your own wallpaper comes back everywhere.

**On Windows**, in `%APPDATA%\Ripen`. Uninstall Ripen under Settings > Apps. Your sessions stay in that
folder, in case you install it again, so delete it too if you don't need them.

## License

The code is under the [MIT License](LICENSE). The pictures, sounds and fonts come from
museums, old books, space agencies and generous people, each under its own terms:
[CREDITS.md](CREDITS.md).
