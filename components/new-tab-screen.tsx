"use client";

import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  CloudSun,
  Download,
  Globe,
  Image as ImageIcon,
  Move,
  Music2,
  Pause,
  Play,
  Plus,
  Settings,
  Upload,
  Video,
  Volume2,
  X,
} from "lucide-react";

type FontOption = "pressStart" | "silkscreen" | "vt323";
type BackgroundMode = "none" | "image" | "video";
type WeatherMode = "off" | "auto" | "city";
type LayoutMode = "default" | "split" | "corner" | "stack" | "custom";
type WidgetKey = "clock" | "date" | "weather" | "favorites" | "music" | "settings";

type FavoriteSite = {
  id: string;
  label: string;
  url: string;
};

type WidgetPosition = {
  x: number;
  y: number;
};

type ClockSettings = {
  font: FontOption;
  showSeconds: boolean;
  use24Hour: boolean;
  showFade: boolean;
  backgroundMode: BackgroundMode;
  backgroundUrl: string;
  audioUrl: string;
  weatherMode: WeatherMode;
  weatherCity: string;
  showWeather: boolean;
  favoriteSites: FavoriteSite[];
  layout: LayoutMode;
  customPositions: Record<WidgetKey, WidgetPosition>;
};

type WeatherState = {
  label: string;
  temperature: string;
  codeText: string;
};

const STORAGE_KEY = "opentab.clock-settings.v1";

const defaultCustomPositions: Record<WidgetKey, WidgetPosition> = {
  clock: { x: 50, y: 38 },
  date: { x: 50, y: 84 },
  weather: { x: 12, y: 84 },
  favorites: { x: 50, y: 63 },
  music: { x: 88, y: 84 },
  settings: { x: 92, y: 12 },
};

const defaultSettings: ClockSettings = {
  font: "pressStart",
  showSeconds: true,
  use24Hour: false,
  showFade: true,
  backgroundMode: "none",
  backgroundUrl: "",
  audioUrl: "",
  weatherMode: "off",
  weatherCity: "",
  showWeather: false,
  favoriteSites: [
    { id: "github", label: "GitHub", url: "https://github.com" },
    { id: "gmail", label: "Gmail", url: "https://mail.google.com" },
  ],
  layout: "default",
  customPositions: defaultCustomPositions,
};

const weatherCodeMap: Record<number, string> = {
  0: "Clear",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Cloudy",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  80: "Rain showers",
  81: "Showers",
  82: "Heavy showers",
  95: "Thunderstorm",
};

function getChromeStorage() {
  const chromeApi = (globalThis as typeof globalThis & {
    chrome?: {
      storage?: {
        local?: {
          get: (key: string) => Promise<Record<string, unknown>>;
          set: (items: Record<string, unknown>) => Promise<void>;
        };
      };
    };
  }).chrome;

  return chromeApi?.storage?.local;
}

async function readStoredSettings() {
  const storage = getChromeStorage();

  if (storage) {
    const stored = await storage.get(STORAGE_KEY);
    const raw = stored[STORAGE_KEY];
    if (raw && typeof raw === "object") {
      return normalizeSettings(raw as Partial<ClockSettings>);
    }
    return defaultSettings;
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return defaultSettings;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<ClockSettings>;
    return normalizeSettings(parsed);
  } catch {
    window.localStorage.removeItem(STORAGE_KEY);
    return defaultSettings;
  }
}

function normalizeSettings(partial: Partial<ClockSettings>): ClockSettings {
  return {
    ...defaultSettings,
    ...partial,
    favoriteSites: Array.isArray(partial.favoriteSites) ? partial.favoriteSites : defaultSettings.favoriteSites,
    customPositions: {
      ...defaultCustomPositions,
      ...(partial.customPositions || {}),
    },
  };
}

async function writeStoredSettings(settings: ClockSettings) {
  const storage = getChromeStorage();

  if (storage) {
    await storage.set({ [STORAGE_KEY]: settings });
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function normalizeUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:")) {
    return trimmed;
  }

  return `https://${trimmed}`;
}

async function fileToDataUrl(file: File) {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function NewTabScreen({
  monoFontClassName,
  fontClasses,
}: {
  monoFontClassName: string;
  fontClasses: Record<FontOption, string>;
}) {
  const [clock, setClock] = useState("");
  const [dateLabel, setDateLabel] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<ClockSettings>(defaultSettings);
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [weather, setWeather] = useState<WeatherState | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [siteLabel, setSiteLabel] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [draggingWidget, setDraggingWidget] = useState<WidgetKey | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [customLayoutDirty, setCustomLayoutDirty] = useState(false);
  const [layoutEditing, setLayoutEditing] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const backgroundVideoRef = useRef<HTMLVideoElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const backgroundUploadRef = useRef<HTMLInputElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const hasMountedRef = useRef(false);
  const saveTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadSettings() {
      const nextSettings = await readStoredSettings();
      if (!cancelled) {
        setSettings(nextSettings);
        setIsReady(true);
      }
    }

    void loadSettings();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isReady || !hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    setSaveState("saving");
    void writeStoredSettings(settings)
      .then(() => {
        setSaveState("saved");
        if (saveTimeoutRef.current) {
          window.clearTimeout(saveTimeoutRef.current);
        }
        saveTimeoutRef.current = window.setTimeout(() => {
          setSaveState("saved");
        }, 1200);
      })
      .catch(() => {
        setSaveState("error");
      });
  }, [isReady, settings]);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) {
        window.clearTimeout(saveTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function updateClock() {
      const now = new Date();
      const timeText = new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: settings.showSeconds ? "2-digit" : undefined,
        hour12: !settings.use24Hour,
      }).format(now);
      const nextDate = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(now);

      setClock(timeText);
      setDateLabel(nextDate);
    }

    updateClock();
    const intervalId = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(intervalId);
  }, [settings.showSeconds, settings.use24Hour]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) {
      return;
    }

    audio.pause();
    audio.currentTime = 0;
    setIsPlaying(false);
  }, [settings.audioUrl]);

  useEffect(() => {
    const video = backgroundVideoRef.current;
    if (!video || settings.backgroundMode !== "video" || !settings.backgroundUrl.trim()) {
      return;
    }

    video.muted = false;
    video.volume = 1;

    void video.play().catch(() => {
      video.muted = true;
      void video.play().catch(() => {});
    });
  }, [settings.backgroundMode, settings.backgroundUrl]);

  useEffect(() => {
    if (!settings.showWeather || settings.weatherMode === "off") {
      return;
    }

    let cancelled = false;

    async function fetchWeather() {
      setWeatherLoading(true);
      setWeatherError("");

      try {
        let latitude: number | null = null;
        let longitude: number | null = null;
        let label = settings.weatherCity.trim();

        if (settings.weatherMode === "auto") {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: false,
              timeout: 10000,
              maximumAge: 300000,
            });
          });

          latitude = position.coords.latitude;
          longitude = position.coords.longitude;
          label = "Local weather";
        }

        if (settings.weatherMode === "city") {
          if (!label) {
            throw new Error("Enter a city name");
          }

          const geoResponse = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(label)}&count=1&language=en&format=json`
          );
          const geoPayload = (await geoResponse.json()) as {
            results?: Array<{ latitude: number; longitude: number; name: string; country?: string }>;
          };
          const firstResult = geoPayload.results?.[0];

          if (!firstResult) {
            throw new Error("City not found");
          }

          latitude = firstResult.latitude;
          longitude = firstResult.longitude;
          label = firstResult.country ? `${firstResult.name}, ${firstResult.country}` : firstResult.name;
        }

        if (latitude === null || longitude === null) {
          throw new Error("Weather location unavailable");
        }

        const weatherResponse = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code`
        );
        const weatherPayload = (await weatherResponse.json()) as {
          current?: { temperature_2m: number; weather_code: number };
        };

        if (!weatherPayload.current || cancelled) {
          return;
        }

        setWeather({
          label,
          temperature: `${Math.round(weatherPayload.current.temperature_2m)}°C`,
          codeText: weatherCodeMap[weatherPayload.current.weather_code] || "Weather",
        });
      } catch (error) {
        if (!cancelled) {
          setWeather(null);
          setWeatherError(error instanceof Error ? error.message : "Weather unavailable");
        }
      } finally {
        if (!cancelled) {
          setWeatherLoading(false);
        }
      }
    }

    void fetchWeather();
    const intervalId = window.setInterval(() => void fetchWeather(), 600000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [settings.showWeather, settings.weatherCity, settings.weatherMode]);

  const clockFontClassName = fontClasses[settings.font];

  const backgroundLayer = useMemo(() => {
    if (settings.backgroundMode === "image" && settings.backgroundUrl.trim()) {
      return (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-55"
          style={{ backgroundImage: `url(${settings.backgroundUrl.trim()})` }}
        />
      );
    }

    if (settings.backgroundMode === "video" && settings.backgroundUrl.trim()) {
      return (
        <video
          ref={backgroundVideoRef}
          className="absolute inset-0 h-full w-full object-cover opacity-50"
          src={settings.backgroundUrl.trim()}
          autoPlay
          loop
          playsInline
        />
      );
    }

    return null;
  }, [settings.backgroundMode, settings.backgroundUrl]);

  function updateSetting<Key extends keyof ClockSettings>(key: Key, value: ClockSettings[Key]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  async function toggleAudio() {
    const audio = audioRef.current;
    if (!audio || !settings.audioUrl.trim()) {
      return;
    }

    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
      return;
    }

    audio.pause();
    setIsPlaying(false);
  }

  function exportSettings() {
    const payload = JSON.stringify(settings, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "opentab-clock-settings.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function openImportPicker() {
    importInputRef.current?.click();
  }

  async function importSettings(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<ClockSettings>;
      setSettings(normalizeSettings(parsed));
    } catch {
      window.alert("Invalid settings JSON");
    } finally {
      event.target.value = "";
    }
  }

  async function handleBackgroundUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      setSettings((current) => ({
        ...current,
        backgroundMode: file.type.startsWith("video/") ? "video" : "image",
        backgroundUrl: dataUrl,
      }));
    } finally {
      event.target.value = "";
    }
  }

  async function handleAudioUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      setSettings((current) => ({
        ...current,
        audioUrl: dataUrl,
      }));
    } finally {
      event.target.value = "";
    }
  }

  function addFavoriteSite() {
    const label = siteLabel.trim();
    const url = normalizeUrl(siteUrl);

    if (!label || !url) {
      return;
    }

    setSettings((current) => ({
      ...current,
      favoriteSites: [...current.favoriteSites, { id: `${Date.now()}`, label, url }],
    }));
    setSiteLabel("");
    setSiteUrl("");
  }

  function removeFavoriteSite(id: string) {
    setSettings((current) => ({
      ...current,
      favoriteSites: current.favoriteSites.filter((site) => site.id !== id),
    }));
  }

  async function saveNow() {
    setSaveState("saving");
    try {
      await writeStoredSettings(settings);
      setSaveState("saved");
      setCustomLayoutDirty(false);
      setLayoutEditing(false);
    } catch {
      setSaveState("error");
    }
  }

  function startDrag(widget: WidgetKey, event: ReactPointerEvent<HTMLDivElement | HTMLButtonElement>) {
    if (settings.layout !== "custom" || !layoutEditing) {
      return;
    }

    const stage = stageRef.current;
    if (!stage) {
      return;
    }

    setDraggingWidget(widget);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onDragMove(event: ReactPointerEvent<HTMLElement>) {
    if (!draggingWidget || settings.layout !== "custom" || !layoutEditing) {
      return;
    }

    const stage = stageRef.current;
    if (!stage) {
      return;
    }

    const rect = stage.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;

    setSettings((current) => ({
      ...current,
      customPositions: {
        ...current.customPositions,
        [draggingWidget]: {
          x: clamp(x, 5, 95),
          y: clamp(y, 8, 92),
        },
      },
    }));
    setCustomLayoutDirty(true);
  }

  function stopDrag() {
    setDraggingWidget(null);
  }

  const weatherContent = settings.showWeather ? (
    weatherLoading ? (
      <div className="flex items-center gap-2 text-sm">
        <CloudSun className="h-4 w-4 [shape-rendering:crispEdges]" />
        <span>Loading weather...</span>
      </div>
    ) : weather ? (
      <div className="flex items-center gap-2 text-left">
        <CloudSun className="h-4 w-4 text-white [shape-rendering:crispEdges]" />
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.16em]">{weather.temperature}</p>
          <p className="text-xs text-white/55">
            {weather.label} · {weather.codeText}
          </p>
        </div>
      </div>
    ) : weatherError ? (
      <div className="text-xs text-white/50">{weatherError}</div>
    ) : null
  ) : null;

  const dateContent = <div className="text-xs uppercase tracking-[0.22em] text-white/45">{dateLabel || "Loading date"}</div>;

  const favoritesContent =
    settings.favoriteSites.length > 0 ? (
      <div className="flex max-w-3xl flex-wrap justify-center gap-3">
        {settings.favoriteSites.map((site) => (
          <a
            key={site.id}
            href={site.url}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 px-1 py-1 text-sm uppercase tracking-[0.14em] text-white/72 transition hover:text-white"
          >
            <Globe className="h-4 w-4 [shape-rendering:crispEdges]" />
            <span>{site.label}</span>
          </a>
        ))}
      </div>
    ) : null;

  const musicContent =
    settings.audioUrl.trim() ? (
      <button
        type="button"
        onClick={toggleAudio}
        className="flex items-center gap-3 px-1 py-1 text-sm uppercase tracking-[0.15em] text-white/72 transition hover:text-white"
      >
        {isPlaying ? <Pause className="h-4 w-4 [shape-rendering:crispEdges]" /> : <Play className="h-4 w-4 [shape-rendering:crispEdges]" />}
        <span>{isPlaying ? "Pause music" : "Play music"}</span>
      </button>
    ) : null;

  const settingsButton = (
    <button
      type="button"
      onClick={() => setSettingsOpen(true)}
      className="text-white/60 transition hover:text-white"
      aria-label="Open settings"
    >
      <Settings className="h-5 w-5 [shape-rendering:crispEdges]" />
    </button>
  );

  return (
    <main className={`relative min-h-screen overflow-hidden bg-[#030303] text-white ${monoFontClassName}`}>
      <div className="absolute inset-0">
        {backgroundLayer}
        {settings.showFade ? (
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.06),transparent_34%),linear-gradient(180deg,rgba(0,0,0,0.2),rgba(0,0,0,0.78))]" />
        ) : null}
      </div>

      <audio ref={audioRef} src={settings.audioUrl.trim() || undefined} loop />
      <input ref={importInputRef} type="file" accept="application/json" className="hidden" onChange={importSettings} />
      <input ref={backgroundUploadRef} type="file" accept="image/*,video/*" className="hidden" onChange={handleBackgroundUpload} />
      <input ref={audioUploadRef} type="file" accept="audio/*,video/*" className="hidden" onChange={handleAudioUpload} />

      <section
        ref={stageRef}
        onPointerMove={onDragMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        className="relative z-10 min-h-screen"
      >
        {settings.layout === "custom" && customLayoutDirty ? (
          <button
            type="button"
            onClick={() => void saveNow()}
            className="absolute left-4 top-4 z-30 border border-white/20 bg-black/55 px-3 py-2 text-xs uppercase tracking-[0.16em] text-white/80 transition hover:bg-white hover:text-black"
          >
            Save layout
          </button>
        ) : null}

        {settings.layout === "default" ? (
          <DefaultLayout
            clock={clock}
            clockFontClassName={clockFontClassName}
            dateContent={dateContent}
            weatherContent={weatherContent}
            favoritesContent={favoritesContent}
            musicContent={musicContent}
            settingsButton={settingsButton}
          />
        ) : null}

        {settings.layout === "split" ? (
          <SplitLayout
            clock={clock}
            clockFontClassName={clockFontClassName}
            dateContent={dateContent}
            weatherContent={weatherContent}
            favoritesContent={favoritesContent}
            musicContent={musicContent}
            settingsButton={settingsButton}
          />
        ) : null}

        {settings.layout === "corner" ? (
          <CornerLayout
            clock={clock}
            clockFontClassName={clockFontClassName}
            dateContent={dateContent}
            weatherContent={weatherContent}
            favoritesContent={favoritesContent}
            musicContent={musicContent}
            settingsButton={settingsButton}
          />
        ) : null}

        {settings.layout === "stack" ? (
          <StackLayout
            clock={clock}
            clockFontClassName={clockFontClassName}
            dateContent={dateContent}
            weatherContent={weatherContent}
            favoritesContent={favoritesContent}
            musicContent={musicContent}
            settingsButton={settingsButton}
          />
        ) : null}

        {settings.layout === "custom" ? (
          <CustomLayout
            clock={clock}
            clockFontClassName={clockFontClassName}
            dateContent={dateContent}
            weatherContent={weatherContent}
            favoritesContent={favoritesContent}
            musicContent={musicContent}
            settingsButton={settingsButton}
            positions={settings.customPositions}
            draggingWidget={draggingWidget}
            layoutEditing={layoutEditing}
            onStartDrag={startDrag}
          />
        ) : null}

        {settings.layout === "custom" && !layoutEditing ? (
          <button
            type="button"
            onClick={() => setLayoutEditing(true)}
            className="absolute bottom-6 left-1/2 z-30 -translate-x-1/2 px-3 py-2 text-xs uppercase tracking-[0.16em] text-white/60 transition hover:text-white"
          >
            Edit layout
          </button>
        ) : null}
      </section>

      <aside
        className={`absolute right-0 top-0 z-40 h-full w-full max-w-[380px] border-l-2 border-white/12 bg-[#080808]/95 p-5 backdrop-blur-md transition-transform duration-300 ${
          settingsOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-white/45">OpenTab</p>
            <h2 className="mt-1 text-lg font-semibold">Clock Settings</h2>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="flex h-10 w-10 items-center justify-center rounded-none border border-white/15 bg-white/5 transition hover:bg-white hover:text-black"
            aria-label="Close settings"
          >
            <X className="h-4 w-4 [shape-rendering:crispEdges]" />
          </button>
        </div>

        <div className="mb-4 flex items-center justify-between gap-3 border border-white/10 bg-white/[0.03] px-4 py-3 text-xs uppercase tracking-[0.16em] text-white/55">
          <span>
            {saveState === "saving" ? "Saving..." : saveState === "error" ? "Save failed" : "Auto-saved"}
          </span>
          <button
            type="button"
            onClick={() => void saveNow()}
            className="border border-white/15 px-3 py-1 text-white transition hover:bg-white hover:text-black"
          >
            Save
          </button>
        </div>

        <div className="h-[calc(100%-72px)] space-y-5 overflow-y-auto pr-1">
          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<Settings className="h-4 w-4 [shape-rendering:crispEdges]" />} title="Clock" />
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Font</span>
              <select
                value={settings.font}
                onChange={(event) => updateSetting("font", event.target.value as FontOption)}
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              >
                <option value="pressStart">Press Start 2P</option>
                <option value="silkscreen">Silkscreen</option>
                <option value="vt323">VT323</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Layout</span>
              <select
                value={settings.layout}
                onChange={(event) => {
                  const nextLayout = event.target.value as LayoutMode;
                  updateSetting("layout", nextLayout);
                  setLayoutEditing(nextLayout === "custom");
                }}
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              >
                <option value="default">Default</option>
                <option value="split">Split</option>
                <option value="corner">Corner</option>
                <option value="stack">Stack</option>
                <option value="custom">Custom drag/drop</option>
              </select>
            </label>
            {settings.layout === "custom" ? (
              <p className="flex items-center gap-2 text-xs text-white/45">
                <Move className="h-3 w-3 [shape-rendering:crispEdges]" />
                Custom mode me widgets ko drag karke place karo.
              </p>
            ) : null}
            <div className="flex gap-3">
              <Toggle label="Show seconds" checked={settings.showSeconds} onChange={(checked) => updateSetting("showSeconds", checked)} />
              <Toggle label="24 hour" checked={settings.use24Hour} onChange={(checked) => updateSetting("use24Hour", checked)} />
            </div>
            <Toggle label="Fade effect" checked={settings.showFade} onChange={(checked) => updateSetting("showFade", checked)} />
          </section>

          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<CloudSun className="h-4 w-4 [shape-rendering:crispEdges]" />} title="Weather" />
            <Toggle label="Show weather" checked={settings.showWeather} onChange={(checked) => updateSetting("showWeather", checked)} />
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Mode</span>
              <select
                value={settings.weatherMode}
                onChange={(event) => updateSetting("weatherMode", event.target.value as WeatherMode)}
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              >
                <option value="off">Off</option>
                <option value="auto">Auto location</option>
                <option value="city">Choose city</option>
              </select>
            </label>
            {settings.weatherMode === "city" ? (
              <label className="block text-sm">
                <span className="mb-2 block text-white/70">City</span>
                <input
                  value={settings.weatherCity}
                  onChange={(event) => updateSetting("weatherCity", event.target.value)}
                  placeholder="Delhi"
                  className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
                />
              </label>
            ) : null}
          </section>

          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<ImageIcon className="h-4 w-4 [shape-rendering:crispEdges]" />} title="Background" />
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Type</span>
              <select
                value={settings.backgroundMode}
                onChange={(event) => updateSetting("backgroundMode", event.target.value as BackgroundMode)}
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              >
                <option value="none">None</option>
                <option value="image">Image URL</option>
                <option value="video">Video URL</option>
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Media URL</span>
              <input
                value={settings.backgroundUrl}
                onChange={(event) => updateSetting("backgroundUrl", event.target.value)}
                placeholder={settings.backgroundMode === "video" ? "https://.../loop.mp4" : "https://.../wallpaper.jpg"}
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => backgroundUploadRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm transition hover:bg-white hover:text-black"
            >
              <Upload className="h-4 w-4 [shape-rendering:crispEdges]" />
              Upload image or video
            </button>
            <p className="text-xs text-white/45">Upload hone par file data URL ban kar extension storage me save hoti hai.</p>
          </section>

          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<Music2 className="h-4 w-4 [shape-rendering:crispEdges]" />} title="Music" />
            <label className="block text-sm">
              <span className="mb-2 block text-white/70">Music URL</span>
              <input
                value={settings.audioUrl}
                onChange={(event) => updateSetting("audioUrl", event.target.value)}
                placeholder="https://.../track.mp3"
                className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
              />
            </label>
            <button
              type="button"
              onClick={() => audioUploadRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm transition hover:bg-white hover:text-black"
            >
              <Upload className="h-4 w-4 [shape-rendering:crispEdges]" />
              Upload music or video
            </button>
            <p className="text-xs text-white/45">Audio bhi uploaded data ke form me extension ke storage area me hi save hota hai.</p>
          </section>

          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<Globe className="h-4 w-4 [shape-rendering:crispEdges]" />} title="Favorite Sites" />
            <input
              value={siteLabel}
              onChange={(event) => setSiteLabel(event.target.value)}
              placeholder="Site name"
              className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
            />
            <input
              value={siteUrl}
              onChange={(event) => setSiteUrl(event.target.value)}
              placeholder="github.com"
              className="w-full rounded-none border border-white/15 bg-black/50 px-3 py-2 text-white outline-none"
            />
            <button
              type="button"
              onClick={addFavoriteSite}
              className="flex w-full items-center justify-center gap-2 rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm transition hover:bg-white hover:text-black"
            >
              <Plus className="h-4 w-4 [shape-rendering:crispEdges]" />
              Add site
            </button>
            <div className="space-y-2">
              {settings.favoriteSites.map((site) => (
                <div key={site.id} className="flex items-center justify-between gap-3 border border-white/10 bg-black/35 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{site.label}</p>
                    <p className="truncate text-xs text-white/50">{site.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFavoriteSite(site.id)}
                    className="rounded-none border border-white/10 px-2 py-1 text-xs transition hover:bg-white hover:text-black"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-none border border-white/10 bg-white/[0.03] p-4">
            <SectionTitle icon={<Download className="h-4 w-4 [shape-rendering:crispEdges]" />} title="JSON" />
            <div className="flex gap-3">
              <button
                type="button"
                onClick={exportSettings}
                className="flex flex-1 items-center justify-center gap-2 rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm transition hover:bg-white hover:text-black"
              >
                <Download className="h-4 w-4 [shape-rendering:crispEdges]" />
                Export
              </button>
              <button
                type="button"
                onClick={openImportPicker}
                className="flex flex-1 items-center justify-center gap-2 rounded-none border border-white/15 bg-white/5 px-3 py-2 text-sm transition hover:bg-white hover:text-black"
              >
                <Upload className="h-4 w-4 [shape-rendering:crispEdges]" />
                Import
              </button>
            </div>
          </section>

          <section className="rounded-none border border-white/10 bg-white/[0.03] p-4 text-xs text-white/45">
            <div className="mb-2 flex items-center gap-2">
              <Video className="h-4 w-4 [shape-rendering:crispEdges]" />
              <Volume2 className="h-4 w-4 [shape-rendering:crispEdges]" />
              <CloudSun className="h-4 w-4 [shape-rendering:crispEdges]" />
            </div>
            Extension me uploads `chrome.storage.local` me save hote hain. Web preview me fallback `localStorage` use hota hai.
          </section>
        </div>
      </aside>

      {settingsOpen ? (
        <button
          type="button"
          aria-label="Close settings overlay"
          onClick={() => setSettingsOpen(false)}
          className="absolute inset-0 z-20 bg-black/45"
        />
      ) : null}
    </main>
  );
}

function DefaultLayout(props: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <ClockText clock={props.clock} clockFontClassName={props.clockFontClassName} />
      {props.favoritesContent ? <div className="mt-8">{props.favoritesContent}</div> : null}
      {props.musicContent ? <div className="mt-8">{props.musicContent}</div> : null}
      <div className="pointer-events-none absolute inset-x-0 bottom-8 flex items-end justify-between px-6 text-white/70">
        <div className="pointer-events-auto max-w-[40%] text-left">{props.weatherContent}</div>
        <div className="pointer-events-auto text-center">{props.dateContent}</div>
        <div className="pointer-events-auto flex max-w-[40%] justify-end">{props.settingsButton}</div>
      </div>
    </div>
  );
}

function SplitLayout(props: LayoutProps) {
  return (
    <div className="grid min-h-screen grid-cols-1 items-center gap-10 px-6 py-10 text-center md:grid-cols-[1.2fr_0.8fr] md:text-left">
      <div className="flex flex-col items-center md:items-start">
        <ClockText clock={props.clock} clockFontClassName={props.clockFontClassName} />
        <div className="mt-6">{props.dateContent}</div>
      </div>
      <div className="flex flex-col items-center gap-6 md:items-end">
        {props.weatherContent}
        {props.favoritesContent}
        {props.musicContent}
        {props.settingsButton}
      </div>
    </div>
  );
}

function CornerLayout(props: LayoutProps) {
  return (
    <div className="relative min-h-screen px-6 py-8">
      <div className="absolute left-6 top-8">{props.weatherContent}</div>
      <div className="absolute right-6 top-8">{props.settingsButton}</div>
      <div className="flex min-h-screen flex-col items-center justify-center text-center">
        <ClockText clock={props.clock} clockFontClassName={props.clockFontClassName} />
        {props.favoritesContent ? <div className="mt-8">{props.favoritesContent}</div> : null}
        {props.musicContent ? <div className="mt-6">{props.musicContent}</div> : null}
      </div>
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2">{props.dateContent}</div>
    </div>
  );
}

function StackLayout(props: LayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-8 text-center">
      {props.weatherContent ? <div className="mb-6">{props.weatherContent}</div> : null}
      <ClockText clock={props.clock} clockFontClassName={props.clockFontClassName} />
      <div className="mt-4">{props.dateContent}</div>
      {props.favoritesContent ? <div className="mt-8">{props.favoritesContent}</div> : null}
      {props.musicContent ? <div className="mt-6">{props.musicContent}</div> : null}
      <div className="mt-8">{props.settingsButton}</div>
    </div>
  );
}

function CustomLayout({
  clock,
  clockFontClassName,
  dateContent,
  weatherContent,
  favoritesContent,
  musicContent,
  settingsButton,
  positions,
  draggingWidget,
  layoutEditing,
  onStartDrag,
}: LayoutProps & {
  positions: Record<WidgetKey, WidgetPosition>;
  draggingWidget: WidgetKey | null;
  layoutEditing: boolean;
  onStartDrag: (widget: WidgetKey, event: ReactPointerEvent<HTMLDivElement | HTMLButtonElement>) => void;
}) {
  return (
    <div className="relative min-h-screen">
      <DraggableWidget widget="clock" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
        <ClockText clock={clock} clockFontClassName={clockFontClassName} />
      </DraggableWidget>
      <DraggableWidget widget="date" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
        {dateContent}
      </DraggableWidget>
      {weatherContent ? (
        <DraggableWidget widget="weather" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
          {weatherContent}
        </DraggableWidget>
      ) : null}
      {favoritesContent ? (
        <DraggableWidget widget="favorites" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
          {favoritesContent}
        </DraggableWidget>
      ) : null}
      {musicContent ? (
        <DraggableWidget widget="music" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
          {musicContent}
        </DraggableWidget>
      ) : null}
      <DraggableWidget widget="settings" positions={positions} draggingWidget={draggingWidget} layoutEditing={layoutEditing} onStartDrag={onStartDrag}>
        {settingsButton}
      </DraggableWidget>
    </div>
  );
}

function ClockText({ clock, clockFontClassName }: { clock: string; clockFontClassName: string }) {
  return (
    <h1 className={`${clockFontClassName} text-[2.1rem] leading-[1.25] text-white drop-shadow-[0_0_18px_rgba(255,255,255,0.16)] sm:text-[4.3rem]`}>
      {clock || "00:00:00"}
    </h1>
  );
}

function DraggableWidget({
  widget,
  positions,
  draggingWidget,
  layoutEditing,
  onStartDrag,
  children,
}: {
  widget: WidgetKey;
  positions: Record<WidgetKey, WidgetPosition>;
  draggingWidget: WidgetKey | null;
  layoutEditing: boolean;
  onStartDrag: (widget: WidgetKey, event: ReactPointerEvent<HTMLDivElement | HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  const position = positions[widget];
  const style: CSSProperties = {
    left: `${position.x}%`,
    top: `${position.y}%`,
    transform: "translate(-50%, -50%)",
  };

  return (
    <div
      style={style}
      onPointerDown={(event) => onStartDrag(widget, event)}
      className={`absolute text-center ${layoutEditing ? "cursor-grab" : ""} ${draggingWidget === widget ? "cursor-grabbing opacity-90" : ""}`}
    >
      {layoutEditing ? (
        <div className="mb-2 flex items-center justify-center gap-1 text-[10px] uppercase tracking-[0.18em] text-white/35">
          <Move className="h-3 w-3 [shape-rendering:crispEdges]" />
          <span>{widget}</span>
        </div>
      ) : null}
      {children}
    </div>
  );
}

type LayoutProps = {
  clock: string;
  clockFontClassName: string;
  dateContent: ReactNode;
  weatherContent: ReactNode;
  favoritesContent: ReactNode;
  musicContent: ReactNode;
  settingsButton: ReactNode;
};

function SectionTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-white/75">
      {icon}
      <span>{title}</span>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex flex-1 cursor-pointer items-center justify-between gap-3 rounded-none border border-white/10 bg-black/40 px-3 py-2 text-sm">
      <span className="text-white/75">{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-white" />
    </label>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
