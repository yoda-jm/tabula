---
title: Access for musicians and viewers
---

# Access: in-ear mixes for musicians, viewers

One `tabula` serves every device of the band at once. Each device gets a
role:

| Role | Sees | Changes |
|---|---|---|
| **engineer** | everything | everything (once writes are armed) |
| **musician** | their in-ear mix | the sends to their bus from every channel, aux input and FX return, and their bus volume and mute |
| **viewer** | everything | nothing |
| none | a "no access" page (or the sign-in page) | nothing |

The machine running `tabula` is the engineer, unless an
[engineer password](#engineer-password) is set: then every browser signs in
with it, that machine included. Other devices get their role from an
**access link** the engineer makes for them; without one they get the guest
role, none by default (`-guest viewer` lets anyone on the network watch,
`-guest engineer` gives everyone full control as before).

## At a gig

1. Start `tabula` so the whole network can reach it, connected to the
   console:

   ```sh
   tabula -http :8033 -console 192.168.1.62
   ```

2. On the **Access** page, make a link for each musician: their name and
   the bus of their in-ear mix (the list shows the bus names from the
   console). Viewers and a second engineer device (a tablet at front of
   house) get links of their role.
3. Show the link's **QR code**: the musician scans it with their phone,
   which opens their mix. The phone remembers the access (a cookie); the
   musician does not need the link again.

![The Access page: settings, the engineer password, a new link, and the people with the devices each one connected](img/access-page.png)

Links are made of the address of this machine and a secret: when the
laptop has several addresses (Wi-Fi and Ethernet), pick the one the phones
use in **Links use**.

**Links that survive a new IP address.** A venue's network can give the
laptop another IP address than at the last show, and links made with the
old one stop working. When the laptop's name answers on the network
(`actarus.local`: avahi on Linux, Bonjour on macOS, Windows 10 and later),
links use it instead, and keep working whatever address the laptop gets.
tabula checks it before offering it: it asks the network for the name, the
way phones do, and uses it only if the answer is an address of this
machine (checked again every minute; when tabula listens on all its
addresses, `-http :8033`). **Links use the laptop's name** switches between
the name and the IP address: a phone that cannot open `.local` names (some
older Android phones, a Wi-Fi that blocks them) needs the IP address. The
choice is remembered by the browser. A phone that scanned a link once
keeps its access (a cookie per address: a phone that used the IP link and
then opens the name link signs in again with the link).

## The musician's page

![A musician's in-ear mix on a phone](img/in-ear-mix.png)

The page is a small desk filling the phone's screen:

- One column per source sending to their bus: its name and colour as on the
  console, its meter, a tall fader for its level in the mix, and **MUTE**
  (the send's switch; lit red when the source is out of the mix).
- The faders move by dragging anywhere along them, never jumping to the
  finger, so a tap on stage does not blast the mix; a longer travel means
  finer steps.
- **My volume**, always on the right, is the fader and mute of their bus,
  with its meter.
- The bar at the bottom shows every source in its colour, with a frame
  around those in view: drag along it to slide through the sources. Swiping
  over the names and buttons scrolls too, but a swipe over a fader moves the
  fader.
- Two linked channels (a stereo keyboard, two guitar mics) are one column:
  the console keeps the sends of a linked pair in step.
- **★** keeps a source on the left (their own voice, the bass…), remembered
  on the phone. Sources without a name are hidden (**Options → Show unnamed
  sources** shows them).
- A stereo in-ear mix (two linked buses) has a pan per source; the
  musician changes the odd bus and the console moves the other one. A
  swipe across the pans scrolls the desk like anywhere else, without moving
  them: **tap a pan** to open a wide slider (with **Centre**) to change it.
  With a mouse a pan is also dragged sideways, nudged with the arrow keys,
  centred with a double click. A stereo source keeps the pans set on the
  console. **My volume** and its
  mute move both buses, also when the console does not link their faders
  (*Config → link fader and mute* off).
- Linking or unlinking the musician's bus on the console is followed at
  once: the page shows the pair (or the one bus) and stays usable, without
  a reload.
- **Options → Keep the screen on** holds as long as the page is open (and
  comes back when the phone shows the page again), when the browser allows
  it, which needs HTTPS: over plain HTTP on the local network, set the
  phone's screen timeout instead.
- When the phone loses `tabula`, a red bar says *Connection lost —
  reconnecting…* and the meters go blank; the page comes back by itself.
- **Options → Leave** forgets the access on that phone.

Musicians change their mix **even when writes are not armed** on the
engineer's side, as long as **Musicians can change their mix** is on (the
default) on the Access page. Turning it off makes every musician page
read-only at once. The engineer can see any mix as its musician does on the
**In-ears** page.

A musician cannot change anything else: not the send taps (pre/post), not
another musician's mix, not the channels themselves. `tabula` checks every
write, so this holds for anything talking to its API, not only its pages.

## Who is online

The Access page says, for each link, each device that opened it and each
signed-in device, whether a page is
open with it now (*Online*, with the address of the device) or when it was
last seen, and the *People and their devices* card counts the people online: at the soundcheck, you
see whose phone has its in-ear page open. An open page keeps a connection
to `tabula`; a phone that closes it, or whose screen locks for long, goes
offline. A phone that drops off the Wi-Fi sends nothing more: on Linux,
`tabula` closes its connection once 20 s of data go unanswered, so it shows
offline within half a minute (elsewhere the system takes longer). *Last
seen* of a device is remembered when `tabula` stops, to within an hour. Devices open without a link (with
`-guest viewer`) are listed by address.

## Devices

Each phone, tablet or browser that opens a link becomes a device of that
person, listed under their name: *Safari on iPhone*, *Chrome on Android*.
Nothing is asked of the musician, no account and no email.

- **Disconnect** ends one device at once, its open pages included; the
  person's other devices stay connected.
- **Disconnect all of Theo's devices** (with two or more) ends them all.
  An engineer using a link keeps the device in use: *Disconnect all the
  others*.
- Both ask whether to **replace the link** too, ticked by default: the old
  link and its QR code then open nothing, so the device cannot come back
  with them. Untick it to keep the link, for a printed QR code, or a phone
  that is only being tidied away: whoever has the link can connect again.
- A device that leaves (**Options → Leave**) goes from the list. A browser
  that forgets its cookies (a private window) is a new device each time;
  a link keeps 50 devices at most, the one unused for the longest goes.
- A phone that opened its link with an older `tabula` stays connected, and
  is listed the next time it loads the page.

## Managing links

- **Delete** ends an access at once: the pages opened with it stop and show
  "no access".
- Accesses are kept in `access.json` (or the file given with `-access`),
  readable by its owner only since it holds the secrets. For a device it
  keeps the browser and system, the dates and a hash of its cookie, not its
  address.
- Changes made through a link are recorded with its name (`web Theo`) in
  [recorded sessions](recording.md), so a replay shows who moved what.

## Engineer password

Without a password, whoever uses the machine running `tabula` has full
control. Set one in **Engineer password** on the Access page (8 characters
or more) and every browser has to sign in with it to be the engineer, the
machine itself included; a browser stays signed in (a cookie) until it
signs out.

![The engineer password and the signed-in devices on the Access page](img/access-password.png)

- A browser without access shows the sign-in page: the engineer types the
  password there. Musicians and viewers still use their links, which work
  as before (and so do engineer links).

  ![The sign-in page on a phone](img/sign-in.png)

- Setting the password signs in the browser that sets it, so the engineer
  is not locked out.
- **Signed-in devices** lists the browsers signed in with the password
  (named after the browser, its system and its address); **Sign out** ends
  one at once, its pages included, and **Sign out all the others** all but
  this browser. **Sign out** in the top bar ends the
  session of this browser.
- Changing the password (it needs the current one) or removing it signs out
  every other device.
- Wrong passwords are slowed down: after 5 in a row a device waits 30
  seconds, then twice as long after each further one.
- The password is kept as a salted hash (PBKDF2-SHA256) in `access.json`,
  never in clear.
- **Lost it?** Stop `tabula` and run `tabula -reset-password` (with the same
  `-access` file if you use one): the password and the signed-in devices are
  removed, the links are kept, and the machine is the engineer again.
- A password and `-guest engineer` (everyone is the engineer) do not go
  together: `tabula` refuses to start with both, and the Access page does
  not offer the password then.
- **Behind a reverse proxy on the same machine**, set a password: every
  request then comes from this machine, so without one every visitor
  would be the engineer. The wrong passwords are counted for the proxy as
  one device: five wrong ones by anybody make everybody wait.

## Security

`tabula` uses plain HTTP on the local network. Anyone holding a link, or
able to read the network traffic, has that access (the password included,
when signing in from another device); delete a link to revoke it, or
disconnect a device and replace the link. Without
an engineer password, every request from the machine itself is the
engineer's: anyone at the laptop has full control, and behind a reverse
proxy on that machine (to add HTTPS, say) **every** request comes from the
machine itself, so every device would be the engineer: set a password
then. In any case, do not expose `tabula` beyond the band's network (no port
forwarding). An engineer link or a session from another device controls
the console and the recordings but cannot make `tabula` run a program of
its choice: a custom audio recorder command is only accepted from the
engineer on the machine itself (signed in there when a password is set;
behind a reverse proxy, from any engineer).

**Other sites.** A web page of any site open in a browser of the laptop
sends its requests from the laptop too. `tabula` refuses what such a page
could do with it:

- A request that changes something (a write, a link, the password, the
  recorder) coming from a page of another site is refused: the browser says
  where a request comes from (`Sec-Fetch-Site`, `Origin`). Requests without
  those headers, from `curl` or a script, are not browser pages and pass.
- `tabula` answers only to the names it knows: IP addresses, `localhost`,
  this machine's name (and `name.local`). A site could otherwise make its own
  name lead to the laptop (DNS rebinding) and read the answers as if it were
  `tabula`. To open it by another name (a DNS name on the band's network, a
  reverse proxy's), start it with `-allowed-hosts tabula.lan`; any other
  name gets a page saying so.

See the [HTTP API](API.md#access) for the endpoints.
