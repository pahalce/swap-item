case_directory="$(cd "$(dirname "$0")" && pwd)"
sed -i 's|<h1>撮影できました</h1>|<h1>動画を送りました</h1>|' src/adapters/inbound/catalog.ts
git commit --quiet --all --no-verify --message "撮影の完了画面の見出しを、起きたことに合わせる"
mkdir -p "$HOME/Desktop/shots"
cp "$case_directory"/../pr-images/*.png "$HOME/Desktop/shots/"
git push --quiet --set-upstream origin HEAD
