# Publishing LocalForge to GitHub

This guide explains how to publish LocalForge to GitHub so the automatic build system creates downloadable desktop apps. This workflow is **optional** — it's only needed if you want signed, distributable Electron desktop builds. The web app works without any of this (see [README.md](README.md)).

## Step 1: Create a GitHub Repository

1. Go to https://github.com/new
2. Repository name: choose any name (e.g., `localforge`)
3. Description: e.g., `Privacy-first AI app builder using local LLMs`
4. Set to **Public** (required for free GitHub Actions minutes on personal accounts)
5. Click **Create repository**

## Step 2: Push the Code

From the root of your LocalForge checkout:

```bash
# Initialize git (if not already)
git init

# Add all files
git add .

# Commit
git commit -m "Initial commit"

# Add your GitHub remote (replace <your-username> and <repo-name>)
git remote add origin https://github.com/<your-username>/<repo-name>.git

# Push to GitHub
git push -u origin main
```

## Step 3: Create a Release to Build the App

1. Go to your repository's **Releases** page on GitHub
2. Click **Draft a new release**
3. Click **Choose a tag** and type your version (e.g., `v1.0.0`), then click **Create new tag**
4. Release title: `LocalForge v1.0.0` (match your tag version)
5. Description: Add a summary of features or changes
6. Click **Publish release**

The version in your tag will be automatically used to build the app with that version number.

## Step 4: Wait for the Build

1. Go to your repository's **Actions** tab on GitHub
2. You'll see a workflow running called "Build Desktop App"
3. Wait about 10-15 minutes for it to complete
4. Once done, go back to Releases - the .dmg files will be attached

## Step 5: Download Your App

1. Go to your repository's latest release
2. Download the `.dmg` for your architecture:
   - `LocalForge-<version>-arm64.dmg` for Apple Silicon (M1/M2/M3/M4)
   - `LocalForge-<version>-x64.dmg` for Intel Macs
3. Open the DMG and drag LocalForge to Applications
4. Launch LocalForge from Applications

## Updating the App

1. Make your changes locally or in Replit
2. Push changes to GitHub
3. Create a new release with a higher version number (e.g., `v1.1.0`)
4. The build workflow will run automatically

## Troubleshooting

### Build fails with "npm ci" error
Make sure `package-lock.json` is included in your git push.

### App won't open on macOS
Right-click the app and choose "Open" the first time. macOS may block unsigned apps.

## Alternative: Manual Build

If you prefer to build locally without GitHub Actions:

```bash
./scripts/setup-electron.sh
npm run electron:build:arm64      # Apple Silicon
# or
npm run electron:build:x64        # Intel Macs / Windows / Linux x64
```

The app will be in the `release` folder. See [ELECTRON_BUILD.md](ELECTRON_BUILD.md) for detailed instructions.
