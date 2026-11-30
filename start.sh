#!/usr/bin/env bash
# PC Remote - starter for macOS / Linux
echo "============================================"
echo "   PC Remote is running!"
echo
echo "   1. Open your web browser"
echo "   2. Go to:  http://localhost:3000"
echo "   3. Type in the Access Key printed below"
echo
echo "   Keep the key secret - anyone with it can control this PC."
echo "   Press Ctrl+C to stop the app."
echo "============================================"
echo
cd "$(dirname "$0")/agent"
node src/index.js
