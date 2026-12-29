# How to make a Ripen theme

A theme is a folder in `Themes` with a file called `theme.json`. Add any
pictures, fonts and sounds it uses to the same folder. The easiest start is Settings >
Theme > Make a Copy. Change the copy, then press Reload.

Everything is optional. Whatever you leave out gets Ripen's own colors, tomatoes and words.

```json
{
  "name": "Oranges",
  "description": "Bright and round",
  "mode": "dark",
  "colors": { "bgTop": "#10233a", "bgLow": "#1d3f5e", "accent": "#ff9d2e", "accentDeep": "#d9720a" },
  "background": { "image": "sky.jpg" },
  "pieces": {
    "one": "orange",
    "many": "oranges",
    "done": { "images": ["orange-1.png", "orange-2.png"] },
    "abandoned": { "images": ["peel.png"] }
  },
  "scene": { "type": "pile", "gravity": 1, "bounce": 0.3, "size": 1, "turn": true },
  "words": { "doneTitle": "Freshly squeezed" }
}
```

## Pieces: the thing you earn

- **Your own pictures:** list one or more PNG, JPG, WebP, GIF or SVG files in
  `images`. Ripen picks one for each session. Square pictures with a clear
  background that fill the frame look best. They behave as circles in the pile.
- **Recolored tomatoes:** use `"draw": "tomato"` with `body`, `shade`, `light`,
  `leaf`, `stem`, `face`, `cheek` and, for a striped one, `stripes`.
- `size` makes one kind bigger or smaller, for example `"size": 1.2`.
- `one` and `many` are the words used across the app.
- `names`: a list of `["Name", "Second name"]`, one for each picture and in the
  same order. The finished card then shows them, and so does pointing at a piece
  in the pile.
- `added`: `[{ "since": "2027-01-31", "after": 12 }]` when you add pictures later. Put them at the end of the list.
  Sessions from before that day then choose among the first 12 and keep the piece they have.
- **Plates that are painted as you go:** use `"draw": "plate"` in both `done` and
  `abandoned`, with the same subjects in the same order: in color in `done`,
  and as bare drawings in `abandoned`. A session you gave up is colored from the
  bottom up, as far as you got.

- `thumbs`: small finished pictures for the theme list, for a painter that works on its `images`.

## Rare finds

Now and then a finished session grows something special. `rare` in `pieces` lists what it can be:

```json
"rare": [
  { "id": "comet", "name": "Comet", "second": "Seen once", "image": "comet.webp", "fact": { "text": "A few words." } },
  { "id": "gold", "name": "Golden orange", "gild": true }
]
```

- `id` must never change. A later addition needs `"since": "2027-01-31"`, so that earlier finds stay what they were.
- With `image` it has its own picture. Without, it is the usual piece with `style` laid over its own style, `"gild": true` for gold
  (`[0.5, 0.8]` turns only that range of light and dark into gold), or `sheen`, a list of colors.
- `size`, `glow` (a color, or `false`) and `glints` (`false` for none) are optional. `fact` has the shape of an entry in `facts`.
- In a theme that names its pieces, a find keeps the name and facts of its usual piece and adds its own. With `"own": true` it is a piece in its own right and goes by its own name only.
- A painter gets the entry as `look.rare`. A theme without any gets its usual pieces in gold.

## Facts: what a theme says about each piece

Double-clicking a piece slides in a panel about that session. A theme can add its
own section below, from a file named in `theme.json` as `"facts": "facts.json"`:

```json
{
  "title": "About this mushroom",
  "note": "A small line at the bottom, the same for every piece.",
  "entries": {
    "Chanterelle": {
      "badge": ["Good to eat", "good"],
      "rows": [["Grows", "Under beech and oak"], ["Season", "July to October"]],
      "text": "A few sentences, or a list of paragraphs.",
      "source": "Small print about this one"
    }
  }
}
```

- When `entries` is an object, each key is a piece's first name from `names`.
- When it is a list, every session gets one entry and keeps it. Give each one an
  `id` that never changes. New entries can be added later.
- An entry may have `badge` (`good`, `care`, `danger` or `plain`), `quote`, `by`,
  `title`, `rows`, `text` and `source`, shown in that order. All of it is plain
  text, and `\n` starts a new line in a quote.

## Colors

Any CSS color works. The names are:

- **Background:** `bg` (calendar, summary, settings, ratings), `bgTop` and `bgLow` (home)
- **Surfaces:** `card`, `cardHover`, `control`, `controlHover`, `controlOn`, `glass`, `sheet`, `shade`, `field`
- **Tag list:** `overlay` (over the whole window), `overlayText`, `overlayPill`, `overlayOn`
- **Main button:** `start`, `startHover`, `startText`
- **Headers:** `bar`, behind the calendar and settings headers
- **Text:** `text`, `soft`, `mid`, `dim`, `link`, `onAccent`, `blockText`
- **Clock:** `clock`, `clockPaused`, `clockBreak`
- **Highlights:** `accent`, `accentDeep`, `bubble`, `today`, `calm`, `up`, `average`, `danger`, `bad`
- **Lines and tints:** `ink`, written as three numbers, such as `"0,0,0"` for a light theme

`tagColors` is a list of eleven colors that replaces the eleven tag colors, in order.

Plans from Google Calendar keep their own hue, but take over how strong and how
light your `tagColors` are, so they fit any theme by themselves. On a light page
they are pastels, on a dark page deep colors with white words. `"soft": true`
gives a dark page pastels too, as in Regular.

## The skill tree

It takes its look from the colors above, so a theme needs nothing extra for it:

- `bg` behind it, `card` and `cardHover` for a skill, `text` (`mid` for one that
  has to wait), and `ink` for the dots and thin edges. The lines are `text`
  mixed into `bg`
- `accent` for the outline of a skill that is ready, the finished lines and the
  star of a goal (`accentDeep` for the star in a light theme)
- `accentDeep` with `onAccent` on it for a skill being learned. Mixed into
  `sheet`, it is also the box of a big goal
- a finished skill shows the theme's own `done` piece, 27 px wide, so a piece
  has to be easy to tell at that size

Check that `accent` and `accentDeep` stand out from `bg` and `card` (3 to 1 or
more), and `onAccent` from `accentDeep` (4.5 to 1).

## Line plots

Plots take the theme's colors too: `text` for the axes, `ink` for the grid,
`average` for the dashed line, `text` for the thick one and the tag colors for
the lines. A `theme.css`
can restyle them with these variables, for example
`:root { --plot-font: 'Theme clock', serif; --plot-dash: 1 5; }`:

- `--plot-font`: the lettering around the plot and in its legend
- `--plot-face`: inside the frame. `--plot-frame`: the two axes and their ticks.
  `--plot-box`: the other two sides, or `transparent` for none
- `--plot-grid` and `--plot-dash`: color and dashes of the grid
- `--plot-line`: how thick the lines are

## Other settings

- `mode`: `"dark"` or `"light"`
- `light`: `{ "colors": { … } }` adds a light version to a dark theme. It then
  follows macOS, or the choice in Settings
- `background.image`: covers the home screen, lined up with the bottom edge
- `backgrounds`: pictures for any screen, in layers, bottom first. Screens are
  `home`, `calendar`, `summary`, `settings`, `rating`, and `all`. Each layer has `image`
  and may have `size`, `position`, `repeat`, `opacity` and `blend`, with the
  same values as in CSS. For example:
  `{ "all": [{ "image": "paper.jpg", "size": "400px", "repeat": "repeat" }] }`
  Add `"slot": "picture"` to a layer and Settings > Theme shows a Choose Picture
  button that swaps that layer for a picture of your own.
- `clockArt`: `{ "painter": "tomato", "size": 1, "opacity": 1, "style": {} }`
  draws a piece behind the clock that follows the running session
- `plates`: `["Chanterelle", "Fly agaric"]` hangs two framed pictures beside the
  clock. They show the pieces of the two latest finished sessions, and a click
  leafs through the others. Until there are two, the pieces named here fill in.
  Needs `images` for `done`, and `names` for the captions
- `marks`: `{ "title": "Mushrooms of Interest", "row": "Cultivated" }` lets people mark a kind of piece, in the session
  panel and on the `plates`, and lists what they marked. `title` stands above that list. `row` is the line from `facts` that
  it shows beside each name. Needs `names`. Everything else in a theme only changes how Ripen looks
- `platePictures`: other pictures for those two plates, when the pieces are not what they should show, as in Tea:
  `{ "one": "plant", "images": ["mint.webp", "rice.webp"], "names": [["Mint", "Mentha viridis"], ["Rice", "Oryza sativa"]], "of": [0, 1, -1] }`.
  `of` has one number for each kind of piece: which picture goes with it, or -1 for none. `plates` then names two of these
- `fonts`: `{ "clock": { "file": "digits.woff2" }, "ui": { "family": "Avenir Next" } }`.
  A font file under any other name, such as `italic`, is loaded for `theme.css` to
  use as `"Theme italic"`
- `sound`: `{ "file": "alarm.mp3", "name": "Gong" }` is the alarm when a session
  or break ends. It plays once. MP3, M4A, WAV, OGG and FLAC work
- `scene.turn`: `false` keeps pieces upright. A number, such as `0.2`, lets them lean
  that far (in radians) and draws the lower ones in front
- `words`: `doneTitle`, `goalDone`, `breakOver`, `giveUp`, `heap`
- `quotes` and `endings`: lists of lines shown when a session starts and ends
- A `theme.css` file, if there is one, is applied last

Files can be up to 12 MB each and must be inside the theme's folder. Themes
cannot load anything from the internet or run code.
