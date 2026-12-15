#!/bin/sh
# Builds the small ffmpeg the macOS and Windows archives hold, for tabula's
# recorder, player and FLAC copies: from FFmpeg's release source (version
# and SHA-256 pinned below), LGPL only (no --enable-gpl, no external
# library), with only what tabula uses: the audio input of the system
# (avfoundation, dshow; alsa on Linux), PCM, WAV, raw s32le, FLAC, the
# AudioToolbox output on macOS, and the resampler.
#
#   scripts/ffmpeg.sh TARGET OUTDIR
#
# TARGET is darwin-arm64 or darwin-amd64 (built on a Mac, with Xcode's
# clang), windows-amd64 (built on Linux with mingw-w64), or linux-amd64 (a
# local check). OUTDIR gets ffmpeg (ffmpeg.exe) and FFMPEG-NOTICE.txt, the
# licence notice with where the source is.
set -eu
VERSION=9.1
SHA256=1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433
URL=https://ffmpeg.org/releases/ffmpeg-$VERSION.tar.xz

target=$1
out=$(mkdir -p "$2" && cd "$2" && pwd)
work=${FFMPEG_WORK:-${TMPDIR:-/tmp}/tabula-ffmpeg}/$target
mkdir -p "$work"
cd "$work"

if [ ! -f "ffmpeg-$VERSION.tar.xz" ]; then
	curl -fsSL -o "ffmpeg-$VERSION.tar.xz.part" "$URL"
	mv "ffmpeg-$VERSION.tar.xz.part" "ffmpeg-$VERSION.tar.xz"
fi
if command -v sha256sum >/dev/null; then
	sum=$(sha256sum "ffmpeg-$VERSION.tar.xz" | cut -d' ' -f1)
else
	sum=$(shasum -a 256 "ffmpeg-$VERSION.tar.xz" | cut -d' ' -f1)
fi
if [ "$sum" != "$SHA256" ]; then
	echo "ffmpeg-$VERSION.tar.xz: SHA-256 $sum, expected $SHA256" >&2
	exit 1
fi
rm -rf "ffmpeg-$VERSION"
tar -xJf "ffmpeg-$VERSION.tar.xz"
cd "ffmpeg-$VERSION"

# what tabula runs: pkg/audio (command.go, playback.go, flac.go, devices.go)
common="--disable-everything --disable-autodetect --disable-network --disable-doc
	--disable-programs --enable-ffmpeg --disable-ffplay --disable-ffprobe
	--disable-swscale --disable-x86asm --enable-static --disable-shared
	--enable-protocol=pipe,file,fd
	--enable-demuxer=wav,pcm_s32le,pcm_s24le,pcm_s16le,pcm_f32le,flac
	--enable-muxer=wav,flac,pcm_s32le,pcm_s24le,pcm_s16le
	--enable-decoder=pcm_s16le,pcm_s16be,pcm_s24le,pcm_s24be,pcm_s32le,pcm_s32be,pcm_f32le,pcm_f32be,pcm_f64le,pcm_u8,flac
	--enable-encoder=pcm_s32le,pcm_s24le,pcm_s16le,flac
	--enable-parser=flac
	--enable-filter=aresample,aformat,anull,atrim,asetpts
	--enable-swresample --enable-avfilter --enable-avdevice"
exe=ffmpeg
case $target in
darwin-*)
	arch=${target#darwin-}
	[ "$arch" = amd64 ] && arch=x86_64
	min=-mmacosx-version-min=11.0
	# shellcheck disable=SC2086
	./configure $common --enable-indev=avfoundation --enable-outdev=audiotoolbox \
		--enable-avfoundation --enable-audiotoolbox --enable-pthreads \
		--enable-cross-compile --target-os=darwin --arch="$arch" \
		--cc="clang -arch $arch" --objcc="clang -arch $arch" \
		--extra-cflags="$min" --extra-objcflags="$min" --extra-ldflags="-arch $arch $min"
	;;
windows-amd64)
	# shellcheck disable=SC2086
	./configure $common --enable-indev=dshow --enable-w32threads \
		--target-os=mingw32 --arch=x86_64 --cross-prefix=x86_64-w64-mingw32- \
		--extra-ldflags=-static
	exe=ffmpeg.exe
	;;
linux-amd64)
	# shellcheck disable=SC2086
	./configure $common --enable-indev=alsa --enable-outdev=alsa --enable-alsa --enable-pthreads
	;;
*)
	echo "unknown target $target" >&2
	exit 2
	;;
esac
make -j"$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)" >/dev/null
cp "$exe" "$out/$exe"
case $target in
windows-*) x86_64-w64-mingw32-strip "$out/$exe" ;;
darwin-*) strip "$out/$exe" && codesign --force --sign - "$out/$exe" ;; # Apple silicon runs signed programs only (ad hoc is enough)
*) strip "$out/$exe" ;;
esac

configure=$(sed -n 's/^#define FFMPEG_CONFIGURATION "\(.*\)"$/\1/p' config.h)
cat >"$out/FFMPEG-NOTICE.txt" <<EOF
ffmpeg ($exe), next to tabula
=============================

This program is FFmpeg $VERSION (https://ffmpeg.org), built by tabula's
release scripts with only what tabula uses (recording and playing the
console's audio, FLAC copies). It is not part of tabula and is not
written by tabula's authors.

Licence: GNU Lesser General Public License, version 2.1 or later
(https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html). FFmpeg is a
trademark of Fabrice Bellard. No GPL part and no external library is
included.

Source: the unchanged FFmpeg release $URL
(SHA-256 $SHA256), built by scripts/ffmpeg.sh of tabula
(https://github.com/yoda-jm/tabula/blob/main/scripts/ffmpeg.sh) with:

  ./configure $configure

To use another ffmpeg, replace or delete $exe: tabula then uses the one
on the PATH.
EOF
echo "built $out/$exe ($target, FFmpeg $VERSION)"
