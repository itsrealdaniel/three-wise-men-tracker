import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker, Polyline } from "leaflet";
import kingsIcon from "@/assets/three-wise-men.png.asset.json";
import {
  central,
  formatDuration,
  HOUR,
  journeyAt,
  journeyStart,
  journeyYear,
  LEGS,
} from "@/lib/journey";
import { STOPS } from "@/lib/stops";
import { checkAdminPasscode } from "@/lib/admin.functions";

const ORIGIN: [number, number] = [STOPS[0]?.[1] ?? 32.54, STOPS[0]?.[2] ?? 44.42];
const SPEEDS = [1, 10, 60, 300];

const LABEL_FONT = { fontFamily: "'Google Sans', sans-serif", fontWeight: 700 };
const VALUE_FONT = { fontFamily: "'Google Sans', sans-serif", fontWeight: 400 };
const COUNTDOWN_FONT = { fontFamily: "'Inter', sans-serif" };
const TITLE_FONT = { fontFamily: "'Lobster', cursive", fontWeight: 400 };

type Clock = {
  simulated: boolean;
  speed: number;
  virtualBase: number;
  realBase: number;
  lag: number;
  viewTime: number | null;
  lastFrame: number;
  following: boolean;
  zooming: boolean;
};

const clockNow = (c: Clock) =>
  c.simulated ? c.virtualBase + (Date.now() - c.realBase) * c.speed : Date.now();

// Rendered in the browser only (see the route): it depends on the visitor's clock.
export function Tracker() {
  const [year] = useState(() => journeyYear(Date.now()));
  const start = journeyStart(year);

  const clock = useRef<Clock>({
    simulated: false,
    speed: 1,
    virtualBase: 0,
    realBase: 0,
    lag: 0,
    viewTime: null,
    lastFrame: 0,
    following: true,
    zooming: false,
  });
  const mapEl = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const kingsRef = useRef<Marker | null>(null);
  const trailRef = useRef<Polyline | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [day, setDay] = useState(6);
  const [time, setTime] = useState("18:00:00");
  const [speed, setSpeed] = useState(1);
  const [isAdmin, setIsAdmin] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [passError, setPassError] = useState("");
  const [checking, setChecking] = useState(false);
  const [hud, setHud] = useState({
    simClock: "",
    status: "",
    clock: "",
    last: "",
    next: "",
    count: "",
    gifts: "0",
  });

  // Every clock change goes through here so the Wise Men glide to the new spot.
  const setClock = (t: number, sp: number, simulated = true) => {
    const c = clock.current;
    c.simulated = simulated;
    c.speed = sp;
    c.virtualBase = t;
    c.realBase = Date.now();
    if (c.viewTime !== null) c.lag = clockNow(c) - c.viewTime;
    setSpeed(sp);
  };

  // Map: Leaflet needs the browser, so it loads here rather than at import time.
  useEffect(() => {
    let cancelled = false;
    let map: LeafletMap | null = null;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !mapEl.current) return;
      map = L.map(mapEl.current, { zoomControl: false }).setView(ORIGIN, 5);
      L.tileLayer("https://mt{s}.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}", {
        subdomains: "0123",
        maxZoom: 19,
        attribution: "Map data © Google",
      }).addTo(map);
      trailRef.current = L.polyline([], { color: "#ffd34d", weight: 3 }).addTo(map);
      kingsRef.current = L.marker(ORIGIN, {
        zIndexOffset: 1000,
        icon: L.icon({
          iconUrl: kingsIcon.url,
          className: "kings",
          iconSize: [64, 64],
          iconAnchor: [32, 32],
        }),
      }).addTo(map);
      map
        .on("zoomstart", () => {
          clock.current.zooming = true;
        })
        .on("zoomend", () => {
          clock.current.zooming = false;
        })
        .on("dragstart", () => {
          clock.current.following = false;
        });
      mapRef.current = map;
    });
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      kingsRef.current = null;
      trailRef.current = null;
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const tick = (frame: number) => {
      const c = clock.current;
      const dt = Math.min(0.1, (frame - c.lastFrame) / 1000) || 0;
      c.lastFrame = frame;
      const target = clockNow(c);
      // Glide along the route instead of jumping when the time changes.
      c.lag *= 1 - Math.min(1, dt * 2);
      c.viewTime = target - c.lag;
      const j = journeyAt(c.viewTime, target, start);

      kingsRef.current?.setLatLng(j.position);
      trailRef.current?.setLatLngs([
        ...STOPS.slice(0, j.index + 1).map((s): [number, number] => [s[1], s[2]]),
        j.position,
      ]);
      if (c.following && !c.zooming) mapRef.current?.panTo(j.position, { animate: false });

      setHud({
        simClock:
          (c.simulated ? "Simulated: " : "Live: ") +
          new Date(target).toLocaleString("en-US", {
            timeZone: "America/Chicago",
            month: "long",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          }),
        status:
          (c.simulated ? "SIMULATED · " : "") +
          (j.before
            ? "Orthodox Christmas journey begins in"
            : j.done
              ? "The Wise Men are home in Babylon!"
              : "Following the star · time left"),
        clock: j.done ? "Merry Orthodox Christmas!" : formatDuration(j.countdown),
        last: j.lastSeen,
        next: j.done
          ? "Journey complete"
          : j.before
            ? j.nextStop
            : j.nextStop + " in " + formatDuration(j.nextStopIn),
        count: j.reached + " of " + LEGS,
        gifts: j.gifts.toLocaleString("en-US"),
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start]);

  const follow = () => {
    clock.current.following = true;
  };

  const unlock = async () => {
    setChecking(true);
    setPassError("");
    try {
      const { ok } = await checkAdminPasscode({ data: passcode });
      setIsAdmin(ok);
      if (ok) setPasscode("");
      else setPassError("That passcode didn't work.");
    } catch {
      setPassError("Couldn't check the passcode. Try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="tracker">
      <div id="map" ref={mapEl} />

      <div id="top" className="box">
        <h1 style={TITLE_FONT}>⭐ Three Wise Men Tracker ⭐</h1>
        <div data-testid="status" style={COUNTDOWN_FONT}>{hud.status}</div>
        <div
          id="clock"
          data-testid="clock"
          style={{ ...COUNTDOWN_FONT, fontVariantNumeric: "tabular-nums" }}
        >
          {hud.clock}
        </div>
        <button type="button" style={COUNTDOWN_FONT} onClick={follow}>
          Follow the Wise Men
        </button>{" "}
        <button type="button" style={COUNTDOWN_FONT} onClick={() => setSettingsOpen((open) => !open)}>
          ⚙️ Settings
        </button>
      </div>

      {settingsOpen && (
        <div id="settings" className="box">
          {isAdmin ? (
            <>
            <small>Time changer (Central Time)</small>
            <div data-testid="sim-clock">{hud.simClock}</div>
            <button
              type="button"
              onClick={() => {
                setClock(Date.now(), 1, false);
                follow();
              }}
            >
              Live Real Clock
            </button>
            <button
              type="button"
              onClick={() => {
                // Today's Central time of day, placed on January 6 (noon onward) or January 7 (morning).
                const c = new Date(Date.now() - 6 * HOUR);
                const h = c.getUTCHours();
                setClock(
                  central(year, h >= 12 ? 6 : 7, h, c.getUTCMinutes(), c.getUTCSeconds()),
                  1,
                );
                follow();
              }}
            >
              Simulate Tracker Right Now
            </button>
            <small>Choose any time</small>
            <select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label="Date">
              <option value={6}>January 6</option>
              <option value={7}>January 7</option>
            </select>
            <input
              type="time"
              step={1}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="Time"
            />
            <button
              type="button"
              onClick={() => {
                const [h = 18, m = 0, sec = 0] = (time || "18:00").split(":").map(Number);
                setClock(central(year, day, h, m, sec), clock.current.speed);
                follow();
              }}
            >
              Set Tracker Date &amp; Time
            </button>
            <small>
              Speed: <span data-testid="speed-text">{Math.round(speed)}x</span>
            </small>
            {SPEEDS.map((s) => (
              <button
                type="button"
                key={s}
                onClick={() => setClock(clockNow(clock.current), s)}
              >
                {s}x
              </button>
            ))}
            <input
              type="range"
              min={0}
              max={3}
              step={0.01}
              value={Math.log10(speed)}
              onChange={(e) => setClock(clockNow(clock.current), 10 ** Number(e.target.value))}
              aria-label="Custom speed"
            />
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void unlock();
              }}
            >
              <small>Admin passcode for simulation</small>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                aria-label="Admin passcode"
                autoComplete="current-password"
              />
              <button type="submit" disabled={checking || !passcode}>
                {checking ? "Checking..." : "Unlock"}
              </button>
              {passError && <div role="alert">{passError}</div>}
            </form>
          )}
          <button type="button" onClick={() => setSettingsOpen(false)}>
            Done
          </button>
        </div>
      )}

      <div id="panel" className="box">
        <div>
          <small style={LABEL_FONT}>Last seen</small>
          <span data-testid="last" style={VALUE_FONT}>{hud.last}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>Next stop</small>
          <span data-testid="next" style={VALUE_FONT}>{hud.next}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>Cities visited</small>
          <span data-testid="count" style={VALUE_FONT}>{hud.count}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>Gifts carried</small>
          <span data-testid="gifts" style={VALUE_FONT}>{hud.gifts}</span>
          <br />
          Gold · Frankincense · Myrrh
        </div>
        <div id="credit">
          <a
            href="https://www.flaticon.com/free-icons/three-wise-men"
            target="_blank"
            rel="noopener"
          >
            Three wise men icons created by Iconfromus - Flaticon
          </a>
        </div>
      </div>
    </div>
  );
}
