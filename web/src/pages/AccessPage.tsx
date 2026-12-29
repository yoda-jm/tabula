// Access: the engineer adds each musician with their own in-ear mix, and
// viewers or other engineers with their role. A QR code shown for a person
// connects one device of theirs, then is used up: the next device needs
// another one. The devices are listed under their person, to disconnect one,
// or all of them. The engineer password, when set, signs browsers in as the
// engineer (this machine included); they are listed as signed-in devices.
// Each says whether a page is open with it now, or when it was last seen.
//
// #/access/tablet, the page the demo launchers open, starts with a card to
// connect a tablet: a code for the engineer named Tablet (added the first
// time) and the address it opens.

import { useCallback, useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { CertificateNote } from "../components/CertificateNote";
import { ConfirmDialog } from "../components/shell";
import { ROLE_LABELS, codeBase, linkBase } from "../lib/access";
import type { AccessStatus, Device, Grant, Invite, Online, Presence, Role } from "../lib/api";
import { accessApi, api } from "../lib/api";
import { usePersistent } from "../lib/route";
import { ALL_STRIPS } from "../lib/strips";
import { prettyText } from "../lib/values";
import { useOnline, useValue } from "../store/hooks";
import { store } from "../store/store";

const BUSES = ALL_STRIPS.filter((s) => s.kind === "bus");

/** TABLET is the name of the engineer the tablet card adds and connects tablets to. */
export const TABLET = "Tablet";

/** tabletGrant is the engineer of the tablet card: the last one named Tablet. */
export function tabletGrant(grants: Grant[]): Grant | undefined {
  return grants.filter((g) => !g.session && g.role === "engineer" && g.name === TABLET).at(-1);
}

export function AccessPage({ tablet = false }: { tablet?: boolean }) {
  const [st, setSt] = useState<AccessStatus | null>(null);
  const [error, setError] = useState("");
  const [ip, setIp] = useState(""); // the address codes use when not the machine's name
  const [byName, setByName] = usePersistent("tabula.access.byName", true);
  const [secure, setSecure] = usePersistent("tabula.access.https", true); // the engineers' codes
  const [shown, setShown] = useState<Shown | null>(null); // the code on screen
  const [removing, setRemoving] = useState<Grant | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null); // devices to disconnect
  const live = useOnline();
  const online = live ?? st?.online;

  const asked = useRef(0);
  const refresh = useCallback(() => {
    // the first list takes a moment (the laptop's name is looked up): one
    // asked before a person was added must not replace the one asked after
    const n = ++asked.current;
    accessApi.list().then(
      (s) => {
        if (n !== asked.current) return;
        setSt(s);
        setError("");
      },
      (e: Error) => n === asked.current && setError(e.message),
    );
  }, []);
  // a device that connects, or leaves, changes the list
  const known = live ? [...Object.keys(live.grants), ...Object.keys(live.devices)].sort().join() : "";
  useEffect(refresh, [refresh, known]);
  useEffect(() => {
    if (st && !st.urls.includes(ip) && st.urls.length) setIp(st.urls[0]);
  }, [st, ip]);

  const base = (st && linkBase(st, byName, ip)) || (typeof window === "undefined" ? "" : window.location.origin);
  const people = st?.grants.filter((g) => !g.session) ?? [];
  const sessions = st?.grants.filter((g) => g.session) ?? [];
  const peopleOnline = people.filter((g) => (online?.grants[g.id]?.streams ?? 0) > 0).length;
  const setWrite = (on: boolean) =>
    accessApi.settings(on).then(setSt, (e: Error) => store.toast(e.message, "error"));
  const remove = (g: Grant) =>
    accessApi.remove(g.id).then(refresh, (e: Error) => store.toast(e.message, "error"));

  const show = (g: Grant, v: Invite) =>
    setShown({ grant: g.id, token: v.token, before: g.devices?.map((d) => d.id) ?? [] });
  const showCode = (g: Grant) =>
    accessApi.invite(g.id).then(
      (v) => {
        show(g, v);
        refresh();
      },
      (e: Error) => store.toast(e.message, "error"),
    );
  const disconnect = ({ grant, device }: Ending) =>
    accessApi.disconnect(grant.id, device?.id).then(refresh, (e: Error) => {
      store.toast(e.message, "error");
      refresh(); // it may have left by itself meanwhile
    });

  return (
    <div className="page access">
      <h2>Access</h2>
      <p className="muted">
        {st?.password
          ? "Every browser, this machine included, signs in with the engineer password to have full control. "
          : "This machine has full control. "}
        Other devices connect with a QR code made here for their person: musicians get their own in-ear mix only, viewers see everything and change nothing.
      </p>
      {error && <p className="banner error">{error}</p>}
      {st && !st.reachable && (
        <p className="warn-box">
          tabula only listens on this machine, so phones cannot reach it. Start it with <code>-http :8033</code> to
          serve the whole network.
        </p>
      )}
      {st && tablet && <TabletCard st={st} ip={ip} secure={secure} onAdded={refresh} />}
      {st && (
        <section className="card section">
          <header className="section-head">
            <h3>Settings</h3>
          </header>
          <label className="check">
            <input type="checkbox" checked={st.musicians_can_write} onChange={(e) => void setWrite(e.target.checked)} />{" "}
            Musicians can change their mix (even when writes are not armed here)
          </label>
          <p className="muted">
            Devices not connected here: {ROLE_LABELS[st.guest].toLowerCase()} (set with <code>-guest</code>).
            {online && online.guests.length > 0 && <> Open now without being connected: {online.guests.join(", ")}.</>}
          </p>
          {st.name_url && (
            <label className="check">
              <input type="checkbox" checked={byName} onChange={(e) => setByName(e.target.checked)} /> QR codes use the laptop's
              name, <code>{new URL(st.name_url).host}</code>, instead of its IP address
            </label>
          )}
          {st.reachable && (
            <p className="muted">
              {!st.name_url
                ? "The laptop's name does not answer on the network (no avahi or Bonjour running on it): QR codes use its IP address, and a venue that gives the laptop another one means connecting the phones again."
                : byName
                  ? "Phones connected with the name stay connected when a venue gives the laptop another IP address. A phone that cannot open it (some older Android phones, a Wi-Fi that blocks such names) needs a code with the IP address: untick to show those."
                  : "QR codes use the IP address: a venue that gives the laptop another one means connecting the phones again."}
            </p>
          )}
          {st.reachable && !st.https_port && (
            <p className="muted">
              Engineers' devices use plain HTTP too, which can be read on the Wi-Fi. Start tabula with <code>-https :8443</code> for their
              codes and the sign-in page to use HTTPS.
            </p>
          )}
          {st.reachable && st.https_port && (
            <>
              <label className="check">
                <input type="checkbox" checked={secure} onChange={(e) => setSecure(e.target.checked)} /> Engineers' codes use HTTPS: what
                their device sends cannot be read on the Wi-Fi
              </label>
              <p className="muted">
                Their browser warns the first time that it does not know tabula, and again now and then (Chrome: after a week). If a device cannot get past it, untick and scan again. Musicians'
                and viewers' codes use plain HTTP, without a warning.
              </p>
            </>
          )}
          {(!st.name_url || !byName) && st.urls.length > 1 && (
            <label className="form-field">
              <span className="field-label">QR codes use</span>
              <select className="select" value={ip} onChange={(e) => setIp(e.target.value)}>
                {st.urls.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}
      {st && <PasswordCard st={st} onChange={setSt} />}
      {st && (st.password || sessions.length > 0) && (
        <Sessions sessions={sessions} current={st.current} online={online} onChange={refresh} />
      )}
      <NewAccess
        onAdded={(g) => {
          if (g.invite) show(g, g.invite);
          refresh();
        }}
      />
      {st && (
        <section className="card section">
          <header className="section-head">
            <h3>People and their devices</h3>
            {people.length > 0 && <span className="muted">{peopleOnline} online</span>}
          </header>
          {people.length === 0 && <p className="muted">Nobody yet.</p>}
          <ul className="grants">
            {people.map((g) => (
              <li key={g.id} className="grant">
                <div className="grant-head">
                  <strong>{g.name}</strong>
                  <span className="muted">
                    {ROLE_LABELS[g.role]}
                    {g.role === "musician" && g.bus ? <BusName n={g.bus} /> : null}
                  </span>
                  <OnlineTag p={online?.grants[g.id]} />
                </div>
                <div className="grant-actions">
                  <button type="button" className="btn" onClick={() => (isWaiting(g, shown) ? setShown(null) : void showCode(g))}>
                    {isWaiting(g, shown) ? "Hide the code" : "Connect a device"}
                  </button>
                  <button type="button" className="btn danger-text" onClick={() => setRemoving(g)}>
                    Delete
                  </button>
                </div>
                {shown?.grant === g.id &&
                  (g.invite?.token === shown.token ? (
                    <Code invite={g.invite} base={codeBase(base, g.role, st?.https_port, secure)} onExpired={refresh} />
                  ) : (
                    <CodeDone grant={g} before={shown.before} />
                  ))}
                {g.token_until && <OldLink grant={g} onEnd={() => accessApi.endOldLink(g.id).then(refresh, (e: Error) => store.toast(e.message, "error"))} />}
                <Devices grant={g} current={st.current_device} online={online} onEnd={(device) => setEnding({ grant: g, device })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {removing && (
        <ConfirmDialog
          title={`Delete the access of ${removing.name}?`}
          confirm="Delete"
          onConfirm={() => {
            void remove(removing);
            setRemoving(null);
          }}
          onCancel={() => setRemoving(null)}
        >
          All their devices are disconnected at once.
        </ConfirmDialog>
      )}
      {ending && (
        <DisconnectDialog
          ending={ending}
          current={st?.current_device}
          onConfirm={() => {
            void disconnect(ending);
            setEnding(null);
          }}
          onCancel={() => setEnding(null)}
        />
      )}
    </div>
  );
}

/** Ending is what the engineer asked to disconnect: one device of a person, or all of them. */
interface Ending {
  grant: Grant;
  device?: Device;
}

/** Shown is the code on screen, and the devices its person had before it. */
interface Shown {
  grant: string;
  token: string;
  before: string[];
}

const isWaiting = (g: Grant, shown: Shown | null) => shown?.grant === g.id && g.invite?.token === shown.token;

/** useLeft counts down the minutes a code has left, and calls onExpired once at the end. */
function useLeft(invite: Invite | undefined, onExpired: () => void): number {
  const seconds = invite?.left ?? 0;
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (!invite) return;
    const end = performance.now() + seconds * 1000;
    setLeft(seconds);
    const timer = setInterval(() => {
      const s = (end - performance.now()) / 1000;
      setLeft(Math.max(s, 0));
      if (s > -1) return; // past the end for the server too
      clearInterval(timer);
      onExpired();
    }, 1000);
    return () => clearInterval(timer);
  }, [invite, seconds, onExpired]);
  return Math.ceil(left / 60);
}

/** CodeDone says what became of the code that was on screen: who used it up, or nobody in time. */
export function CodeDone({ grant, before }: { grant: Grant; before: string[] }) {
  const d = grant.devices?.filter((x) => !before.includes(x.id)).at(-1);
  if (!d) return <p className="muted code">The code does not work any more. Connect a device shows a new one.</p>;
  const at = new Date(d.created).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <p className="code code-used" role="status">
      <strong>{d.name}</strong> connected at {at}. Not {grant.name}'s? Disconnect it below.
    </p>
  );
}

/** OldLink says that phones connected by an older tabula are still let in, without being listed. */
export function OldLink({ grant, onEnd }: { grant: Grant; onEnd(): void }) {
  const day = (t: string) => new Date(t).toLocaleDateString();
  return (
    <div className="old-link">
      <span className="muted">
        Phones that opened {grant.name}'s old link stay connected, and are listed once they load the page. Those not listed by{" "}
        {day(grant.token_until!)} are disconnected.
        {grant.seen && ` Last used without being listed: ${day(grant.seen)}.`}
      </span>
      <button type="button" className="btn" onClick={onEnd}>
        End the old link now
      </button>
    </div>
  );
}

/** Code shows a code that connects one device, as a QR code and as a link. */
export function Code({ invite, base, onExpired }: { invite: Invite; base: string; onExpired(): void }) {
  const url = `${base}/a/${invite.token}`;
  const left = useLeft(invite, onExpired);
  return (
    <div className="code">
      {base.startsWith("https:") && <CertificateNote />}
      <div className="code-ways">
        <QrCode text={url} />
        <TypeCode digits={invite.digits} base={base} />
      </div>
      <p className="muted">
        Connects one device, then is used up. {left} min left.
      </p>
      <CopyButton text={url} label="Copy the link" />
    </div>
  );
}

/** TypeCode is the way in for a device that cannot scan: a short address and the digits to type there. */
function TypeCode({ digits, base }: { digits: string; base: string }) {
  return (
    <div className="type-code">
      <p className="muted">Cannot scan? Open this address on the device:</p>
      <code className="mono type-address">{base}/c</code>
      <p className="muted">and type:</p>
      <code className="mono type-digits">
        {digits.slice(0, 4)} {digits.slice(4)}
      </code>
    </div>
  );
}

/** Devices lists the devices of a person. */
export function Devices(props: { grant: Grant; current?: string; online?: Online; onEnd(device?: Device): void }) {
  const { grant, current, online, onEnd } = props;
  const devices = grant.devices ?? [];
  if (devices.length === 0) return <p className="muted devices-none">No device connected.</p>;
  const others = devices.filter((d) => d.id !== current).length;
  return (
    <>
      <ul className="devices">
        {devices.map((d) => (
          <li key={d.id}>
            <span>{d.name}</span>
            <OnlineTag p={online?.devices[d.id]} seen={d.seen} />
            {d.id === current ? (
              <span className="muted">This device</span>
            ) : (
              <button type="button" className="btn danger-text" onClick={() => onEnd(d)} aria-label={`Disconnect ${d.name}`}>
                Disconnect
              </button>
            )}
          </li>
        ))}
      </ul>
      {others > 1 && (
        <button type="button" className="btn danger-text" onClick={() => onEnd()}>
          {others < devices.length ? "Disconnect all the others" : `Disconnect all of ${grant.name}'s devices`}
        </button>
      )}
    </>
  );
}

/** DisconnectDialog asks before disconnecting. */
export function DisconnectDialog(props: { ending: Ending; current?: string; onConfirm(): void; onCancel(): void }) {
  const { grant, device } = props.ending;
  const mine = grant.devices?.some((d) => d.id === props.current);
  return (
    <ConfirmDialog
      title={device ? `Disconnect ${device.name} (${grant.name})?` : `Disconnect ${mine ? "the other" : "all"} devices of ${grant.name}?`}
      confirm="Disconnect"
      onConfirm={props.onConfirm}
      onCancel={props.onCancel}
    >
      {device ? "Its open pages stop at once. It" : "Their open pages stop at once. They"} can only come back with a new QR code.
    </ConfirmDialog>
  );
}

/**
 * TabletCard connects a tablet in one scan: a code for the engineer named
 * Tablet (added once, kept in the access file), with the IP address (a
 * .local name fails on some tablets), and the address to type when the
 * camera cannot scan it. With a tablet connected already, it says so and
 * makes another code when asked.
 */
function TabletCard({ st, ip, secure, onAdded }: { st: AccessStatus; ip: string; secure: boolean; onAdded(): void }) {
  const g = tabletGrant(st.grants);
  const making = useRef(false);
  const failed = (e: Error) => store.toast(e.message, "error");
  const connected = g?.devices?.length ?? 0;
  const id = g?.id;
  const needed = st.reachable && !g?.invite && connected === 0;
  useEffect(() => {
    if (!needed || making.current) return;
    making.current = true;
    (id ? accessApi.invite(id) : accessApi.add(TABLET, "engineer")).then(onAdded, failed).finally(() => (making.current = false));
  }, [needed, id, onAdded]);
  const left = useLeft(g?.invite, onAdded); // a new one is made then
  const plain = linkBase(st, false, ip);
  const base = codeBase(plain, "engineer", st.https_port, secure);
  return (
    <section className="card section tablet-card">
      <header className="section-head">
        <h3>Connect a tablet</h3>
      </header>
      {!st.reachable ? (
        <p className="muted">Start tabula with -http :8033 first (see above).</p>
      ) : !base ? (
        <p className="warn-box">This computer is on no network: join the Wi-Fi the tablet uses, then reload this page.</p>
      ) : g && !g.invite && connected > 0 ? (
        <>
          <p>
            {connected === 1 ? "A tablet is connected" : `${connected} tablets are connected`}, and stays so: open <code>{base}</code> on it
            {base !== plain && <> (<code>{plain}</code> if it was connected without HTTPS)</>}.
          </p>
          <button type="button" className="btn" onClick={() => accessApi.invite(g.id).then(onAdded, failed)}>
            Connect another tablet
          </button>
        </>
      ) : !g?.invite ? (
        <p className="muted">Making the code…</p>
      ) : (
        <>
          <ol className="tablet-steps">
            <li>Put the tablet (or a phone) on the same Wi-Fi as this computer.</li>
            <li>Scan this code with its camera, open the link and tap Connect: it gets full control, and remembers it.</li>
          </ol>
          {base.startsWith("https:") && <CertificateNote />}
          <div className="code-ways">
            <QrCode text={`${base}/a/${g.invite.token}`} />
            <TypeCode digits={g.invite.digits} base={base} />
          </div>
          <p className="muted">Connects one device. {left} min left, then another code comes.</p>
          <p className="muted">
            This computer's address: <code>{base}</code>
            {st.urls.length > 1 && <> (another network: choose its address in Settings, below)</>}. If the tablet cannot open it, allow
            tabula in the firewall when asked, and see the{" "}
            <a href="https://yoda-jm.github.io/tabula/getting-started.html#faq" target="_blank" rel="noreferrer">
              FAQ
            </a>
            .
          </p>
        </>
      )}
    </section>
  );
}

/** PasswordCard sets, changes or removes the engineer password. */
function PasswordCard({ st, onChange }: { st: AccessStatus; onChange(s: AccessStatus): void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const mismatch = again !== "" && next !== again;
  const blocked = st.guest === "engineer";

  const send = async (password: string, done: string) => {
    setBusy(true);
    try {
      const had = st.password;
      onChange(await accessApi.password(current, password));
      setCurrent("");
      setNext("");
      setAgain("");
      store.toast(done, "info");
      if (!had) void store.loadAccess(); // the first password signed this browser in
    } catch (e) {
      store.toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  const change = () =>
    void send(
      next,
      st.password ? "Password changed: the other signed-in devices are signed out." : "Password set: this browser is signed in.",
    );

  return (
    <section className="card section">
      <header className="section-head">
        <h3>Engineer password</h3>
      </header>
      {st.password ? (
        <p className="muted">
          Set: every browser signs in with it to have full control, once (it remembers). Changing or removing it signs
          out the other devices.
        </p>
      ) : (
        <p className="muted">
          None: whoever uses this machine has full control, and so does everyone if tabula is reached through a proxy
          on this machine. With a password, every browser signs in, this machine included (once: it remembers).
        </p>
      )}
      {blocked ? (
        <p className="warn-box">
          Every device is the engineer (<code>-guest engineer</code>): a password would protect nothing.
        </p>
      ) : (
        <form
          className="new-access"
          onSubmit={(e) => {
            e.preventDefault();
            change();
          }}
        >
          <input type="text" name="username" autoComplete="username" value="engineer" readOnly hidden />
          {st.password && (
            <label className="form-field">
              <span className="field-label">Current password</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </label>
          )}
          <label className="form-field">
            <span className="field-label">{st.password ? "New password" : "Password"}</span>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              minLength={8}
              placeholder="8 characters or more"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span className="field-label">Again</span>
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              aria-invalid={mismatch}
            />
          </label>
          <button
            type="submit"
            className="btn"
            disabled={busy || next.length < 8 || next !== again || (st.password && !current)}
          >
            {st.password ? "Change" : "Set password"}
          </button>
          {st.password && (
            <button
              type="button"
              className="btn danger-text"
              disabled={busy || !current}
              title={current ? undefined : "Enter the current password first"}
              onClick={() => setRemoving(true)}
            >
              Remove
            </button>
          )}
        </form>
      )}
      {mismatch && <p className="danger-text">The two passwords differ.</p>}
      {removing && (
        <ConfirmDialog
          title="Remove the engineer password?"
          confirm="Remove"
          onConfirm={() => {
            setRemoving(false);
            void send("", "Password removed.");
          }}
          onCancel={() => setRemoving(false)}
        >
          Whoever uses this machine gets full control again without signing in, and the other signed-in devices are
          signed out.
        </ConfirmDialog>
      )}
    </section>
  );
}

/** Sessions lists the browsers signed in with the engineer password. */
function Sessions(props: { sessions: Grant[]; current?: string; online?: Online; onChange(): void }) {
  const { sessions, current, online, onChange } = props;
  const [asking, setAsking] = useState(false);
  const signOut = async (g: Grant) => {
    try {
      if (g.id === current) {
        await api.logout();
        window.location.reload();
        return;
      }
      await accessApi.remove(g.id);
      onChange();
    } catch (e) {
      store.toast((e as Error).message, "error");
    }
  };
  const others = sessions.filter((g) => g.id !== current);
  const signOutOthers = async () => {
    setAsking(false);
    try {
      for (const g of others) await accessApi.remove(g.id);
    } catch (e) {
      store.toast((e as Error).message, "error");
    }
    onChange();
  };
  return (
    <section className="card section">
      <header className="section-head">
        <h3>Signed-in devices</h3>
        {others.length > 1 && (
          <button type="button" className="btn danger-text" onClick={() => setAsking(true)}>
            Sign out all the others
          </button>
        )}
      </header>
      {asking && (
        <ConfirmDialog
          title={`Sign out ${others.length} devices?`}
          confirm="Sign out"
          onConfirm={() => void signOutOthers()}
          onCancel={() => setAsking(false)}
        >
          Their open pages stop at once. They can sign in again with the engineer password.
        </ConfirmDialog>
      )}
      {sessions.length === 0 && <p className="muted">No device is signed in with the password.</p>}
      <ul className="grants">
        {sessions.map((g) => (
          <li key={g.id} className="grant">
            <div className="grant-head">
              <strong>{g.name}</strong>
              <span className="muted">
                since {new Date(g.created).toLocaleString()}
                {g.id === current ? ", this browser" : ""}
              </span>
              <OnlineTag p={online?.grants[g.id]} seen={g.seen} />
            </div>
            <div className="grant-actions">
              <button type="button" className="btn danger-text" onClick={() => void signOut(g)}>
                Sign out
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * OnlineTag says whether a page is open with an access now, or when it was
 * last seen: since tabula started (p), or as the access file remembers (seen).
 */
function OnlineTag({ p, seen: kept }: { p?: Presence; seen?: string }) {
  if (p && p.streams > 0) return <span className="presence on">Online{p.addr ? ` · ${p.addr}` : ""}</span>;
  const last = p?.seen ?? kept;
  if (!last) return <span className="presence">Not opened since tabula started</span>;
  const seen = new Date(last);
  const time = seen.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const today = seen.toDateString() === new Date().toDateString();
  return <span className="presence">Last seen {today ? time : `${seen.toLocaleDateString()} ${time}`}</span>;
}

function BusName({ n }: { n: number }) {
  const name = prettyText(useValue(`/bus/${String(n).padStart(2, "0")}/config/name`)?.text);
  return <>{`, bus ${n}${name ? " (" + name + ")" : ""}`}</>;
}

function NewAccess({ onAdded }: { onAdded(g: Grant): void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("musician");
  const [bus, setBus] = useState(1);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const g = await accessApi.add(name, role, role === "musician" ? bus : undefined);
      setName("");
      onAdded(g);
    } catch (e) {
      store.toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card section">
      <header className="section-head">
        <h3>Add a person</h3>
      </header>
      <form
        className="new-access"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <label className="form-field">
          <span className="field-label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Theo" required />
        </label>
        <label className="form-field">
          <span className="field-label">Role</span>
          <select className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {(["musician", "viewer", "engineer"] as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        {role === "musician" && (
          <label className="form-field">
            <span className="field-label">Mix</span>
            <select className="select" value={bus} onChange={(e) => setBus(Number(e.target.value))}>
              {BUSES.map((b, i) => (
                <BusChoice key={b.path} path={b.path} n={i + 1} />
              ))}
            </select>
          </label>
        )}
        <button type="submit" className="btn" disabled={busy || !name.trim()}>
          Add
        </button>
      </form>
    </section>
  );
}

function BusChoice({ path, n }: { path: string; n: number }) {
  const name = prettyText(useValue(`${path}/config/name`)?.text);
  return <option value={n}>{`Bus ${n}${name ? " — " + name : ""}`}</option>;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      store.toast("The browser does not allow copying here: scan or type the code instead.", "warn");
    }
  };
  return (
    <button type="button" className="btn" onClick={copy}>
      {done ? "Copied" : label}
    </button>
  );
}

/** QrCode draws text as a QR code, in SVG; a click fills the screen with it, for a camera that focuses badly up close. */
export function QrCode({ text }: { text: string }) {
  const [large, setLarge] = useState(false);
  useEffect(() => {
    if (!large) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setLarge(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [large]);
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cells: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cells.push(`M${c + 4} ${r + 4}h1v1h-1z`);
  }
  return (
    <button type="button" className={large ? "qr-button large" : "qr-button"} title={large ? "Smaller" : "Fill the screen"} onClick={() => setLarge(!large)}>
      <svg className="qr" viewBox={`0 0 ${n + 8} ${n + 8}`} role="img" aria-label={`QR code of ${text}`} shapeRendering="crispEdges">
        <rect width={n + 8} height={n + 8} fill="#fff" />
        <path d={cells.join("")} fill="#000" />
      </svg>
    </button>
  );
}
