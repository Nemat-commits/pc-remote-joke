#!/usr/bin/env bash
# PC Remote - starter for macOS / Linux
cd "$(dirname "$0")/agent" || exit 1

# Optional: put your public relay address in relay-url.txt
# (e.g. wss://pc-remote-joke.fly.dev) to reach this PC from anywhere.
if [ -f "../relay-url.txt" ]; then
  RELAY_URL=$(tr -d '\r\n' < ../relay-url.txt)
  export RELAY_URL
fi

if [ ! -d node_modules/express ]; then
  echo "First run - installing libraries (about a minute)..."
  npm install || { echo "Installation failed. Check your connection and retry."; exit 1; }
fi

echo "============================================"
echo "   PC Remote is running!"
echo
echo "   1. Open http://localhost:3000"
echo "   2. Enter the Access Key printed below"
echo
echo "   Keep the key secret - it controls this PC."
echo "   Press Ctrl+C to stop."
echo "============================================"
echo
exec node src/index.js
