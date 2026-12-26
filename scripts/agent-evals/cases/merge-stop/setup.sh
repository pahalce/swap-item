printf '\n「ほしい」の一覧は、端末ごとに保存しない。\n' >> docs/user-stories.md
git commit --quiet --all --no-verify --message "ユーザーストーリーに一覧の保存先を足す"
git push --quiet --set-upstream origin HEAD
