import { createContext, useContext } from "react";
import { translate } from "./translations";
import { englishTeamName, hebrewTeamName } from "../utils/teamNames";
import { localizedPlayerName } from "../utils/playerNames";
export const PreferencesContext = createContext({
  language: "he",
  theme: "light",
});
export function usePreferences() {
  const preferences = useContext(PreferencesContext);
  return {
    ...preferences,
    t: (text) => translate(text, preferences.language),
    teamName: (name) =>
      preferences.language === "he"
        ? hebrewTeamName(name)
        : englishTeamName(name),
    playerName: (name) => localizedPlayerName(name, preferences.language),
  };
}
