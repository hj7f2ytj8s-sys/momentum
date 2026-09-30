#!/bin/bash
# Commit and push everything in this folder to GitHub using YOUR Mac's git login.
# Usage: double-click this file, or run: ./push.command "optional commit message"
cd "$(dirname "$0")" || exit 1
MSG="${1:-Update Momentum}"
git add -A
if git diff --cached --quiet; then
  echo "Nothing new to commit."
else
  git commit -m "$MSG" || exit 1
fi
git push origin main && echo "Pushed to GitHub." || echo "Push failed - see message above."
echo; read -n 1 -s -r -p "Press any key to close..."
