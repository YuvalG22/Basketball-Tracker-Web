import { AFEKA_NAME_EN, AFEKA_NAME_HE } from "../utils/teamNames";
import { useEffect, useState } from "react";
import { PreferencesContext } from "./context";
export default function PreferencesProvider({
  children
}) {
  const [language, setLanguage] = useState("he");
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("basketball-theme");
      return ["dark", "sofascore", "midnight", "ember", "violet"].includes(saved) ? "dark" : "light";
    } catch { return "light"; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "he" ? "rtl" : "ltr";
    document.title = language === "he" ? `${AFEKA_NAME_HE} כדורסל` : `${AFEKA_NAME_EN} Basketball`;
    try {
      localStorage.setItem("basketball-language", language);
    } catch {/* Storage is optional. */}
  }, [language]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("basketball-theme", theme);
    } catch {/* Storage is optional. */}
  }, [theme]);
  return <PreferencesContext.Provider value={{
    language,
    setLanguage,
    theme,
    setTheme
  }}>{children}</PreferencesContext.Provider>;
}
