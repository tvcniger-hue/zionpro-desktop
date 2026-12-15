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
- The app uses ports 47821 and 47822 on this computer. Do not change them: the saved data is tied to the port.
