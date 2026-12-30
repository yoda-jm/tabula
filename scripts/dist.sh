#!/bin/sh
# Builds the release archives into dist/, for every platform, with SHA256SUMS.
#
#   scripts/dist.sh VERSION [NAME]
#
# VERSION is what -version reports. Archives are named tabula-NAME-OS-ARCH
# (tabula-OS-ARCH when NAME is empty, for links that never change). The web
# GUI must be built first (make web). Each archive also holds the launcher
# of the demo for its system (scripts/launchers) and the demo band, demo.scn;
# with FFMPEG_DIR set, the macOS and Windows archives hold the ffmpeg built
# into FFMPEG_DIR/OS-ARCH by scripts/ffmpeg.sh, with its licence notice.
set -eu
version=$1
name=${2-}
rm -rf build dist
mkdir -p build dist
for target in linux/amd64 linux/arm64 linux/arm darwin/amd64 darwin/arm64 windows/amd64; do
	os=${target%/*} arch=${target#*/}
	dir=tabula-${name:+$name-}$os-$arch
	mkdir -p "build/$dir"
	for cmd in cmd/*/; do
		bin=$(basename "$cmd")
		[ "$os" = windows ] && bin="$bin.exe"
		GOOS=$os GOARCH=$arch CGO_ENABLED=0 go build -trimpath \
			-ldflags "-s -w -X main.version=$version" -o "build/$dir/$bin" "./$cmd"
	done
	cp README.md LICENSE THIRD-PARTY-NOTICES.txt "build/$dir/"
	# the double-click launcher of the demo, and the demo band it loads
	case $os in
	darwin) launcher="Start tabula demo.command" ;;
	windows) launcher="Start tabula demo.bat" ;;
	*) launcher="Start tabula demo.sh" ;;
	esac
	cp "scripts/launchers/$launcher" "build/$dir/"
	chmod 755 "build/$dir/$launcher"
	cp testdata/scenes/demo.scn "build/$dir/demo.scn"
	# the small ffmpeg (scripts/ffmpeg.sh) the macOS and Windows archives
	# hold for recording, when FFMPEG_DIR has it (the CI builds it)
	if [ "$os" != linux ] && [ -n "${FFMPEG_DIR-}" ]; then
		ff=$FFMPEG_DIR/$os-$arch
		if [ -f "$ff/FFMPEG-NOTICE.txt" ]; then
			cp "$ff/ffmpeg$([ "$os" = windows ] && echo .exe)" "$ff/FFMPEG-NOTICE.txt" "build/$dir/"
			chmod 755 "build/$dir/ffmpeg"*
		else
			echo "dist: no ffmpeg for $os-$arch in $FFMPEG_DIR" >&2
		fi
	fi
	if [ "$os" = windows ]; then
		(cd build && zip -qr "../dist/$dir.zip" "$dir")
	else
		tar -C build -czf "dist/$dir.tar.gz" "$dir"
	fi
done
(cd dist && sha256sum -- * >SHA256SUMS)
