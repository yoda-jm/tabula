#!/bin/bash
# Double-click (or run) to start the tabula demo on Linux: the console
# emulator with a demo band, tabula open to the network, then the browser on
# the page that connects a tablet (a QR code to scan). Ctrl-C, or closing the
# terminal, stops it all.
cd "$(dirname "$0")" || exit 1

# opened from a file manager without a terminal: open one, to see it run and stop it
if [ ! -t 1 ] && [ -z "${TABULA_IN_TERMINAL-}" ]; then
	export TABULA_IN_TERMINAL=1
	for term in x-terminal-emulator gnome-terminal konsole xfce4-terminal xterm; do
		command -v "$term" >/dev/null || continue
		case $term in
		gnome-terminal) exec "$term" -- "$0" ;;
		*) exec "$term" -e "$0" ;;
		esac
	done
fi

PORT=${TABULA_PORT:-8033}
URL="http://localhost:$PORT/#/access/tablet"
up() {
	if command -v curl >/dev/null; then
		curl -fs -o /dev/null "http://localhost:$PORT/api/whoami"
	else
		(exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null
	fi
}
browse() { xdg-open "$URL" >/dev/null 2>&1 || echo "Open $URL in a browser."; }

if up; then
	echo "tabula already runs on port $PORT: opening it."
	browse
	exit 0
fi

chmod +x tabula tabula-emu 2>/dev/null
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
	up && break
	kill -0 $tab 2>/dev/null || { echo "tabula did not start: see the lines above."; read -r -p "Press Return to close."; exit 1; }
	sleep 0.2
done
browse
echo
echo "tabula is running: $URL"
echo "Scan the QR code on that page with the tablet (same Wi-Fi)."
echo "To stop: press Ctrl-C, or close this window."
wait $tab
