#!/usr/bin/env bash
# PC Remote - installer for macOS / Linux
set -e
echo "============================================"
echo "   PC Remote - Installation"
echo "============================================"
echo
echo "Step 1 of 2: Checking for Node.js..."
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  Node.js is not installed yet. Please install it first:"
  echo "    macOS:  brew install node        (or download from https://nodejs.org)"
  echo "    Linux:  sudo apt install nodejs npm   (or download from https://nodejs.org)"
  echo "  Then run this script again."
  exit 1
fi
echo "  Node.js found. Good!"
echo
echo "Step 2 of 2: Installing the app (about a minute)..."
cd "$(dirname "$0")/agent"
npm install
echo
echo "============================================"
echo "  Installation complete!"
echo "  Now run ./start.sh to start the app."
echo "============================================"
