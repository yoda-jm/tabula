import { describe, expect, it } from "vitest";
import type { Whoami } from "./api";
import { atLeast, busLinkAddr, codeBase, linkBase, mayWrite, mixBuses, musicianBuses, musicianMay, secureUrl } from "./access";

describe("access", () => {
  it("lets a musician change the sends to their buses and their bus master only", () => {
    expect(musicianMay("/ch/01/mix/03/level", [3])).toBe(true);
    expect(musicianMay("/fxrtn/02/mix/04/on", [3, 4])).toBe(true);
    expect(musicianMay("/bus/03/mix/fader", [3])).toBe(true);
    expect(musicianMay("/ch/01/mix/05/level", [3])).toBe(false);
    expect(musicianMay("/ch/01/mix/03/type", [3])).toBe(false);
    expect(musicianMay("/ch/01/mix/fader", [3])).toBe(false);
    expect(musicianMay("/bus/03/eq/1/g", [3])).toBe(false);
  });

  it("follows the role, the arming and the musicians' permission", () => {
    const musician: Whoami = { role: "musician", bus: 3, buses: [3], local: false, link: true, musicians_can_write: true };
    expect(mayWrite(musician, false, "/ch/01/mix/03/level")).toBe(true);
    expect(mayWrite({ ...musician, musicians_can_write: false }, true, "/ch/01/mix/03/level")).toBe(false);
    const engineer: Whoami = { role: "engineer", local: true, link: false, musicians_can_write: true };
    expect(mayWrite(engineer, false, "/ch/01/mix/fader")).toBe(false);
    expect(mayWrite(engineer, true, "/ch/01/mix/fader")).toBe(true);
    expect(mayWrite({ ...engineer, role: "viewer" }, true, "/ch/01/mix/fader")).toBe(false);
    expect(atLeast("musician", "viewer")).toBe(true);
    expect(atLeast("viewer", "musician")).toBe(false);
  });

  it("computes a musician's buses from the link of their bus, as the server", () => {
    expect(busLinkAddr(3)).toBe("/config/buslink/3-4");
    expect(busLinkAddr(4)).toBe("/config/buslink/3-4");
    expect(mixBuses(4, true)).toEqual([3, 4]);
    expect(mixBuses(4, false)).toEqual([4]);
    expect(mixBuses(17, true)).toEqual([]);
    const who: Whoami = { role: "musician", bus: 4, buses: [4], local: false, link: true, musicians_can_write: true };
    const links: Record<string, number> = {};
    const value = (a: string) => links[a];
    expect(musicianBuses(who, value)).toEqual([4]); // not known yet: what /api/whoami said
    links["/config/buslink/3-4"] = 1; // linked after the page opened
    expect(musicianBuses(who, value)).toEqual([3, 4]);
    expect(mayWrite(who, false, "/bus/03/mix/fader", value)).toBe(true);
    links["/config/buslink/3-4"] = 0;
    expect(mayWrite({ ...who, buses: [3, 4] }, false, "/bus/03/mix/fader", value)).toBe(false);
  });
});

describe("linkBase", () => {
  const st = { urls: ["http://192.168.2.227:8033", "http://10.0.0.5:8033"], name_url: "http://actarus.local:8033" };
  it("uses the name when the network answers for it, unless the engineer turns it off", () => {
    expect(linkBase(st, true, "")).toBe("http://actarus.local:8033");
    expect(linkBase(st, false, "")).toBe("http://192.168.2.227:8033");
    expect(linkBase(st, false, "http://10.0.0.5:8033")).toBe("http://10.0.0.5:8033");
    expect(linkBase({ urls: st.urls }, true, "http://10.0.0.5:8033")).toBe("http://10.0.0.5:8033");
    expect(linkBase({ urls: [] }, true, "")).toBe("");
  });
});

describe("codeBase", () => {
  const base = "http://actarus.local:8033";
  it("sends the engineers' devices to HTTPS, when tabula serves it, and nobody else", () => {
    expect(codeBase(base, "engineer", 8443, true)).toBe("https://actarus.local:8443");
    expect(codeBase(base, "engineer", 8443, false)).toBe(base);
    expect(codeBase(base, "engineer", undefined, true)).toBe(base);
    expect(codeBase("", "engineer", 8443, true)).toBe("");
    expect(codeBase(base, "musician", 8443, true)).toBe(base);
    expect(codeBase(base, "viewer", 8443, true)).toBe(base);
  });
  it("keeps the page", () => {
    expect(secureUrl("http://192.168.1.20:8033/#/mixer", 8443)).toBe("https://192.168.1.20:8443#/mixer");
  });
});
