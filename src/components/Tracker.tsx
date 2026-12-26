import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker, Polyline, TileLayer } from "leaflet";
import kingsIcon from "@/assets/three-wise-men.png.asset.json";
import {
  central,
  DURATION,
  formatDuration,
  HOUR,
  journeyAt,
  journeyStart,
  journeyYear,
  LEGS,
} from "@/lib/journey";
import { LANG_NAMES, placeName, TEXT, type Lang } from "@/lib/i18n";
import { STOPS } from "@/lib/stops";
import { checkAdminPasscode } from "@/lib/admin.functions";

const ORIGIN: [number, number] = [STOPS[0]?.[1] ?? 32.54, STOPS[0]?.[2] ?? 44.42];
const SPEEDS = [1, 10, 60, 300];

const LABEL_FONT = { fontFamily: "'Google Sans', sans-serif", fontWeight: 700 };
const VALUE_FONT = { fontFamily: "'Google Sans', sans-serif", fontWeight: 400 };
const COUNTDOWN_FONT = { fontFamily: "'Inter', sans-serif" };
// Comfortaa draws the Greek letters, which Lobster doesn't have.
const TITLE_FONT = { fontFamily: "'Lobster', 'Comfortaa', cursive", fontWeight: 400 };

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

// The stop (after the start) closest to a point; good enough for picking a city.
function nearestStop(lat: number, lon: number): number {
  let best = 1;
  let bestDistance = Infinity;
  for (let i = 1; i <= LEGS; i++) {
    const stop = STOPS[i];
    if (!stop) continue;
    const dLon = ((((stop[2] - lon) % 360) + 540) % 360) - 180;
    const distance = Math.hypot(stop[1] - lat, dLon * Math.cos((lat * Math.PI) / 180));
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

// Pans until the Wise Men's picture is midway between the top box and the bottom panel.
function centerOn(map: LeafletMap, marker: Marker) {
  const icon = marker.getElement()?.getBoundingClientRect();
  if (!icon) return;
  const area = map.getContainer().getBoundingClientRect();
  const middle = area.left + area.width / 2;
  // Only boxes lying across the middle of the screen can hide the Wise Men.
  const box = (id: string) => {
    const r = document.getElementById(id)?.getBoundingClientRect();
    return r && r.left <= middle && r.right >= middle ? r : undefined;
  };
  const top = Math.max(area.top, box("top")?.bottom ?? area.top);
  const bottom = Math.min(area.bottom, box("panel")?.top ?? area.bottom);
  // With no room for the picture between the boxes, fall back to the true center.
  const targetY = bottom - top >= icon.height ? (top + bottom) / 2 : area.top + area.height / 2;
  // Measure the picture as drawn, so page styles that shift it are corrected too.
  const dx = Math.round(icon.left + icon.width / 2 - middle);
  const dy = Math.round(icon.top + icon.height / 2 - targetY);
  if (dx || dy) map.panBy([dx, dy], { animate: false });
}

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

  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem("lang");
      if (saved && saved in TEXT) return saved as Lang;
    } catch {
      // Storage can be blocked; fall back to the browser language.
    }
    if (navigator.language === "en-GB") return "en-GB";
    const browser = navigator.language.slice(0, 2);
    return browser in TEXT ? (browser as Lang) : "en";
  });
  const t = TEXT[lang];
  const langRef = useRef(lang);
  langRef.current = lang;
  const tilesRef = useRef<TileLayer | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [day, setDay] = useState(6);
  const [time, setTime] = useState("18:00:00");
  const [speed, setSpeed] = useState(1);
  const [isAdmin, setIsAdmin] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [passError, setPassError] = useState<"" | "wrong" | "failed">("");
  const [checking, setChecking] = useState(false);
  const [streamer, setStreamer] = useState(() => {
    try {
      return localStorage.getItem("streamer") === "1";
    } catch {
      return false;
    }
  });
  const toggleStreamer = (on: boolean) => {
    setStreamer(on);
    try {
      localStorage.setItem("streamer", on ? "1" : "0");
    } catch {
      // Storage can be blocked; the choice then lasts until reload.
    }
  };
  // Only the stop name is saved, never the visitor's coordinates.
  const [homeStop, setHomeStop] = useState<number | null>(() => {
    try {
      const saved = localStorage.getItem("homeStopName");
      const index = STOPS.findIndex((s, i) => i > 0 && s[0] === saved);
      return index > 0 ? index : null;
    } catch {
      return null;
    }
  });
  const saveHomeStop = (stop: number | null) => {
    setHomeStop(stop);
    try {
      if (stop === null) localStorage.removeItem("homeStopName");
      else localStorage.setItem("homeStopName", STOPS[stop]?.[0] ?? "");
    } catch {
      // Storage can be blocked; the choice then lasts until reload.
    }
  };
  const [locating, setLocating] = useState(false);
  const [locationFailed, setLocationFailed] = useState(false);
  const [hud, setHud] = useState({
    now: 0,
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
    let resize: ResizeObserver | null = null;
    void import("leaflet").then(({ default: L }) => {
      if (cancelled || !mapEl.current) return;
      map = L.map(mapEl.current, { zoomControl: false }).setView(ORIGIN, 5);
      tilesRef.current = L.tileLayer(`https://mt{s}.google.com/vt/lyrs=y&hl=${TEXT[langRef.current].mapLang}&x={x}&y={y}&z={z}`, {
        subdomains: "0123",
        maxZoom: 19,
        attribution: TEXT[langRef.current].mapData,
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
      // iOS changes the visible height as Safari's toolbars move; tell Leaflet.
      resize = new ResizeObserver(() => map?.invalidateSize({ pan: false }));
      resize.observe(mapEl.current);
    });
    return () => {
      cancelled = true;
      resize?.disconnect();
      map?.remove();
      mapRef.current = null;
      kingsRef.current = null;
      trailRef.current = null;
      tilesRef.current = null;
    };
  }, []);

  // Update the parts React doesn't render: saved choice, page text and map labels.
  useEffect(() => {
    try {
      localStorage.setItem("lang", lang);
    } catch {
      // Storage can be blocked; the choice then lasts until reload.
    }
    const text = TEXT[lang];
    document.documentElement.lang = lang;
    document.title = text.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", text.description);
    const tiles = tilesRef.current;
    if (tiles) {
      mapRef.current?.attributionControl.removeAttribution(tiles.options.attribution ?? "");
      mapRef.current?.attributionControl.addAttribution(text.mapData);
      tiles.options.attribution = text.mapData;
      tiles.setUrl(`https://mt{s}.google.com/vt/lyrs=y&hl=${text.mapLang}&x={x}&y={y}&z={z}`);
    }
  }, [lang]);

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
      if (c.following && !c.zooming && mapRef.current && kingsRef.current)
        centerOn(mapRef.current, kingsRef.current);

      const text = TEXT[langRef.current];
      setHud({
        now: target,
        simClock:
          (c.simulated ? text.simulatedPrefix : text.livePrefix) +
          new Date(target).toLocaleString(text.locale, {
            timeZone: "America/Chicago",
            month: "long",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
          }),
        status:
          (c.simulated ? text.simulatedTag : "") +
          (j.before ? text.begins : j.done ? text.home : text.following),
        clock: j.done ? text.merry : formatDuration(j.countdown).replace("d ", `${text.dayUnit} `),
        last: placeName(j.lastSeen, langRef.current),
        next: j.done
          ? text.complete
          : j.before
            ? placeName(j.nextStop, langRef.current)
            : text.nextIn(placeName(j.nextStop, langRef.current), formatDuration(j.nextStopIn)),
        count: text.countOf(j.reached, LEGS),
        gifts: j.gifts.toLocaleString(text.locale),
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
      else setPassError("wrong");
    } catch {
      setPassError("failed");
    } finally {
      setChecking(false);
    }
  };

  // The location stays in the browser; it is only used to pick the closest stop.
  const findHome = () => {
    setLocationFailed(false);
    if (!navigator.geolocation) {
      setLocationFailed(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        saveHomeStop(nearestStop(coords.latitude, coords.longitude));
        setLocating(false);
      },
      () => {
        setLocationFailed(true);
        setLocating(false);
      },
      { timeout: 10000 },
    );
  };
  const homeArrival = homeStop === null ? 0 : start + (homeStop * DURATION) / LEGS;

  return (
    <div className="tracker">
      <div id="map" ref={mapEl} />

      <div id="top" className="box">
        <h1 style={TITLE_FONT}>⭐ {t.title} ⭐</h1>
        <div data-testid="status" style={COUNTDOWN_FONT}>{hud.status}</div>
        <div
          id="clock"
          data-testid="clock"
          style={{ ...COUNTDOWN_FONT, fontVariantNumeric: "tabular-nums" }}
        >
          {hud.clock}
        </div>
        <button type="button" style={COUNTDOWN_FONT} onClick={follow}>
          {t.follow}
        </button>{" "}
        <button type="button" style={COUNTDOWN_FONT} onClick={() => setSettingsOpen((open) => !open)}>
          ⚙️ {t.settings}
        </button>
      </div>

      {settingsOpen && (
        <div id="settings" className="box">
          {/* Form controls don't inherit fonts by default, so target every element. */}
          <style>{"#settings, #settings * { font-family: 'Inter', sans-serif; }"}</style>
          <label>
            <small>{t.language}</small>
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              {Object.entries(LANG_NAMES).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={streamer}
              onChange={(e) => toggleStreamer(e.target.checked)}
            />{" "}
            {t.streamer}
          </label>
          {homeStop !== null && (
            <button type="button" onClick={() => saveHomeStop(null)}>
              {t.forget}
            </button>
          )}
          {isAdmin ? (
            <>
            <small>{t.timeChanger}</small>
            <div data-testid="sim-clock">{hud.simClock}</div>
            <button
              type="button"
              onClick={() => {
                setClock(Date.now(), 1, false);
                follow();
              }}
            >
              {t.liveClock}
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
              {t.simulateNow}
            </button>
            <small>{t.chooseTime}</small>
            <select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label={t.date}>
              <option value={6}>{t.jan6}</option>
              <option value={7}>{t.jan7}</option>
            </select>
            <input
              type="time"
              step={1}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label={t.time}
            />
            <button
              type="button"
              onClick={() => {
                const [h = 18, m = 0, sec = 0] = (time || "18:00").split(":").map(Number);
                setClock(central(year, day, h, m, sec), clock.current.speed);
                follow();
              }}
            >
              {t.setTime}
            </button>
            <small>
              {t.speed}: <span data-testid="speed-text">{Math.round(speed)}x</span>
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
              aria-label={t.customSpeed}
            />
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void unlock();
              }}
            >
              <small>{t.passLabel}</small>
              <input
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                aria-label={t.passAria}
                autoComplete="current-password"
              />
              <button type="submit" disabled={checking || !passcode}>
                {checking ? t.checking : t.unlock}
              </button>
              {passError && <div role="alert">{t[passError]}</div>}
            </form>
          )}
          <button type="button" onClick={() => setSettingsOpen(false)}>
            {t.done}
          </button>
        </div>
      )}

      <div id="panel" className="box">
        <div>
          <small style={LABEL_FONT}>{t.lastSeen}</small>
          <span data-testid="last" style={VALUE_FONT}>{hud.last}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.nextStop}</small>
          <span data-testid="next" style={VALUE_FONT}>{hud.next}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.visited}</small>
          <span data-testid="count" style={VALUE_FONT}>{hud.count}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.gifts}</small>
          <span data-testid="gifts" style={VALUE_FONT}>{hud.gifts}</span>
          <br />
          <span style={COUNTDOWN_FONT}>{t.giftList}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.homeTitle}</small>
          {streamer ? (
            <div style={VALUE_FONT}>{t.hidden}</div>
          ) : (
            <>
            {homeStop !== null && (
              <div style={VALUE_FONT} data-testid="home">
                <div>
                  {hud.now < homeArrival ? t.arrives : t.arrived}:{" "}
                  {new Date(homeArrival).toLocaleString(t.locale, {
                    month: "long",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </div>
                {hud.now < homeArrival && (
                  <div>{formatDuration(homeArrival - hud.now).replace("d ", `${t.dayUnit} `)}</div>
                )}
                <div>
                  {t.nearest}: {placeName(STOPS[homeStop]?.[0] ?? "", lang)}
                </div>
              </div>
            )}
            {homeStop === null && (
              <>
                <button type="button" onClick={findHome} disabled={locating}>
                  {locating ? t.locating : t.findHome}
                </button>
                <select
                  value={homeStop ?? ""}
                  onChange={(e) => {
                    saveHomeStop(Number(e.target.value));
                    setLocationFailed(false);
                  }}
                  aria-label={t.chooseCity}
                >
                  <option value="" disabled>
                    {t.chooseCity}
                  </option>
                  {STOPS.slice(1).map((s, i) => (
                    <option key={i} value={i + 1}>
                      {placeName(s[0], lang)}
                    </option>
                  ))}
                </select>
              </>
            )}
            {locationFailed && <div role="alert">{t.noLocation}</div>}
            </>
          )}
        </div>
        <div id="credit">
          <a
            href="https://www.flaticon.com/free-icons/three-wise-men"
            style={COUNTDOWN_FONT}
            target="_blank"
            rel="noopener"
          >
            {t.credit}
          </a>
        </div>
      </div>
    </div>
  );
}
