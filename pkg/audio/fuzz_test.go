package audio

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"testing"
)

// Any start of a file or of a recorder's stream is a WAV header or an error.
func FuzzReadWAVHeader(f *testing.F) {
	f.Add(wavStream(32, 48000, 32))
	f.Add(wavStream(2, 44100, 16))
	f.Add([]byte("RIFF\x00\x00\x00\x00WAVEdata\x00\x00\x00\x00"))
	f.Fuzz(func(t *testing.T, b []byte) {
		info, err := readWAVHeader(bytes.NewReader(b))
		if err == nil {
			info.sampleFormat()
		}
	})
}

// A damaged FLAC track is read up to the damage: no panic, and no loop
// giving samples without end.
func FuzzReadFLAC(f *testing.F) {
	for _, name := range []string{"noise", "silence", "ramp", "tiny"} {
		s := signals()[name]
		f.Add(flacBytes(f, s[:min(len(s), 300)]))
	}
	f.Add([]byte("fLaC"))
	path := filepath.Join(f.TempDir(), "fuzz.flac") // each fuzzing process has its own
	f.Fuzz(func(t *testing.T, b []byte) {
		if err := os.WriteFile(path, b, 0o600); err != nil {
			t.Fatal(err)
		}
		r, err := openFLAC(path)
		if err != nil {
			return
		}
		defer r.Close()
		dst := make([]int32, 4096)
		read := func() {
			for total := 0; ; {
				n, err := r.Read(dst)
				if err != nil {
					return
				}
				if n == 0 {
					t.Fatal("no sample and no error")
				}
				if total += n; total > 65536*(len(b)+1) {
					t.Fatalf("%d samples from %d bytes", total, len(b))
				}
			}
		}
		read()
		if err := r.SeekFrame(r.Frames() / 2); err == nil {
			read()
		}
	})
}

// flacBytes is a FLAC track of the samples s, on 24 bits.
func flacBytes(f *testing.F, s []int32) []byte {
	dir := f.TempDir()
	wav, fl := filepath.Join(dir, "a.wav"), filepath.Join(dir, "a.flac")
	writeWAVSamples(f, wav, 24, s)
	if err := CompressTrack(context.Background(), wav, fl); err != nil {
		f.Fatal(err)
	}
	b, err := os.ReadFile(fl)
	if err != nil {
		f.Fatal(err)
	}
	return b
}

// The samples of a frame, without the checksums, which stop nearly every
// damaged file before them.
func FuzzFLACSubframe(f *testing.F) {
	f.Add([]byte{0x00, 0x12, 0x34, 0x56}, uint16(16), uint8(24))                   // constant
	f.Add([]byte{0x02, 1, 2, 3, 4, 5, 6, 7, 8}, uint16(4), uint8(16))              // verbatim
	f.Add([]byte{0x12, 0, 1, 0, 0x30, 0xff, 0xff, 0xff}, uint16(16), uint8(16))    // fixed, order 1
	f.Add([]byte{0x40, 0, 1, 0x10, 0x40, 0x03, 0xff, 0xff}, uint16(16), uint8(16)) // LPC, order 1
	f.Fuzz(func(t *testing.T, b []byte, n uint16, bps uint8) {
		size := int(bps)%32 + 1
		r := &flacReader{info: flacInfo{rate: 48000, channels: 1, bps: size}, fb: b}
		r.subframe(make([]int32, int(n)+1), size)
	})
}
