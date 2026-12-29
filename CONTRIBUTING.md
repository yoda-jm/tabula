# Contributing to tabula

Thanks for looking. tabula is small and young: bug reports, results with a
real console or a remote app, and pull requests are all welcome.

## The most useful thing: try it with your console or your app

Most of tabula has been checked against its own emulator more than against
a real console (see [what has been tried on a real console](README.md#tried-on-a-real-console)).
A report saying "this worked on my X32 Rack" or "this did nothing on my
M32R" is worth as much as code.

- **A remote app against `tabula-emu`** (X32-Edit, Mixing Station, X32-Mix,
  your own tool): follow [testing with editors](docs/testing-with-editors.md)
  and open an issue with the *Remote app / console compatibility* form,
  attaching `var/unhandled.jsonl`. Every request the emulator did not
  understand is in it, which is usually enough to implement it.
- **`tabula` against a real console**: say which console, its firmware,
  what you did and what the console did. tabula starts read-only: nothing
  is written to a console until you arm writes.

## Building and testing

You need Go (the version in `go.mod`) and Node (the version in
`web/.nvmrc`).

```sh
make build   # the GUI (web/) and both binaries in bin/
make test    # go test ./... and the GUI tests
make dev     # emulator + tabula + Vite with hot reload on http://localhost:5173
```

Before a pull request, run what CI runs:

```sh
gofmt -l .                      # prints nothing
go vet ./...
go run honnef.co/go/tools/cmd/staticcheck@v0.8.2 ./...
go test -race -count=1 ./...
cd web && npm run lint && npm test -- --run && npm run build
```

- Type-check the GUI with `npm run build` or `npx tsc -b`. `npx tsc --noEmit`
  passes without checking anything here (the root `tsconfig.json` only
  references the others).
- GitHub also runs the Go tests on Windows and macOS (macOS on its own: when
  no machine is free, it is cancelled and holds nothing back). Tests that wait on
  goroutines are the ones that fail there: wait for a condition, not for a
  fixed time, and try `go test -count=300 -cpu 1,2,8 -run YourTest ./pkg/...`.
- The way of a musician's phone is tested in a real browser, against
  `tabula-emu`: `make build`, then in `web/` `npx playwright install chromium`
  (once) and `npm run e2e`.
- What reads files and packets has fuzz tests (`func Fuzz…`). `go test` runs
  their examples, `scripts/fuzz.sh 1m` looks for new ones; GitHub does it
  every week, with a check for known vulnerabilities (`govulncheck`,
  `npm audit`).
- The guided soundcheck's presets (instruments, mics, starting points) are
  data, not code: `web/src/data/soundcheck-presets.json`, explained in
  [docs/soundcheck-presets.md](docs/soundcheck-presets.md). After editing
  it, run `go test ./pkg/guided`: it rejects an unknown field, an id that
  refers to nothing or a value the console has no setting for.
- Tests use the made-up shows in `testdata/scenes` (`demo.scn`,
  `vocals.scn`…). Do not commit a real band's scene or names; your own
  scenes go in `var/` (ignored by git), for example `var/library`.

## Code style

- Go: `gofmt`, the standard library only (tabula has no Go dependency:
  ask before adding one). A test with each change.
- Web (`web/src`, React + TypeScript): there is no Prettier config. Match
  the code around you (about 140 columns); if you run Prettier, use
  `--print-width 140` and check that `git diff` shows only your lines.
- The protocol's ground truth is Patrick-Gilles Maillot's *Unofficial
  X32/M32 OSC Remote Protocol* and what real consoles send. Say in a
  comment where a format comes from when it is not obvious.

## Documentation

A change people can see goes in the docs too, not only in the commit:

- a line in [CHANGELOG.md](CHANGELOG.md) under *Unreleased*;
- the page under `docs/` it belongs to (the site at
  <https://yoda-jm.github.io/tabula/>): `gui.md` for a page of the GUI,
  `emulator.md` for what the emulator does, `recording.md`, `API.md`…;
- screenshots from `testdata/scenes/demo.scn`, never from a real show.

## Pull requests

- One subject per pull request, with tests, on top of `main`.
- Say what you tried it with: the emulator, a real console (which one), a
  remote app.
- Commit messages say what changed for the user, in a sentence
  ("Names with double quotes no longer break scene lines").

## Licence

tabula is free software under the [GNU AGPL, version 3 or later](LICENSE).
By sending a pull request you agree that your contribution is published
under the same licence.
