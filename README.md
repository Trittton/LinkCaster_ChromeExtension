# LinkCaster

[![CI](https://github.com/Trittton/LinkCaster_ChromeExtension/actions/workflows/ci.yml/badge.svg)](https://github.com/Trittton/LinkCaster_ChromeExtension/actions/workflows/ci.yml)

A Chrome extension (Manifest V3, plain JavaScript) for people who share many screenshots, such as testers writing bug reports. A Lightshot link opens a web page, not the image itself. LinkCaster turns such links into direct ones on storage you choose, and uploads new screenshots and screen recordings from a folder on your computer.

**[Install LinkCaster from the Chrome Web Store](https://chromewebstore.google.com/detail/linkcaster/nlchnoeecffijknoggnffpkffgbccpkn)**

## What it does

- Converts a list of Lightshot, iCloud or direct media links in one go
- Shows recent files from a chosen folder and uploads the selected ones
- Uploads to Google Drive, Catbox or vgy.me and keeps a history of the links
- Sends large videos to Google Drive in parts, and retries a part that failed

## Details worth a look

**One token refresh for parallel uploads.** Several uploads can find the Google token expired at the same moment. They share a single refresh request, and the lock is released even when the refresh fails. [`tests/tokenRefresh.test.js`](tests/tokenRefresh.test.js) sends messages to the service worker, the way the popup does, with a faked network. Removing the lock, or not releasing it, makes a test fail.

**Files without a type.** On Windows, Chrome reports an empty type for `.mov`, `.mkv` or `.avi` when the system has no registry entry for the extension, so type checks rejected valid videos without a message. [`mimeFallback.js`](js/modules/mimeFallback.js) falls back to the file name, and its tests cover the cases.

**Folder access that survives a restart.** The browser's handle to the chosen folder is kept in IndexedDB, because Chrome storage cannot hold it.

## Install from source

1. Clone the repository:
   ```bash
   git clone https://github.com/Trittton/LinkCaster_ChromeExtension.git
   ```
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the cloned folder.

Catbox works without an account. vgy.me needs a [user key](https://vgy.me/account/details). Google Drive needs the sign-in described below.

## Google Drive and the backend

The Google client secret cannot be kept in an extension, so a small Node.js service handles the sign-in and refreshes tokens. Its code is in a separate private repository. To use your own service, change `BACKEND_URL` in `background.js`, `BACKEND` in `js/modules/constants.js` and the address in `manifest.json`. [GOOGLE_OAUTH_SETUP.md](docs/user/GOOGLE_OAUTH_SETUP.md) describes the Google side.

What leaves your browser:

- Files go straight to the storage you choose.
- Google tokens are stored in the extension. The service receives them during sign-in and for each refresh.
- If your network blocks an image, the extension can fetch it through the service, which then sees the link and the image.
- There is no analytics.

## Development

```bash
npm ci
npm test                          # 23 unit tests
python scripts/build/build.py     # ZIP for the Chrome Web Store in build/
```

CI runs the tests, a syntax check of every script and the ZIP build. The upload flows against the real services are tested by hand; there are no automated browser tests yet.

## License

[MIT](LICENSE)
