# Ripen

A quiet focus timer for the Mac. Every session you finish grows something: a tomato,
a mushroom, a mended tea bowl, a galaxy. They pile up on your home screen until the
month is over.

**This is the `challenge` branch.** It is Ripen with one more feature: for as many days as you
choose, it closes YouTube and Reddit in your browser, except for lectures and courses. Start it in
Settings > Challenge. The app takes the place of the ordinary Ripen and keeps your sessions and
settings. The latest release is the ordinary Ripen, so [build this one yourself](#build-it-yourself).

![Ripen's home screen with a heap of tomatoes](docs/regular.jpg)

| | |
| --- | --- |
| ![Night Sky](docs/night-sky.jpg) | ![Field Guide](docs/field-guide.jpg) |
| ![Tea](docs/tea.jpg) | ![Zen](docs/zen.jpg) |
| ![Old Maps](docs/old-maps.jpg) | ![Kintsugi](docs/kintsugi.jpg) |
| ![Web](docs/web.jpg) | ![The skill tree in Night Sky](docs/skill-tree.jpg) |

- **Nine themes**, each with its own pieces, background and alarm sound. You can make your own, too.
- **Calendar, charts and a weekly recap** of where your time went. You can see your Google Calendar
  next to your focus sessions, or one over the other. Read only: paste a calendar's address, or sign in
  with a key of your own that Ripen helps you make.
- **A logbook** with big goals, a score for each day, and habits to tick off.
- **Tasks for today and goals for the week.** Start a session right from one, and see how much time went into it. Goals for a whole semester or year come in from a file.
- **A skill tree** to plan how you get to a big goal: add the skills it takes, connect them, and mark each one as you learn it.
- **Fewer distractions:** Do Not Disturb while you focus, app blocking, and a pop-up that asks "Are you on track?" on distracting pages. It stays quiet during workouts.
- **Ripen as your desktop**, if you like: it sits behind your windows, and a still picture of it
  becomes your wallpaper. Your own comes back when you quit Ripen, or turn off **Match the
  Wallpaper** or **Use Ripen as My Desktop** under Settings > Your Mac.
- **On your iPhone, too:** the timer, today's tasks and your habits, in a small web app that you add to the
  Home Screen. Ripen puts it into your own free Cloudflare account, see Settings > iPhone. Your statistics,
  ratings and notes stay on the Mac.
- **White noise** from real recordings of rain, waves, a campfire and more.
- **Yours alone:** no ads, no tracking, and no account with us. Everything stays on your Mac, unless you turn on
  your own iCloud Drive or the iPhone app.

Ripen needs macOS 13 or later.

## Download

1. Get the zip for your Mac from the [latest release](../../releases/latest).
   Choose **Ripen-Apple-silicon.zip** for an M1 or newer, or **Ripen-Intel.zip** for an
   older Mac. Apple menu > About This Mac shows which one you have.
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

## Build it yourself

An app that you build on your own Mac opens without that warning.

1. Install [Node.js](https://nodejs.org) 22.12 or newer. The LTS version is fine.
2. On this page, click the green **Code** button, then **Download ZIP**. Leave the file in your Downloads folder.
3. Open Terminal, paste this and press Return:

```sh
cd ~/Downloads
[ -d ripen-challenge ] || unzip -q ripen-challenge.zip
cd ripen-challenge
npm ci
npm run app
```

It takes a few minutes, puts Ripen in your Applications folder and opens it. To update
later, delete the old `ripen-challenge` folder and zip, then do steps 2 and 3 again. Your
sessions are kept elsewhere and stay.

### Other commands

| Command | What it does |
| --- | --- |
| `npm start` | Runs Ripen without installing it |
| `npm test` | Runs the tests |
| `npm run package` | Makes the zips for both kinds of Mac, in `dist` |

`npm run package` also works on Linux with
[rcodesign](https://github.com/indygreg/apple-platform-rs) for the signing.

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the code is put together, and
[src/themes/README.md](src/themes/README.md) how to make a theme.

## Where your data is

In `~/Library/Application Support/Ripen`. To remove Ripen completely, delete the app and
that folder. If Ripen is your desktop, turn that off in Settings first and visit each of your
desktops once, so that your own wallpaper comes back everywhere.

## License

The code is under the [MIT License](LICENSE). The pictures, sounds and fonts come from
museums, old books, space agencies and generous people, each under its own terms:
[CREDITS.md](CREDITS.md).
