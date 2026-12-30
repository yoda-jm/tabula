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
with it, that machine included. Other devices are connected with a **QR
code** the engineer shows for their person; the others get the guest
role, none by default (`-guest viewer` lets anyone on the network watch,
`-guest engineer` gives everyone full control as before).

## At a gig

1. Start `tabula` so the whole network can reach it, connected to the
   console:

   ```sh
   tabula -http :8033 -console 192.168.1.62
   ```

2. On the **Access** page, add each musician: their name and
   the bus of their in-ear mix (the list shows the bus names from the
   console). Viewers and a second engineer device (a tablet at front of
   house) are added with their role.
3. Show the **QR code**: the musician scans it with their phone and taps
   **Connect**, which opens their mix. The code is used up, and the page
   says which device took it. The phone remembers the access (a cookie);
   the musician does not need a code again.
   A tablet that cannot scan opens the short address shown next to the QR
   code (`http://192.168.1.20:8033/c`) in its browser and types the 8 digits.
4. For another device of the same person, **Connect a device** shows
   another code.

![The Access page: settings, the engineer password, the people with their devices, and the QR code that connects one more](img/access-page.png)

Codes hold the address of this machine: when the
laptop has several addresses (Wi-Fi and Ethernet), pick the one the phones
use in **QR codes use**.

**Phones that stay connected at another venue.** A venue's network can give
the laptop another IP address than at the last show. A phone keeps its
access for the address it was connected with: at another one, it needs a
new code. When the laptop's name answers on the network
(`actarus.local`: avahi on Linux, Bonjour on macOS, Windows 10 and later),
codes use it instead, and phones stay connected whatever address the laptop
gets. tabula checks it before offering it: it asks the network for the name,
the way phones do, and uses it only if the answer is an address of this
machine (checked again every minute; when tabula listens on all its
addresses, `-http :8033`). **QR codes use the laptop's name** switches
between the name and the IP address: a phone that cannot open `.local` names
(some older Android phones, a Wi-Fi that blocks them) needs the IP address.
The choice is remembered by the browser.

## HTTPS on the engineer's devices

Started with `-https` as well as `-http`, `tabula` also serves its pages over
HTTPS:

```sh
tabula -http :8033 -https :8443 -console 192.168.1.62
```

There is nothing to install, and it needs no Internet: `tabula` makes its own
certificate at the first start. Without `-https`, everything uses plain HTTP.

- **An engineer's code** leads to HTTPS (`https://192.168.1.20:8443/…`), so
  what gives that tablet full control cannot be read on the Wi-Fi. **The
  sign-in page** on another device offers the encrypted page before it asks
  for the password.
- **The browser warns** that the connection is not private, because nobody
  it knows vouches for the certificate. In Chrome: **Advanced**, then
  **Proceed**. In Safari: **Show Details**, then **visit this website**.
  Chrome remembers it for a week, for that address: it warns again after
  that, and at a venue where the laptop's address is another one (not when
  codes use the laptop's name). How long Safari remembers it is not
  documented by Apple.
- **Musicians and viewers** stay on plain HTTP: they scan and connect
  without a warning. Somebody listening to the Wi-Fi could take over a
  musician's access: their in-ear mix, nothing more.
- **If a device cannot get past the warning**, untick **Engineers' codes use
  HTTPS** on the Access page and scan again: that code uses plain HTTP.
- The machine running `tabula` keeps using `http://localhost:8033`: nothing
  leaves it.
- A device connected over HTTPS is not connected over HTTP, and the other
  way round: the browser never sends the first one's cookie in clear.

**What it does not protect from.** It keeps the traffic from being read, not
from somebody who pretends to be `tabula`: with a certificate of their own
they get the same warning, and the browser cannot tell the two apart. That
takes an attack on the network during the show, not only listening. The best
protection is a Wi-Fi of the band's own, with a password the audience does
not have.

The certificate is in `https.pem`, next to `access.json`, readable by its
owner only since it holds the key. It is kept from one start to the next, and
replaced when it is about to expire (after a bit more than two years: iPhones
and iPads refuse longer ones). Deleting it makes a new one, and browsers warn
again.

Two flags say where `tabula` serves its pages:

```sh
tabula -http :8033                  # HTTP only
tabula -http :8033 -https :8443     # HTTP, and HTTPS on port 8443
tabula -http :8033 -https auto      # the same, or HTTP only when 8443 is taken
```

A port given by hand must be free, or `tabula` does not start. The demo
launchers use `-https auto`. With
a domain name and a certificate browsers trust, put both the certificate and
its key in one PEM file: `-https-cert my.pem -allowed-hosts tabula.example.com`.
There is no warning then, when the devices open it by that name: the QR codes
still use the laptop's address or `.local` name. Renewing that file, and
making the name lead to the laptop at each venue, are up to you.

## The musician's page

![A musician's in-ear mix on a phone](img/in-ear-mix.png)

The page is a small desk filling the phone's screen:

- One column per source sending to their bus: its name and colour as on the
  console, its meter, a tall fader for its level in the mix, and **MUTE**
  (the send's switch; lit red when the source is out of the mix).
- The faders move by dragging anywhere along them, never jumping to the
  finger, so a tap on stage does not blast the mix; a longer travel means
  finer steps.
- **My volume**, always on the right and down to the bottom of the screen, is the
  fader and mute of their bus, with its meter.
- The bar under the sources, which stops before **My volume**, shows every
  source in its colour (and its name on a wide screen), with a frame around
  those in view: drag along it to slide through the sources. Swiping over the
  names and buttons scrolls too, but a swipe over a fader moves the fader.
- On a phone on its side, everything fits the height: **MUTE** sits beside
  each fader, and the mix's name and **Options** beside the bar.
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
  it, which needs HTTPS: musicians' codes use plain HTTP, so set the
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

The Access page says, for each person, each of their devices and each
signed-in device, whether a page is
open with it now (*Online*, with the address of the device) or when it was
last seen, and the *People and their devices* card counts the people online: at the soundcheck, you
see whose phone has its in-ear page open. An open page keeps a connection
to `tabula`; a phone that closes it, or whose screen locks for long, goes
offline. A phone that drops off the Wi-Fi sends nothing more: on Linux,
`tabula` closes its connection once 20 s of data go unanswered, so it shows
offline within half a minute (elsewhere the system takes longer). *Last
seen* of a device is remembered when `tabula` stops, to within an hour. Devices open without being connected (with
`-guest viewer`) are listed by address.

## Codes and devices

A code connects **one device**. Nothing is asked of the musician, no account
and no email. The device is then listed under their name: *Safari on
iPhone*, *Chrome on Android*.

- A code works once, within 15 minutes. Opening it uses nothing up, only
  **Connect** does: a phone or a messaging app may open a link by itself to
  preview it.
- **Without scanning**: the 8 digits next to the QR code are the same code,
  to type at the address shown there, `/c` (*Type a code* on the "no access"
  page leads there too). Whichever is used first uses up both. A click on
  the QR code fills the screen with it, which helps a camera that focuses
  badly up close.
- Digits are easier to guess than a link, so wrong ones are limited: after 5
  in a row a device waits 30 seconds, then twice as long after each further
  one, and all devices together get 30 a minute. Trying without a break, that
  leaves about one chance in 220,000 for each code shown, an engineer's
  included. Somebody doing so on the Wi-Fi keeps others from typing codes
  meanwhile (the log says from which address); the QR code still works.
  Behind a reverse proxy, all devices count as one.
- When a code is used, the page says by which device, at once: if it is not
  the right one, disconnect it and show another code.
- Scan with the phone's **camera**, which opens the usual browser. A QR
  scanner (the one of the iPhone's Control Centre) or a messaging app may
  open the page in a browser of its own and forget it when closed: the code
  is used up, and the phone needs another one.
- **Disconnect** ends one device at once, its open pages included; the
  person's other devices stay connected. It comes back only with a new code.
- **Disconnect all of Theo's devices** (with two or more) ends them all.
  An engineer connected with a code keeps the device in use: *Disconnect
  all the others*.
- A device that leaves (**Options → Leave**) goes from the list. A phone
  whose browser data is cleared needs a new code. A person keeps 50 devices
  at most, the one unused for the longest goes.

**Links made by tabula 0.4 or older** could be opened by any number of
devices. They connect nobody any more, printed QR codes included. The phones
that opened one stay connected, and are listed once they load the page.
Those that have not done so within 30 days of the update are disconnected,
and so are they when one of the person's devices is disconnected, or with
**End the old link now**. Until then the page says when an old link was last
used by something not listed.

## Managing people

- **Delete** removes a person and disconnects their devices at once: their
  pages stop and show "no access".
- Accesses are kept in `access.json` (or the file given with `-access`),
  readable by its owner only since it holds the secrets. For a device it
  keeps the browser and system, the dates and a hash of its cookie, not its
  address.
- Changes made by a person are recorded with their name (`web Theo`) in
  [recorded sessions](recording.md), so a replay shows who moved what.

## Engineer password

Without a password, whoever uses the machine running `tabula` has full
control. Set one in **Engineer password** on the Access page (8 characters
or more) and every browser has to sign in with it to be the engineer, the
machine itself included; a browser stays signed in (a cookie) until it
signs out.

![The engineer password and the signed-in devices on the Access page](img/access-password.png)

- A browser without access shows the sign-in page: the engineer types the
  password there. Musicians and viewers still use their codes (and so do
  other engineers added on the page).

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
  seconds, then twice as long after each further one. All devices together
  get 30 wrong passwords a minute, except the machine running `tabula`: a
  device that keeps guessing does not lock the engineer out of it.
- The password is kept as a salted hash (PBKDF2-SHA256) in `access.json`,
  never in clear.
- **Lost it?** Stop `tabula` and run `tabula -reset-password` (with the same
  `-access` file if you use one): the password and the signed-in devices are
  removed, the people are kept, and the machine is the engineer again.
- A password and `-guest engineer` (everyone is the engineer) do not go
  together: `tabula` refuses to start with both, and the Access page does
  not offer the password then.
- **Behind a reverse proxy on the same machine**, set a password: every
  request then comes from this machine, so without one every visitor
  would be the engineer. The wrong passwords are counted for the proxy as
  one device: five wrong ones by anybody make everybody wait.

## Security

On the local network, `tabula` uses plain HTTP, except for the engineer's
devices when it is started [with HTTPS](#https-on-the-engineers-devices). Anyone able to read the network traffic has the access of the
devices they see over plain HTTP (the password included, when signing in
there), and a code that works once does not change that; disconnect a device
to revoke it. Without
an engineer password, every request from the machine itself is the
engineer's: anyone at the laptop has full control, and behind a reverse
proxy on that machine (to add HTTPS, say) **every** request comes from the
machine itself, so every device would be the engineer: set a password
then. In any case, do not expose `tabula` beyond the band's network (no port
forwarding). An engineer's device or a session from another device controls
the console and the recordings but cannot make `tabula` run a program of
its choice: a custom audio recorder command is only accepted from the
engineer on the machine itself (signed in there when a password is set;
behind a reverse proxy, from any engineer).

**Other sites.** A web page of any site open in a browser of the laptop
sends its requests from the laptop too. `tabula` refuses what such a page
could do with it:

- A request that changes something (a write, a code, the password, the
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
