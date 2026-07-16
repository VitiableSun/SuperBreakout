#!/bin/bash
cd "$(dirname "$0")"

if command -v python3 &>/dev/null; then
  echo "Serving Super Breakout at http://localhost:3000"
  python3 -m http.server 3000
elif command -v python &>/dev/null; then
  echo "Serving Super Breakout at http://localhost:3000"
  python -m SimpleHTTPServer 3000
elif command -v npx &>/dev/null; then
  echo "Serving Super Breakout at http://localhost:3000"
  npx serve -l 3000 .
else
  echo "No suitable HTTP server found. Install Python 3 or Node.js."
  exit 1
fi
