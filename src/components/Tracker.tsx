import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker, Polyline, TileLayer } from "leaflet";
import kingsIcon from "@/assets/three-wise-men.png.asset.json";
import {
  spain,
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

// An orange present with a red ribbon and bow.
const PRESENT = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
<path d="M3 11h18v11H3z" fill="#f57c20"/><path d="M2 7h20v5H2z" fill="#ff9d2e"/>
<path d="M10 7h4v15h-4z" fill="#d62828"/>
<path d="M12 7C9 1 4 2 6 5s4 2 6 2c2 0 4 1 6-2s-3-4-6 2z" fill="#d62828"/></svg>`;

// Flat teal-and-cream road map with roads, transit and points of interest hidden.
const MAP_STYLE = encodeURIComponent(
  "s.t:6|p.c:#ff8ee0dc,s.t:5|p.c:#ffede8dc,s.t:82|p.c:#ffede8dc,s.t:3|p.v:off,s.t:4|p.v:off,s.t:2|p.v:off",
);
const tileUrl = (mapLang: string) =>
  `https://mt{s}.google.com/vt/lyrs=m&hl=${mapLang}&x={x}&y={y}&z={z}&apistyle=${MAP_STYLE}`;

// Great-circle distance in km between two [lat, lon] points.
function km([aLat, aLon]: [number, number], [bLat, bLon]: [number, number]): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((bLat - aLat) * rad) / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLon - aLon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Distance from the start to each stop, added up once.
const DISTANCE_TO = STOPS.reduce<number[]>((total, s, i) => {
  const prev = STOPS[i - 1];
  total.push(prev ? (total[i - 1] ?? 0) + km([prev[1], prev[2]], [s[1], s[2]]) : 0);
  return total;
}, []);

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

// The arrival sentence, counted up to the next half hour (days when over a day away).
function arrivalMessage(left: number, t: (typeof TEXT)[Lang]): string {
  if (left <= 0) return t.haveArrived;
  const halfHour = 30 * 60 * 1000;
  if (left <= halfHour) return t.arrivingSoon;
  if (left > 48 * halfHour) return t.arrivingDays(Math.floor(left / (48 * halfHour)));
  const halves = Math.ceil(left / halfHour);
  return t.arrivingHours(Math.floor(halves / 2), halves % 2 === 1);
}

// The main picture of a city's Wikipedia article, looked up once per city.
type CityPhoto = { src: string; page: string };
const photoCache = new Map<string, CityPhoto | null>();

function useCityPhoto(city: string): CityPhoto | null {
  const [found, setFound] = useState<{ city: string; photo: CityPhoto | null } | null>(null);
  useEffect(() => {
    if (!city) return;
    let current = true;
    const cached = photoCache.get(city);
    if (cached !== undefined) {
      setFound({ city, photo: cached });
      return;
    }
    const title = encodeURIComponent((city.split(",")[0] ?? city).trim().replace(/ /g, "_"));
    fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const src: string | undefined = data?.thumbnail?.source;
        const photo = src ? { src, page: data.content_urls?.desktop?.page ?? src } : null;
        photoCache.set(city, photo);
        if (current) setFound({ city, photo });
      })
      .catch(() => {
        // Offline or blocked: the card keeps its plain background.
      });
    return () => {
      current = false;
    };
  }, [city]);
  return found && found.city === city ? found.photo : null;
}

// More photos of a city from Wikimedia Commons, fetched only once the card is opened.
function useCityGallery(city: string, open: boolean) {
  const [found, setFound] = useState<{ city: string; photos: CityPhoto[] } | null>(null);
  useEffect(() => {
    if (!city || !open) return;
    let current = true;
    const query = new URLSearchParams({
      action: "query",
      format: "json",
      origin: "*",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: `${city} filetype:bitmap`,
      gsrlimit: "12",
      prop: "imageinfo",
      iiprop: "url",
      iiurlwidth: "320",
    });
    fetch(`https://commons.wikimedia.org/w/api.php?${query}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const pages = Object.values(data?.query?.pages ?? {}) as {
          imageinfo?: { thumburl?: string; descriptionurl?: string }[];
        }[];
        const photos = pages.flatMap((entry) => {
          const info = entry.imageinfo?.[0];
          return info?.thumburl && info.descriptionurl
            ? [{ src: info.thumburl, page: info.descriptionurl }]
            : [];
        });
        if (current) setFound({ city, photos });
      })
      .catch(() => {
        if (current) setFound({ city, photos: [] });
      });
    return () => {
      current = false;
    };
  }, [city, open]);
  return found && found.city === city ? found.photos : null;
}

// The picture card shows the starting city before tracking begins. It switches to each city
// 3 minutes before the Wise Men get there, then stays until it is nearly time for the next one.
const CARD_LEAD = 3 * 60 * 1000;
function cardFor(j: ReturnType<typeof journeyAt>): string {
  if (!j.before && !j.done && j.nextStopIn <= CARD_LEAD) return STOPS[j.index + 1]?.[0] ?? "";
  return STOPS[j.index]?.[0] ?? "";
}

// Original scene of Babylon, shown in place of the map until tracking begins.
const PALMS = [[70, 700, 1.2], [430, 660, 0.9], [560, 735, 0.7], [1070, 650, 1], [1420, 690, 1.2], [1550, 640, 0.9]] as const;
const RIDERS = [[590, "#7b2fbe", "#e8b98f", "#fff"], [745, "#0f8a43", "#8a5a3b", "#222"], [900, "#c8322b", "#d9a066", "#7a4a21"]] as const;

function BabylonScene() {
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="ww-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1173c9" />
          <stop offset=".45" stopColor="#3fc3e8" />
          <stop offset=".75" stopColor="#ffe9bd" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#ww-sky)" />
      <path d="M1130 230l10 45 45 10-45 10-10 70-10-70-45-10 45-10z" fill="#fff6b0" />
      <path d="M0 600Q250 500 520 580T1050 560T1600 540V900H0z" fill="#f2c879" />
      {/* Ziggurat */}
      <path d="M90 620h430v-60h-45v-60h-60v-60h-60v-55h-100v55h-60v60h-60v60H90z" fill="#c98b4b" />
      <path d="M280 620l15-235h20l15 235z" fill="#a86c35" />
      {/* Houses */}
      <g fill="#e6ad6b">
        <path d="M1180 620V500h110v120zM1300 620V450h90v170zM1400 620V520h140v100z" />
      </g>
      <g fill="#7a4a21">
        <path d="M1210 620v-50a18 18 0 0 1 36 0v50zM1330 490h28v34h-28zM1440 550h24v30h-24zM1490 550h24v30h-24z" />
      </g>
      {/* City wall and the blue Ishtar Gate */}
      <path d="M520 620V510h20v-20h24v20h24v-20h24v20h24v-20h24v20h320v-20h24v20h24v-20h24v20h24v-20h20v130z" fill="#d99a57" />
      <g fill="#1c58b8">
        <path d="M660 620V360h20v-22h22v22h22v-22h22v22h14v260zM840 620V360h14v-22h22v22h22v-22h22v22h20v260zM750 620V420h100v200z" />
        <path d="M750 420v-18h20v18h20v-18h20v18h20v-18h20v18z" />
      </g>
      <path d="M770 620V510a30 30 0 0 1 60 0v110z" fill="#06182f" />
      <g fill="#ffcf3f">
        <path d="M660 390h100v10H660zM840 390h100v10H840zM660 590h100v10H660zM840 590h100v10H840z" />
        {[690, 725, 870, 905].map((x) =>
          [440, 500, 550].map((y) => <path key={`${x}-${y}`} d={`M${x} ${y}h18l6-10h6v14h-6v10h-4v-8h-14v8h-4z`} />),
        )}
      </g>
      {/* Ground and the Euphrates */}
      <path d="M0 620Q400 600 800 625T1600 610V900H0z" fill="#f7d999" />
      <path d="M0 770Q200 730 420 770T840 775T1260 760T1600 775V850Q1300 820 1000 850T420 845T0 850z" fill="#2ba7d8" />
      <path d="M80 800q30-12 60 0M560 810q30-12 60 0M1180 800q30-12 60 0" stroke="#fff" strokeWidth="5" fill="none" />
      {PALMS.map(([x, y, size]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${size})`}>
          <path d="M-8 0Q4-80-2-160h14Q20-80 10 0z" fill="#8a5a2b" />
          <path d="M4-160q-50-40-90 5 50-15 90-5zM4-160q50-40 90 5-50-15-90-5zM4-160q-20-55-70-50 45 10 70 50zM4-160q20-55 70-50-45 10-70 50z" fill="#1f9a55" />
          <circle cx="4" cy="-150" r="9" fill="#a8531f" />
        </g>
      ))}
      {RIDERS.map(([x, robe, skin, beard], i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? 708 : 694})`}>
          <path d="M20-45L14 0M42-45l6 45M82-45L76 0M98-45l8 45" stroke="#a9743f" strokeWidth="9" />
          <path d="M8-52Q10-92 38-84Q56-118 76-84Q104-90 106-60Q108-40 90-40H26Q10-40 8-52zM98-58Q128-56 122-108l14-4q22 0 20 16l-20 4q4 62-36 66z" fill="#c08a50" />
          <path d="M36-86q20-24 42 0v30H36z" fill="#ffcf3f" />
          <path d="M42-88q0-50 15-50t17 50z" fill={robe} />
          <circle cx="58" cy="-146" r="13" fill={skin} />
          <path d="M48-144q10 30 22 0z" fill={beard} />
          <path d="M45-156l2-18 7 9 5-13 5 13 7-9 2 18z" fill="#ffcf3f" />
          <path d="M74-116h20v18H74z" fill="#f57c20" />
          <path d="M82-116h5v18h-5zM74-110h20v5H74z" fill="#d62828" />
        </g>
      ))}
    </svg>
  );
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
  const top = Math.max(area.top, box("ww-top")?.bottom ?? area.top);
  const bottom = Math.min(area.bottom, box("ww-panel")?.top ?? area.bottom);
  // With no room for the picture between the boxes, fall back to the true center.
  const targetY = bottom - top >= icon.height ? (top + bottom) / 2 : area.top + area.height / 2;
  // Measure the picture as drawn, so page styles that shift it are corrected too.
  const dx = Math.round(icon.left + icon.width / 2 - middle);
  const dy = Math.round(icon.top + icon.height / 2 - targetY);
  if (dx || dy) map.panBy([dx, dy], { animate: false });
}

// Styles for the tracker layout. Purple card, blue menu button, green follow button in Explore.
const CSS = `
.tracker { position: fixed; inset: 0; overflow: hidden; background: #8ee0dc; }
.tracker #map { position: absolute; inset: 0; background: #8ee0dc; }
.tracker button { cursor: pointer; font-family: 'Google Sans', sans-serif; }
.tracker button:focus-visible { outline: 3px solid #ffd34d; outline-offset: 2px; }
#ww-top { position: absolute; z-index: 1000; top: 0; left: 0; right: 0; text-align: center; pointer-events: none; }
.ww-timer { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 16px); right: 16px; padding: 8px 10px 10px; border-radius: 20px; background: #0f8a43; color: #fff; box-shadow: 0 4px 10px rgba(0,0,0,.25); }
#ww-top::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 130px; background: linear-gradient(rgba(0,0,0,.18), transparent); }
#ww-top h1 { position: relative; margin: 0; height: 58px; padding-top: calc(env(safe-area-inset-top, 0px) + 20px); display: flex; align-items: center; justify-content: center; white-space: nowrap; color: #fff; font-size: clamp(20px, 3.2vw, 42px); text-shadow: 0 2px 4px rgba(0,0,0,.35); }
.ww-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.ww-units { display: flex; }
.ww-units > div { min-width: 76px; padding: 0 8px; }
.ww-units > div + div { border-left: 1px solid rgba(255,255,255,.3); }
.ww-units strong { display: block; font-size: 42px; line-height: 1.2; font-variant-numeric: tabular-nums; }
.ww-units span { display: block; font-size: 12px; text-transform: uppercase; }
.ww-round { position: absolute; z-index: 1001; width: 58px; height: 58px; border: 0; border-radius: 50%; display: grid; place-items: center; }
.ww-round svg { width: 28px; height: 28px; fill: none; stroke: #fff; stroke-width: 2.5; }
.ww-menu { top: calc(env(safe-area-inset-top, 0px) + 20px); left: 4.8vw; background: #1a73e8; box-shadow: 5px 5px 0 rgba(0,0,0,.2), inset 0 -4px 0 #1356b0; }
.ww-full { top: calc(env(safe-area-inset-top, 0px) + 122px); right: 28px; width: 70px; height: 70px; background: #7b2fbe; box-shadow: 5px 5px 0 rgba(0,0,0,.2), inset 0 -4px 0 #5b1f91; }
.ww-zoom { position: absolute; z-index: 1000; right: 20px; top: 45%; display: flex; flex-direction: column; background: #fff; box-shadow: 0 1px 5px rgba(0,0,0,.3); }
.ww-zoom button { width: 50px; height: 50px; border: 0; background: none; color: #666; font-size: 32px; line-height: 1; }
#ww-panel { position: absolute; z-index: 1000; left: 0; right: 0; bottom: env(safe-area-inset-bottom, 0px); display: flex; justify-content: center; align-items: flex-end; gap: clamp(12px, 3vw, 56px); padding: 0 12px; pointer-events: none; }
#ww-panel > * { pointer-events: auto; }
.ww-explore { display: flex; align-items: center; gap: 16px; margin-bottom: 60px; border: 0; background: none; color: #fff; font-size: 20px; font-weight: 700; text-shadow: 0 1px 3px rgba(0,0,0,.5); }
.ww-explore span { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: #fff; color: #1a73e8; font-size: 28px; text-shadow: none; box-shadow: 3px 3px 0 rgba(0,0,0,.15); }
.ww-card { width: 300px; min-height: 200px; box-sizing: border-box; padding: 12px 15px; border-radius: 12px 12px 0 0; background: #7b2fbe; color: #fff; box-shadow: 4px 0 0 rgba(0,0,0,.15); flex: none; }
.ww-card small { display: block; font-size: 12px; text-transform: uppercase; }
.ww-card strong { display: block; margin-bottom: 8px; font-size: 18px; color: #fff3a3; font-variant-numeric: tabular-nums; }
.ww-row { display: flex; justify-content: space-between; gap: 10px; margin-top: 14px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.3); font-size: 14px; }
.ww-count { text-align: right; font-variant-numeric: tabular-nums; }
#ww-drawer { position: absolute; z-index: 1002; left: 16px; bottom: 250px; width: min(340px, calc(100% - 32px)); max-height: calc(100% - 370px); overflow: auto; box-sizing: border-box; padding: 16px; border-radius: 12px; background: #fff; color: #222; box-shadow: 0 4px 20px rgba(0,0,0,.3); }
#ww-drawer > div { margin-bottom: 12px; }
#ww-drawer small { display: block; }
.tracker #settings { position: absolute; z-index: 1003; top: calc(env(safe-area-inset-top, 0px) + 92px); left: 16px; right: auto; bottom: auto; width: min(320px, calc(100% - 32px)); max-height: calc(100% - 110px); overflow: auto; box-sizing: border-box; padding: 16px; border-radius: 12px; background: #fff; color: #222; box-shadow: 0 4px 20px rgba(0,0,0,.3); }
@media (max-width: 720px) {
  .ww-full { top: calc(env(safe-area-inset-top, 0px) + 110px); right: 16px; width: 52px; height: 52px; }
  .tracker #settings { z-index: 1003; }
  .ww-units > div { min-width: 46px; padding: 0 4px; }
  .ww-units strong { font-size: 28px; }
  .ww-units span { font-size: 9px; }
  #ww-panel { flex-direction: column; align-items: center; gap: 6px; bottom: calc(env(safe-area-inset-bottom, 0px) + 18px); }
  .ww-explore { margin: 0; }
  .ww-card { width: 100%; max-width: 360px; min-height: 0; }
  #ww-drawer { bottom: 290px; max-height: calc(100% - 420px); }
}
/* The app stylesheet also styles buttons and #settings, so these have to win over it. */
.tracker button.ww-round { position: absolute !important; margin: 0 !important; padding: 0 !important; border: 0 !important; border-radius: 50% !important; min-width: 0 !important; min-height: 0 !important; transform: none !important; }
.tracker button.ww-menu { width: 58px !important; height: 58px !important; background: #1a73e8 !important; }
.tracker button.ww-full { background: #7b2fbe !important; }
.tracker .ww-zoom button, .tracker button.ww-explore { margin-left: 0; margin-right: 0; padding: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; }
.tracker button.ww-explore { color: #fff !important; }
.tracker .ww-zoom button { color: #666 !important; }
.tracker #settings { position: absolute !important; top: calc(env(safe-area-inset-top, 0px) + 92px) !important; left: 16px !important; right: auto !important; bottom: auto !important; margin: 0 !important; transform: none !important; translate: none !important; width: min(320px, calc(100% - 32px)) !important; min-width: 0 !important; max-width: none !important; max-height: calc(100% - 110px) !important; overflow: auto !important; box-sizing: border-box !important; text-align: left; }
.tracker #settings small { display: block; color: #6b4e00 !important; }
.tracker #settings select, .tracker #settings input:not([type="checkbox"]) { max-width: 100%; box-sizing: border-box; }
@media (max-width: 1150px) {
  .ww-timer { top: calc(env(safe-area-inset-top, 0px) + 92px); }
  .tracker button.ww-full { top: calc(env(safe-area-inset-top, 0px) + 190px); }
}
.ww-arrival { margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,.3); font-size: 14px; }
.ww-arrival span { display: block; }
@media (max-width: 720px) {
  #ww-drawer { bottom: 360px; max-height: calc(100% - 460px); }
}
/* Long translated titles wrap beside the menu button on phones. */
@media (max-width: 720px) {
  #ww-top h1 { white-space: normal; padding-left: 84px; padding-right: 20px; font-size: 20px; line-height: 1.15; }
}
/* Stacked city picture card. */
.ww-stack { position: relative; flex: none; box-sizing: border-box; width: 300px; height: 180px; margin: 0; border: 4px solid #fff; border-bottom: 0; background: #0b6fb8; box-shadow: 0 -10px 0 -5px #0b6fb8, 0 -14px 0 -5px #fff, 0 -23px 0 -12px #06182f, 0 -27px 0 -12px #fff; }
.ww-stack img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ww-stack figcaption { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; padding: 8px 14px; color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,.85); }
.ww-stack figcaption span { font-size: 30px; line-height: 1.1; }
.ww-stack a { color: #fff; font-size: 12px; }
@media (max-width: 1000px) {
  .ww-stack { display: none; }
}
.tracker button.ww-open { position: absolute; inset: 0; width: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.ww-stack figcaption { pointer-events: none; }
.ww-stack a { pointer-events: auto; }
#ww-panel.ww-raised { bottom: 150px; }
.ww-gallery { position: absolute; z-index: 1001; left: 0; right: 0; bottom: 0; height: 150px; box-sizing: border-box; padding: 10px 10px calc(env(safe-area-inset-bottom, 0px) + 20px); background: #06182f; color: #fff; }
.ww-gallery > div { display: flex; gap: 10px; height: 100%; overflow-x: auto; }
.ww-gallery img { height: 100%; width: auto; border-radius: 8px; display: block; }
.tracker button.ww-close { position: absolute; z-index: 1; top: 4px; right: 6px; width: 32px; height: 32px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: #fff; color: #06182f; font-size: 22px; line-height: 1; }
@media (max-width: 1000px) {
  .ww-gallery { display: none; }
  #ww-panel.ww-raised { bottom: 18px; }
}
/* Babylon banner: covers the map until tracking begins. */
.ww-before #map { visibility: hidden; }
.ww-before .ww-zoom, .ww-before #ww-panel { display: none; }
.tracker:not(.ww-before) { overflow-x: hidden; overflow-y: auto; }
.ww-banner { position: absolute; inset: 0; z-index: 900; background: #1173c9; }
.ww-banner svg { width: 100%; height: 100%; display: block; }
.ww-banner p { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 105px); left: 50%; transform: translateX(-50%); width: min(660px, 90%); margin: 0; text-align: center; color: #fff; font-size: clamp(16px, 2vw, 24px); text-shadow: 0 2px 6px rgba(0,0,0,.45); }
@media (max-width: 1150px) {
  .ww-banner p { top: calc(env(safe-area-inset-top, 0px) + 195px); width: min(520px, 62%); }
}
.ww-banner.ww-below { top: 100%; bottom: auto; height: 100%; z-index: 1; }
.ww-banner.ww-below p { top: 32px; }
`;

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
  const presentsRef = useRef<Marker[]>([]);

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
  const [exploreOpen, setExploreOpen] = useState(false);
  const [day, setDay] = useState(6);
  const [time, setTime] = useState("00:00:00");
  const [speed, setSpeed] = useState(1);
  const [isAdmin, setIsAdmin] = useState(false);
  // Lets an unlocked admin look at the map before tracking begins.
  const [earlyMap, setEarlyMap] = useState(false);
  const bannerRef = useRef<HTMLDivElement | null>(null);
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
    card: "",
    distance: "0",
    left: 0,
    done: false,
    before: false,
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
      // Scrolling and swiping move the page, not the map. A mouse can still drag the map.
      map = L.map(mapEl.current, {
        zoomControl: false,
        scrollWheelZoom: false,
        dragging: !window.matchMedia("(pointer: coarse)").matches,
      }).setView(ORIGIN, 5);
      tilesRef.current = L.tileLayer(tileUrl(TEXT[langRef.current].mapLang), {
        subdomains: "0123",
        maxZoom: 19,
        attribution: TEXT[langRef.current].mapData,
      }).addTo(map);
      // One present per stop, kept off the map until the Wise Men have been there.
      const icon = L.divIcon({ className: "ww-present", html: PRESENT, iconSize: [22, 22], iconAnchor: [11, 22] });
      presentsRef.current = STOPS.slice(1).map((s) =>
        L.marker([s[1], s[2]], { icon, interactive: false, keyboard: false }),
      );
      trailRef.current = L.polyline([], { color: "#7b2fbe", weight: 3 }).addTo(map);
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
      presentsRef.current = [];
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
      tiles.setUrl(tileUrl(text.mapLang));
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
      // Show presents for visited stops only; they go again if the clock is wound back.
      const map = mapRef.current;
      if (map)
        presentsRef.current.forEach((present, i) => {
          const delivered = i < j.reached;
          if (delivered !== map.hasLayer(present)) {
            if (delivered) present.addTo(map);
            else present.remove();
          }
        });
      if (c.following && !c.zooming && mapRef.current && kingsRef.current)
        centerOn(mapRef.current, kingsRef.current);

      const text = TEXT[langRef.current];
      setHud({
        now: target,
        simClock:
          (c.simulated ? text.simulatedPrefix : text.livePrefix) +
          new Date(target).toLocaleString(text.locale, {
            timeZone: "Europe/Madrid",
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
            : text.nextIn(placeName(j.nextStop, langRef.current), formatDuration(j.nextStopIn).replace("d ", `${text.dayUnit} `)),
        count: text.countOf(j.reached, LEGS),
        gifts: j.gifts.toLocaleString(text.locale),
        card: cardFor(j),
        distance: Math.round(
          (DISTANCE_TO[j.index] ?? 0) +
            km([STOPS[j.index]?.[1] ?? j.position[0], STOPS[j.index]?.[2] ?? j.position[1]], j.position),
        ).toLocaleString(text.locale, { style: "unit", unit: "kilometer" }),
        left: Math.max(0, j.countdown),
        done: j.done,
        before: j.before,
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
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };
  const homeArrival = homeStop === null ? 0 : start + (homeStop * DURATION) / LEGS;

  // The picture card follows the route: see cardFor.
  const cardCity = hud.card;
  const photo = useCityPhoto(cardCity);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const gallery = useCityGallery(cardCity, galleryOpen);
  // Arrived at the chosen city, or the whole journey is over. Streamer mode keeps the city private.
  const arrived =
    hud.done || (!streamer && homeStop !== null && hud.now > 0 && hud.now >= homeArrival);

  // The map stays hidden until the journey starts (also while the clock is still loading).
  const showBanner = (hud.now === 0 || hud.before) && !(isAdmin && earlyMap);

  useEffect(() => {
    if (showBanner) bannerRef.current?.parentElement?.scrollTo({ top: 0 });
  }, [showBanner]);

  return (
    <div className={showBanner ? "tracker ww-before" : "tracker"}>
      <div id="map" ref={mapEl} />
      {/* Covers the screen before tracking; afterwards it sits below the map. */}
      <div className={showBanner ? "ww-banner" : "ww-banner ww-below"} ref={bannerRef}>
        <BabylonScene />
        <p style={LABEL_FONT}>{t.bannerText}</p>
      </div>

      <style>{CSS}</style>

      <header id="ww-top">
        <h1 style={TITLE_FONT}>{t.title}</h1>
        <span className="ww-hidden" data-testid="status">
          {hud.status}
        </span>
        {/* The countdown shows only until the journey starts and tracking begins. */}
        {hud.before && (
          <div className="ww-timer">
            <div className="ww-units" data-testid="clock" role="timer" aria-label={hud.clock}>
              {[
                [t.units[0], Math.floor(hud.left / (24 * HOUR))],
                [t.units[1], Math.floor(hud.left / HOUR) % 24],
                [t.units[2], Math.floor(hud.left / 60000) % 60],
                [t.units[3], Math.floor(hud.left / 1000) % 60],
              ].map(([unit, value]) => (
                <div key={unit}>
                  <strong style={TITLE_FONT}>{String(value).padStart(2, "0")}</strong>
                  <span style={LABEL_FONT}>{unit}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </header>

      <button
        type="button"
        className="ww-round ww-menu"
        aria-label={t.settings}
        aria-expanded={settingsOpen}
        onClick={() => setSettingsOpen((open) => !open)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      <button type="button" className="ww-round ww-full" aria-label={t.fullscreen} onClick={toggleFullscreen}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
        </svg>
      </button>

      <div className="ww-zoom">
        <button type="button" aria-label={t.zoomIn} onClick={() => mapRef.current?.zoomIn()}>
          +
        </button>
        <button type="button" aria-label={t.zoomOut} onClick={() => mapRef.current?.zoomOut()}>
          −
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
            <button type="button" aria-pressed={earlyMap} onClick={() => setEarlyMap((shown) => !shown)}>
              {earlyMap ? t.hideMap : t.viewMap}
            </button>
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
                // Today's time of day in Spain, placed on January 5 (noon onward) or January 6 (morning).
                const c = new Date(Date.now() + HOUR);
                const h = c.getUTCHours();
                setClock(
                  spain(year, h >= 12 ? 5 : 6, h, c.getUTCMinutes(), c.getUTCSeconds()),
                  1,
                );
                follow();
              }}
            >
              {t.simulateNow}
            </button>
            <small>{t.chooseTime}</small>
            <select value={day} onChange={(e) => setDay(Number(e.target.value))} aria-label={t.date}>
              <option value={5}>{t.jan5}</option>
              <option value={6}>{t.jan6}</option>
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
                const [h = 0, m = 0, sec = 0] = (time || "00:00").split(":").map(Number);
                setClock(spain(year, day, h, m, sec), clock.current.speed);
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

      <div id="ww-panel" className={galleryOpen && cardCity ? "ww-raised" : undefined}>
        <button
          type="button"
          className="ww-explore"
          aria-expanded={exploreOpen}
          onClick={() => setExploreOpen((open) => !open)}
        >
          <span>{exploreOpen ? "⌃" : "⌄"}</span>
          {t.explore}
        </button>

        <section className="ww-card" style={VALUE_FONT}>
          {arrived ? (
            <div className="ww-arrival">
              <small style={LABEL_FONT}>{t.distance}</small>
              <strong data-testid="distance">{hud.distance}</strong>
            </div>
          ) : (
            <div className="ww-arrival">
              <small style={LABEL_FONT}>{t.arrivalLabel}</small>
              {streamer ? (
                <span>{t.hidden}</span>
              ) : homeStop === null ? (
                <button type="button" onClick={() => setExploreOpen(true)}>
                  {t.chooseCity}
                </button>
              ) : (
                hud.now > 0 && (
                  <>
                    <span data-testid="arrival-message">
                      {arrivalMessage(homeArrival - hud.now, t)}
                    </span>
                  </>
                )
              )}
            </div>
          )}
          <div>
            <small style={LABEL_FONT}>{t.nextStop}</small>
            <strong data-testid="next">{hud.next}</strong>
          </div>
          <div>
            <small style={LABEL_FONT}>{t.gifts}</small>
            <strong data-testid="gifts">{hud.gifts}</strong>
          </div>
          <div className="ww-row">
            <div>
              <small style={LABEL_FONT}>{t.lastSeen}</small>
              <span data-testid="last">📍 {hud.last}</span>
            </div>
          </div>
        </section>

        {cardCity && (
          <figure className="ww-stack">
            {photo && <img src={photo.src} alt={placeName(cardCity, lang)} />}
            <button
              type="button"
              className="ww-open"
              aria-expanded={galleryOpen}
              aria-label={placeName(cardCity, lang)}
              onClick={() => setGalleryOpen((open) => !open)}
            />
            <figcaption>
              <span style={TITLE_FONT}>{placeName(cardCity, lang)}</span>
              {photo && (
                <a href={photo.page} target="_blank" rel="noreferrer">
                  Wikipedia
                </a>
              )}
            </figcaption>
          </figure>
        )}

      </div>

      {galleryOpen && cardCity && !showBanner && (
        <div className="ww-gallery">
          <button type="button" className="ww-close" aria-label={t.done} onClick={() => setGalleryOpen(false)}>
            ×
          </button>
          <div>
            {gallery === null && <span>…</span>}
            {gallery?.length === 0 && <span>📷 —</span>}
            {gallery?.map((item) => (
              <a key={item.src} href={item.page} target="_blank" rel="noreferrer">
                <img src={item.src} alt={placeName(cardCity, lang)} />
              </a>
            ))}
          </div>
        </div>
      )}

      <div id="ww-drawer" hidden={!exploreOpen || showBanner}>
        <div>
          <button type="button" onClick={follow}>
            {t.follow}
          </button>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.visited}</small>
          <span data-testid="count" style={VALUE_FONT}>{hud.count}</span>
        </div>
        <div>
          <small style={LABEL_FONT}>{t.gifts}</small>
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
