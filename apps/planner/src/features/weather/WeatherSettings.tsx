import { useState } from "react";
import { MapPin, MapPinned } from "lucide-react";
import type { GooglePlaceDetails } from "../../integrations/googlePlaces";
import { useHousehold } from "../household/HouseholdContext";
import { GooglePlaceTypeahead } from "../places/GooglePlaceTypeahead";
import { SettingsCard, SettingsStatus } from "../settings/SettingsCard";
import { useWeather } from "./WeatherContext";

export function WeatherSettings() {
  const { household, updateWeatherLocation } = useHousehold();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = household?.weatherLocation;
  const { weather } = useWeather();

  const choose = async (location: GooglePlaceDetails) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await updateWeatherLocation({
        name: location.name,
        latitude: location.latitude,
        longitude: location.longitude,
      });
      setQuery("");
      setMessage(`Weather location set to ${location.name}.`);
    } catch {
      setError("The weather location could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    void updateWeatherLocation(null)
      .then(() => {
        setQuery("");
        setMessage("Weather location removed.");
      })
      .catch(() => setError("The weather location could not be removed."))
      .finally(() => setSaving(false));
  };

  return (
    <SettingsCard
      className="weather-settings"
      description="Used for the forecast and as the starting point for leave-by times."
      icon={<MapPinned size={20} />}
      title="Home location" tone="shopping"
      titleId="weather-settings-title"
    >
      {current ? (
        <div className="current-location">
          <MapPin size={18} aria-hidden="true" />
          <span>{current.name}</span>
          <button className="btn btn-ghost" disabled={saving} onClick={remove} type="button">Remove</button>
        </div>
      ) : null}
      <GooglePlaceTypeahead
        disabled={saving}
        householdId={household?.id ?? ""}
        id="weather-location"
        label={current ? "Change household location" : "Household location"}
        maxLength={500}
        onChange={setQuery}
        onPlaceSelected={choose}
        placeholder="Street address, suburb or postcode"
        value={query}
      />
      <SettingsStatus message={message} />
      <SettingsStatus error message={error} />
      {weather ? (
        <p className="settings-footnote">
          Forecast from <a href={weather.attribution.url} rel="noreferrer" target="_blank">{weather.attribution.label}</a>
        </p>
      ) : null}
    </SettingsCard>
  );
}
