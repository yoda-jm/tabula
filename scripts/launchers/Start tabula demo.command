#!/bin/bash
# Double-click to start the tabula demo on a Mac: the console emulator with a
# demo band, tabula open to the network, then the browser on the page that
# connects a tablet (a QR code to scan). Close this window to stop it all.
#
# The first time, macOS refuses to open this file (it was downloaded): see
# https://yoda-jm.github.io/tabula/getting-started.html
cd "$(dirname "$0")" || exit 1
PORT=${TABULA_PORT:-8033}
URL="http://localhost:$PORT/#/access/tablet"

# the programs (tabula, tabula-emu, ffmpeg) were downloaded too: allow
# them, as this file was
xattr -dr com.apple.quarantine . 2>/dev/null

if curl -fs -o /dev/null "http://localhost:$PORT/api/whoami" 2>/dev/null; then
	echo "tabula already runs on port $PORT: opening it."
	open "$URL"
	exit 0
fi

scene=()
[ -f demo.scn ] && scene=(-scene demo.scn)
mkdir -p demo
./tabula-emu -listen 127.0.0.1:10023 "${scene[@]}" -library demo/library &
emu=$!
./tabula -http ":$PORT" -https auto -console 127.0.0.1 \
	-access demo/access.json -sessions demo/sessions -scenes demo/scenes &
tab=$!
trap 'kill $tab $emu 2>/dev/null; wait 2>/dev/null' EXIT
trap 'exit 0' HUP INT TERM

for _ in $(seq 50); do
	curl -fs -o /dev/null "http://localhost:$PORT/api/whoami" && break
	kill -0 $tab 2>/dev/null || { echo "tabula did not start: see the lines above."; read -r -p "Press Return to close."; exit 1; }
	sleep 0.2
done
open "$URL"
echo
echo "tabula is running: $URL"
echo "Scan the QR code on that page with the tablet (same Wi-Fi)."
echo "To stop: close this window, or press Ctrl-C."
wait $tab
