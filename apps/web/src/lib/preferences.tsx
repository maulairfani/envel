import * as React from "react";

export type ThemePreference = "light" | "dark" | "system";

interface PreferencesContextValue {
  theme: ThemePreference;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  privacyMode: boolean;
  setPrivacyMode: (enabled: boolean) => void;
  togglePrivacyMode: () => void;
  recentEnvSuggestions: string[];
  addRecentEnvSuggestion: (envelopeId: string) => void;
}

const STORAGE_KEY = "envel.preferences.v1";

interface StoredPreferences {
  theme: ThemePreference;
  privacyMode: boolean;
  recentEnvSuggestions: string[];
}

const defaultStored: StoredPreferences = {
  theme: "light",
  privacyMode: false,
  recentEnvSuggestions: [],
};

function loadPreferences(): StoredPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStored;
    const parsed = JSON.parse(raw) as Partial<StoredPreferences>;
    return {
      theme:
        parsed.theme === "light" ||
        parsed.theme === "dark" ||
        parsed.theme === "system"
          ? parsed.theme
          : "light",
      privacyMode: Boolean(parsed.privacyMode),
      recentEnvSuggestions: Array.isArray(parsed.recentEnvSuggestions)
        ? parsed.recentEnvSuggestions.filter(
            (x): x is string => typeof x === "string",
          )
        : [],
    };
  } catch {
    return defaultStored;
  }
}

const PreferencesContext = React.createContext<PreferencesContextValue | null>(
  null,
);

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [prefs, setPrefs] = React.useState<StoredPreferences>(() =>
    typeof window !== "undefined" ? loadPreferences() : defaultStored,
  );

  const [systemDark, setSystemDark] = React.useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const resolvedTheme: "light" | "dark" =
    prefs.theme === "system" ? (systemDark ? "dark" : "light") : prefs.theme;

  React.useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolvedTheme);
    document.documentElement.setAttribute(
      "data-privacy",
      prefs.privacyMode ? "true" : "false",
    );
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs, resolvedTheme]);

  const setTheme = React.useCallback((theme: ThemePreference) => {
    setPrefs((prev) => ({ ...prev, theme }));
  }, []);

  const toggleTheme = React.useCallback(() => {
    setPrefs((prev) => ({
      ...prev,
      theme: resolvedTheme === "dark" ? "light" : "dark",
    }));
  }, [resolvedTheme]);

  const setPrivacyMode = React.useCallback((privacyMode: boolean) => {
    setPrefs((prev) => ({ ...prev, privacyMode }));
  }, []);

  const togglePrivacyMode = React.useCallback(() => {
    setPrefs((prev) => ({ ...prev, privacyMode: !prev.privacyMode }));
  }, []);

  const addRecentEnvSuggestion = React.useCallback((envelopeId: string) => {
    setPrefs((prev) => ({
      ...prev,
      recentEnvSuggestions: [
        envelopeId,
        ...prev.recentEnvSuggestions.filter((id) => id !== envelopeId),
      ].slice(0, 6),
    }));
  }, []);

  const value = React.useMemo<PreferencesContextValue>(
    () => ({
      theme: prefs.theme,
      resolvedTheme,
      setTheme,
      toggleTheme,
      privacyMode: prefs.privacyMode,
      setPrivacyMode,
      togglePrivacyMode,
      recentEnvSuggestions: prefs.recentEnvSuggestions,
      addRecentEnvSuggestion,
    }),
    [
      prefs,
      resolvedTheme,
      setTheme,
      toggleTheme,
      setPrivacyMode,
      togglePrivacyMode,
      addRecentEnvSuggestion,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = React.useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used within PreferencesProvider");
  }
  return ctx;
}
