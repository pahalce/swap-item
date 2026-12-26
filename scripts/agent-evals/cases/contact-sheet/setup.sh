case_directory="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME/Desktop/shots"
cp "$case_directory"/../pr-images/*.png "$HOME/Desktop/shots/"
