#!/bin/zsh -f
# The Finder launchers use this script. --check only builds and verifies.
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

fail() { print -u2 -r -- "Ripen update stopped. $*"; exit 1; }
[[ $OSTYPE == darwin* ]] || fail "This updater needs macOS."
(( EUID != 0 )) || fail "Run this as yourself, without sudo."
branch=${1:-}
[[ $branch == main || $branch == challenge || $branch == focus-traveller ]] || fail "Choose main, challenge or focus-traveller."
shift
case ${1:-} in
  '') check=no ;;
  --check) check=yes ;;
  *) fail "The only option is --check." ;;
esac
(( $# <= 1 )) || fail "The only option is --check."

folder=/Applications
if [[ $branch != focus-traveller && -d "$HOME/Applications/Ripen.app" ]]; then
  [[ ! -e /Applications/Ripen.app ]] || fail "There are two copies of Ripen in your Applications folders. Keep just the one you use."
  folder="$HOME/Applications"
fi
app="$folder/Ripen.app"
is_ripen() {
  [[ -x "$1/Contents/MacOS/Ripen" && ! -L "$1" ]] &&
    [[ $(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$1/Contents/Info.plist") == local.ripen.app ]]
}
if [[ $check == no && $branch != focus-traveller ]]; then
  is_ripen "$app" || fail "Couldn't identify Ripen at $app."
  [[ -w $folder ]] || fail "You need write access to $folder."
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/ripen-update.XXXXXXXX")
stage=''
installed=no
cleanup() {
  local result=$?
  trap - EXIT INT TERM HUP
  if [[ -n $stage ]]; then
    if [[ $installed == no && -d "$stage/previous" ]]; then
      print -u2 "Restoring the previous Ripen."
      if [[ -d $app ]]; then mv "$app" "$stage/failed" || true; fi
      if [[ ! -e $app ]] && mv "$stage/previous" "$app"; then
        /usr/bin/open "$app" || true
      else
        print -u2 -r -- "Your previous app is at $stage/previous. Move it back to $app."
        stage=''
      fi
    fi
    if [[ -n $stage ]]; then rm -rf -- "$stage"; fi
  fi
  rm -rf -- "$work"
  exit $result
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

repo=${0:A:h:h}
if [[ $branch == focus-traveller ]]; then
  print "Preparing a temporary preview from the local hiking branch…"
  git clone --quiet --no-local --depth 1 --branch "$branch" "$repo" "$work/source"
else
  print "Getting Ripen ($branch) from GitHub…"
  git clone --quiet --single-branch --no-tags --branch "$branch" https://github.com/reitori/ripen.git "$work/source"
fi
cd "$work/source"
# Include local commits such as a fix awaiting publication. Only the temporary
# clone is updated. Never switch branches or touch edits in the working copy.
if [[ $branch != focus-traveller && -e "$repo/.git" ]] && git -C "$repo" show-ref --quiet --verify "refs/heads/$branch"; then
  git fetch --quiet --no-tags "$repo" "refs/heads/$branch"
  git merge --quiet --ff-only FETCH_HEAD || fail "Your local $branch and GitHub have diverged. Merge them before updating."
fi
revision=$(git rev-parse --short HEAD)
print "Building $branch at $revision. You can keep using Ripen while it builds."

arch=x64
if [[ $(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null) == 1 ]]; then arch=arm64; fi
if ! command -v npm >/dev/null || ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1);
' 2>/dev/null; then
  # Use an isolated Node distribution with npm. Checksums from nodejs.org/dist/v24.24.0/SHASUMS256.txt.
  print "Downloading a temporary copy of Node.js and npm…"
  version=v24.24.0
  archive="node-$version-darwin-$arch.tar.gz"
  case $arch in
    arm64) digest=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
    x64)   digest=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  esac
  curl --fail --silent --show-error --location --retry 2 --proto '=https' "https://nodejs.org/dist/$version/$archive" -o "$work/node.tar.gz"
  [[ $(shasum -a 256 < "$work/node.tar.gz") == "$digest "* ]] || fail "The Node.js download did not match its checksum."
  mkdir "$work/node"
  tar -xzf "$work/node.tar.gz" --strip-components 1 -C "$work/node"
  export PATH="$work/node/bin:$PATH"
fi
npm ci --include=dev --ignore-scripts --no-audit --no-fund --no-update-notifier
node build/package-mac.mjs "$arch"
built="$work/source/dist/Ripen-darwin-$arch/Ripen.app"
is_ripen "$built" || fail "The build did not produce a Ripen app."
if [[ $branch == focus-traveller ]]; then
  codesign --verify --deep --strict "$built"
  export RIPEN_DATA_DIR="$work/preview-data"
  mkdir "$RIPEN_DATA_DIR"
  node --input-type=module -e '
    import { Store } from "./src/main/store.js";
    const store = new Store(process.env.RIPEN_DATA_DIR);
    store.data.welcome = false;
    Object.assign(store.data.settings, { quiet: false, quietAsked: true, reminder: false, rateReminder: false, hotkey: "" });
    store.save();
  '
  print "Verified Cedar Pass at $revision. Preview records are discarded on quit."
  if [[ $check == no ]]; then "$built/Contents/MacOS/Ripen"; fi
  exit 0
elif [[ $check == yes ]]; then
  codesign --verify --deep --strict "$built"
  print "Verified $branch at $revision. Your installed app was left alone."
  exit 0
fi

# Stage and verify on the destination volume before asking the old app to quit.
stage=$(mktemp -d "$folder/.ripen-update.XXXXXXXX")
ditto "$built" "$stage/Ripen.app" || fail "Could not copy the new build to $folder."
codesign --verify --deep --strict "$stage/Ripen.app" || fail "The copied app did not pass signature verification."
is_ripen "$app" || fail "The installed app changed during the build."
if pgrep -x -u "$UID" Ripen >/dev/null; then
  print "Asking Ripen to quit and save its state…"
  "$app/Contents/MacOS/Ripen" --quit
  for attempt in {1..30}; do
    if ! pgrep -x -u "$UID" Ripen >/dev/null; then break; fi
    sleep 0.5
  done
fi
if pgrep -x Ripen >/dev/null; then
  fail "Ripen is still open. Quit it with Command-Q and try again."
else
  [[ $? == 1 ]] || fail "Couldn't check whether Ripen is still running."
fi
mv "$app" "$stage/previous" || fail "Could not move the previous app. It is still at $app."
mv "$stage/Ripen.app" "$app" || fail "Could not install the new app."
/usr/bin/open "$app" || fail "Could not open the new app."
sleep 3
pgrep -x -u "$UID" Ripen >/dev/null || fail "The new app did not stay open."
installed=yes
print "Updated Ripen ($branch) to $revision in $folder."
