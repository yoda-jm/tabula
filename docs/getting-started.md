---
title: Getting started and FAQ
---

# Getting started and FAQ

From the download to tabula open on a tablet or a phone, in a few minutes,
then the questions that come up the first time. No console needed: the
emulator stands in for one.

## The simplest: double-click

Download the archive for your system from the [download table](index.md#download)
and unpack it in a folder of its own. Next to the programs is a launcher:

| System | Double-click |
|---|---|
| macOS | `Start tabula demo.command` |
| Windows | `Start tabula demo.bat` |
| Linux | `Start tabula demo.sh` |

It starts the emulator with a demo band (`demo.scn`), starts tabula open to
the network, and opens the browser on **Connect a tablet**: a QR code, and
the address it opens. Put the tablet on the same Wi-Fi as the computer and
scan the code with its camera. The browser warns that the connection is not
private, which is [expected](#the-browser-says-your-connection-is-not-private):
the page says what to tap. The tablet then has full control, and remembers it. Close the launcher's window (or press Ctrl-C in it) to stop everything.

The first time only:

- **macOS** says the file *cannot be opened* (it was downloaded and is not
  signed). Right-click it (or Ctrl-click) → **Open**, then **Open** again.
  On recent macOS (15 and later), if there is no *Open* button: click
  **Done**, open *System Settings → Privacy & Security*, scroll down to
  *"Start tabula demo.command" was blocked* and click **Open Anyway**. The
  launcher then allows `tabula` and `tabula-emu` by itself. macOS also asks
  whether tabula may *accept incoming network connections*: click **Allow**.
- **Windows**: SmartScreen may say *Windows protected your PC*: click
  **More info**, then **Run anyway**. When the firewall asks, tick **Private
  networks** and click **Allow access**.
- **Linux**: if the file manager opens the launcher in a text editor, allow
  running it (*Properties → Permissions → Allow executing*, or
  `chmod +x "Start tabula demo.sh"`) and choose *Run*.

The launcher keeps the demo's files (the tablet's link, recordings, scenes)
in a `demo` folder next to it, so the tablet stays connected from one day
to the next. It uses port 8033 (set `TABULA_PORT` to change it), and 8443 for
HTTPS when it is free; if tabula
already runs there, it only opens the page. With a real console, or for
your own options, start the programs by hand as below.

## By hand

### 1. Download and unpack

Pick your system in the [download table](index.md#download) and unpack the
archive in a folder of its own. It holds two programs, `tabula` (the GUI)
and `tabula-emu` (a console on your laptop); nothing to install.

- **macOS**: the programs are not signed, so macOS refuses them the first
  time. In a Terminal, in the folder:

  ```sh
  xattr -d com.apple.quarantine tabula tabula-emu ffmpeg
  ```

- **Windows**: SmartScreen may say *Windows protected your PC*: click
  **More info**, then **Run anyway**.
- **Linux**: nothing to do (`chmod +x tabula tabula-emu` if the archive was
  unpacked by a tool that lost the permissions).

### 2. Start a console (or the emulator)

Without a console, start the emulator in a terminal, in the folder, and
leave it running:

```sh
./tabula-emu                     # macOS, Linux
tabula-emu.exe                   # Windows (cmd or PowerShell: .\tabula-emu.exe)
```

Add `-scene my-show.scn` to load a show prepared in M32-Edit; the
repository's `testdata/scenes/demo.scn` is a demo band. With a real console,
skip this step and note its IP address (on the console: *Setup → Network*).

### 3. Start tabula, open to the network

In a **second** terminal, in the same folder:

```sh
./tabula -http :8033 -console 127.0.0.1        # macOS, Linux, with the emulator on this machine
./tabula -http :8033 -console 192.168.1.62     # macOS, Linux, with a console at that address
```

On Windows, in cmd or PowerShell:

```bat
.\tabula.exe -http :8033 -console 127.0.0.1
```

**`-http :8033` matters**: without it, tabula
listens on `localhost` only, and only the machine running it can open it.

On the machine itself, open <http://localhost:8033>.

### 4. Open it from a tablet or a phone

1. Put the tablet on **the same network** as the laptop (the same Wi-Fi, not
   a guest Wi-Fi, not mobile data).
2. Find the laptop's address (see [below](#what-address-do-i-type-on-the-tablet)),
   for instance `192.168.1.20`, and open `http://192.168.1.20:8033` on the
   tablet. The page should say **No access**: the tablet reaches tabula,
   it just has no role yet.
3. On the laptop, open the **Access** page, add a person with the role
   **engineer** (or **viewer**, or **musician** with their bus), scan the
   **QR code** with the tablet and tap **Connect**. The code works once; the
   tablet remembers it. If it cannot scan, open the short address shown next
   to the QR code and type the 8 digits. (`http://localhost:8033/#/access/tablet` adds an
   engineer named *Tablet* and shows the QR code first, as the launcher does.)

That is the normal way: the machine running tabula is the engineer, every
other device gets its role from a code (see [access](access.md)). For a quick
test at home, `-guest engineer` gives full control to every device on the
network without a link:

```sh
./tabula -http :8033 -console 127.0.0.1 -guest engineer
```

Do not use it at a gig: anyone on the Wi-Fi could move the console.

## FAQ

### The tablet cannot open the page at all (it spins, or "can't connect")

Check, in this order:

1. **tabula listens only on localhost.** Look at the `GUI url=` line it
   prints when it starts. `http://127.0.0.1:8033` means it was started
   without `-http :8033`: stop it (Ctrl-C) and start it again with it. With
   `-http :8033` the line reads `http://[::]:8033`, which means *every
   address of this machine*: it is not the address to type on the tablet.
2. **The firewall blocks it.**
   - *macOS*: the first time tabula listens on the network, macOS asks
     *Do you want the application "tabula" to accept incoming network
     connections?*: click **Allow**. Missed it, or clicked Deny? Open
     *System Settings → Network → Firewall → Options*, find `tabula` and set
     it to *Allow incoming connections* (or add it with **+**).
   - *Windows*: Windows Defender Firewall asks the first time: tick
     **Private networks** and click **Allow access**. If the network is set
     as *Public* (often the case on a new Wi-Fi), either set it to *Private*
     (*Settings → Network & Internet → Wi-Fi → the network → Private
     network*), or allow tabula on public networks too
     (*Windows Security → Firewall & network protection → Allow an app
     through firewall*).
   - *Linux*: usually nothing to do; with `ufw` on, `sudo ufw allow 8033/tcp`
     and `sudo ufw allow 8443/tcp` (HTTPS, when started with `-https :8443`).
3. **The tablet is not on the same network.** A guest Wi-Fi, a mobile hotspot
   in between or Wi-Fi isolation (*AP isolation*, *client isolation*, common
   in hotels and some venues) keeps devices from seeing each other. Try from
   another device; at a gig, bring your own Wi-Fi router.
4. **The address is wrong.** The laptop's address can change from one day
   to the next; see the next question.

### What address do I type on the tablet?

The laptop's address on the network the tablet uses, with `:8033` at the
end: `http://192.168.1.20:8033`. tabula does not print it in its log; the
easiest is the **Access** page, whose QR codes carry it, so a
scanned code always has the right one. To find it by hand:

- *macOS*: *System Settings → Wi-Fi → Details…* next to the network, or in
  a Terminal `ipconfig getifaddr en0` (Wi-Fi on most Macs; `en1` on some).
- *Windows*: `ipconfig` in a terminal, the *IPv4 Address* of the Wi-Fi (or
  Ethernet) adapter.
- *Linux*: `hostname -I`, or `ip -4 addr`.

The laptop's name works too, on most phones and tablets: `http://my-mac.local:8033`
(on a Mac, the name is in *System Settings → General → Sharing → Local
hostname*). Some older Android devices, and some Wi-Fi networks, do not
answer `.local` names: use the IP address then.

### The browser says "Your connection is not private"

That is expected on the engineer's tablet when tabula is started with
`-https`, as the demo launchers do: its code leads to HTTPS, with a certificate
tabula makes itself. In Chrome tap **Advanced**, then **Proceed**;
in Safari **Show Details**, then **visit this website**. See
[HTTPS on the engineer's devices](access.md#https-on-the-engineers-devices),
which also says how to do without.

### The tablet shows "No access"

It reaches tabula, but has no role: by default, a device not connected
gets none. Add an **engineer** (or viewer) on the **Access** page
of the laptop and scan the QR code with the tablet, or start tabula with
`-guest viewer` (anyone on the network can watch) or `-guest engineer`
(anyone can change everything; for a test at home only).

### It asks for a password I never set (or forgot)

An engineer password was set on the Access page (it is kept in
`access.json`, next to where tabula was started). There is no default
password. To remove it, stop tabula and run, in the same folder:

```sh
./tabula -reset-password
```

The links are kept; the laptop is the engineer again. See
[engineer password](access.md#engineer-password).

### tabula says "Not connected" / does not find the emulator

- `tabula-emu` must be running, in its own terminal, **before** or while
  tabula starts; tabula asks again every few seconds until it answers.
- With the emulator on the same machine, use `-console 127.0.0.1`. The
  **Connect** page can also find it: **Find consoles** lists the consoles and
  emulators on the network.
- With a real console: the laptop must be on the console's network (cable
  or Wi-Fi), and the console's IP address is in *Setup → Network*.

### Everything is grey, I cannot move a fader

tabula starts **read-only**, so that nothing moves on a real console by
accident. Click **READ-ONLY · Arm** in the top bar to arm the writes (it asks for a confirmation).
Musicians' in-ear pages are not concerned: they change their mix without it.

### "tabula does not answer to the name…" when I open it by a name

tabula answers to IP addresses, `localhost` and this machine's own name
(and `name.local`). For another name (a DNS name on the band's network, a
reverse proxy), start it with `-allowed-hosts that.name`.

### Where is the log?

In the terminal, and in `sessions/tabula.log` next to where tabula was
started (`-log` puts it elsewhere). Its first line has the version and the
command line. The **Connect** page says where it is, under *This tabula*.

### Port 8033 is already used

Another tabula (or another program) is running on it: stop it, or use
another port, `-http :8040`, and open `http://address:8040`.

### What do I install to record the audio tracks?

The console's moves are recorded with nothing else. The audio of the
console's USB card needs a recorder program: `arecord` on Linux (usually
there already), ffmpeg on macOS and Windows, which comes in the archive;
plus the card's driver on Windows and the microphone permission on macOS
and Windows. See
[what to install to record the audio](recording-setup.md), and test it at
home first: recording the card on macOS and Windows has not been tried yet.

### Every option

`./tabula -h` and `./tabula-emu -h` list them. The [home page](index.md)
explains the main ones, and [every page of the GUI](gui.md) is described.

Still stuck? Open an [issue](https://github.com/yoda-jm/tabula/issues) with
your system, the command line, and the first lines of the log.
