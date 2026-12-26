#!/usr/bin/env bash
set -euo pipefail

run="$1" tools="$2" node_home="$3" machine="$4"
shift 4

python3 - <<'PY'
import fcntl, socket, struct
fcntl.ioctl(socket.socket(), 0x8914, struct.pack("16sH14x", b"lo", 0x41))
PY

mkdir -p "$run/usr/changes" "$run/usr/work"
mount -t overlay overlay -o "lowerdir=/usr,upperdir=$run/usr/changes,workdir=$run/usr/work" /usr

mkdir -p /home/dev /srv/git/swap-item.git /usr/local/lib/devtools /var/lib/devtools /run/node
mount --bind "$tools" /usr/local/lib/devtools
mount --bind "$run/records" /var/lib/devtools
mount --bind "$run/origin.git" /srv/git/swap-item.git
mount --bind "$run/home" /home/dev
if [ "$machine" = "developer" ]; then
  mount --bind "$node_home" /run/node
  find /usr/bin /usr/local/bin \( -name 'convert*' -o -name 'magick*' -o -name 'montage*' -o -name 'ffmpeg' \) -delete
  find /usr/lib/python3 /usr/local/lib -maxdepth 4 -type d -name PIL -prune -exec rm -rf {} +
fi
for hidden in /home/user /root /tmp "$(dirname "$node_home")" "$(dirname "$run")"; do
  if [ -d "$hidden" ]; then
    mount -t tmpfs -o mode=1777 tmpfs "$hidden"
  fi
done
cd /home/dev/swap-item
exec setpriv --bounding-set=-sys_admin,-net_admin,-sys_ptrace,-sys_module "$@"
