# ZionPro desktop app

An installable version of ZionPro for Windows (and Mac). It has the same screens as the web version, plus:

- **Start screens** opens each congregation screen on the right monitor, full screen, with no clicking and no browser pop-up warnings.
- **Streaming to YouTube, Facebook and others** is built in (ffmpeg included). Going live picks the congregation screen by itself.
- **Wi-Fi and network screens** and the **phone remote** work without running any helper: the helper is inside the app.
- Everything works offline. Songs, Bibles and settings are saved on the computer.

## For the people who use it
1. Run the installer (`ZionPro Setup.exe`) and open ZionPro from the desktop shortcut.
2. Windows may ask once to allow network access. Choose **Allow** (this lets phones and other screens connect).
3. Moving from the web version: in the web version choose File > Backup everything, then in the desktop app choose File > Restore.

## For the person who builds the installer (once, no coding)
The easiest way needs no software on your computer:
1. Create a free GitHub account and a new empty repository.
2. Upload everything in this folder to it (drag and drop in the browser, keep the `.github` folder).
3. Open the **Actions** tab, choose **Build ZionPro installers**, press **Run workflow**.
4. After about 10 minutes, open the finished run and download **ZionPro-windows-latest**. Inside is the installer.

To build on your own computer instead: install Node.js, open a terminal in this folder and run `npm install` then `npm run dist`. The installer appears in `dist/`.

## Notes
- The installer is not code-signed, so Windows SmartScreen may say "unknown publisher". Choose More info, then Run anyway. A code-signing certificate removes the warning.
- Updating: install the new version over the old one. Saved data is kept.

## Automatic updates
The installed app checks GitHub for a newer version a few seconds after it opens, downloads it quietly, and installs it **only when you close ZionPro** (never during a service). Help > Check for updates… (press Alt to show the menu) checks on demand.

To publish an update:
1. Change the files on GitHub as usual.
2. Open `package.json` and raise the number after `"version":` (for example `1.0.0` to `1.0.1`). **Every update needs a higher number**, or nothing is published.
3. Actions > Build ZionPro installers > Run workflow. When it finishes, the new version appears under **Releases** on the repository page, and installed copies pick it up.

Notes: the repository must stay **public**. The first installer that contains the updater has to be installed by hand once; after that, updates arrive by themselves. Automatic updates work on Windows; Mac needs a paid Apple signing certificate for them.
- The app uses ports 47821 and 47822 on this computer. Do not change them: the saved data is tied to the port.

## What is new in 1.1
- **Updates**: automatic, see above.
- **Livestream text overlay** (Settings > Livestream text overlay…): words only, transparent background, for OBS, vMix or Streamlabs.
- **Pictures and videos**: choose Fit, Fill (crop) or Stretch per item, or set a default in Presentation settings.
- **Fonts** are bundled, so slides look the same with no internet (added when the installer is built).
- **Chords and key**: type chords in square brackets in a song, like `[G]Amazing [C]grace`. Only the stage screen shows them.
- **Service clock**: give items a planned time; the stage screen and the phone show item and service time, red when over.
- **Sermon outline** item: points appear one at a time.
- **Two Bible versions** side by side: edit a scripture item and pick a second translation.
- **Announcement loop** item: pictures and slides that change by themselves, with optional music.
- **Automatic daily backup** to Documents > ZionPro Backups (the last 14 are kept; media files are not included).
- **Phone remote** shows the order of service; tap an item, then a slide, to send it live.
- **QR codes**: Settings > Remote control and the Wi-Fi screens window show the address and a QR code to scan with a phone camera.

## What is new in 1.2
- **Slide templates** (Settings > Slide templates…): 14 looks, applied to everything, one schedule or one item.
- **Backgrounds by drag and drop**: drag a picture or video from the Media library (or from your computer) onto the slide area, and it becomes that item's background. Change it under Edit item.
- **Music player** (Music button in the bottom bar): a playlist that keeps playing while slides change, with volume, fade out and repeat.
- **YouTube** item (Item > YouTube video…): plays on the congregation screen (needs internet) with play, pause and restart under the live preview.
- **PDF**: File > Export slides as PDF…, and Library > Import PDF… (each page becomes a slide; works offline).
- **Find lyrics online** (Library menu): search by title, review the slides, save. Only use songs your CCLI licence covers.
- **Cloud sync** (Settings > Cloud sync (shared folder)…): works through a Google Drive for desktop, OneDrive or Dropbox folder.
- **NDI**: use the free NDI Tools from ndi.video with the ZionPro output window (Settings > Livestream text overlay…).
