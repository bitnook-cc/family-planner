import { useState } from "react";
import type { FormEvent } from "react";
import { MapPinned, Search, Trash2 } from "lucide-react";
import type { WeatherLocationResult } from "../../integrations/weather";
import { useHousehold } from "../household/HouseholdContext";
import { useWeather } from "./WeatherContext";

export function WeatherSettings() {
  const { household, updateWeatherLocation } = useHousehold();
  const { searchLocations } = useWeather();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<WeatherLocationResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setError(null);
    setMessage(null);
    try {
      const locations = await searchLocations(query.trim());
      setResults(locations);
      if (!locations.length) setMessage("No matching locations were found.");
    } catch {
      setError("Location search is unavailable.");
    } finally {
      setSearching(false);
    }
  };

  const choose = async (location: WeatherLocationResult) => {
    setSavingId(location.id);
    setError(null);
    try {
      await updateWeatherLocation({
        name: location.name,
        latitude: location.latitude,
        longitude: location.longitude,
      });
      setResults([]);
      setQuery("");
      setMessage(`Weather location set to ${location.name}.`);
    } catch {
      setError("The weather location could not be saved.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="panel settings-section weather-settings">
      <div className="settings-section-heading">
        <span><MapPinned size={21} aria-hidden="true" /></span>
        <div><p className="section-eyebrow">Forecast</p><h3>Weather location</h3></div>
      </div>
      <p>
        {household?.weatherLocation
          ? `Currently showing weather for ${household.weatherLocation.name}.`
          : "Choose a city, suburb, or postcode. Homebase stores only the selected general location and coordinates."}
      </p>
      <form className="weather-location-search" onSubmit={(event) => void submit(event)}>
        <label>
          <span>City, suburb, or postcode</span>
          <input maxLength={160} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. Sydney NSW" value={query} />
        </label>
        <button disabled={searching || query.trim().length < 2} type="submit"><Search size={17} />{searching ? "Searching…" : "Search"}</button>
      </form>
      {results.length ? (
        <div className="weather-location-results" role="list" aria-label="Weather locations">
          {results.map((location) => (
            <div key={location.id} role="listitem">
              <button disabled={savingId !== null} onClick={() => void choose(location)} type="button">
                <span>{location.name}</span>
                <small>{location.latitude.toFixed(3)}, {location.longitude.toFixed(3)}</small>
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {household?.weatherLocation ? (
        <button className="secondary-button weather-remove-location" onClick={() => {
          setError(null);
          void updateWeatherLocation(null)
            .then(() => setMessage("Weather location removed."))
            .catch(() => setError("The weather location could not be removed."));
        }} type="button"><Trash2 size={16} />Remove location</button>
      ) : null}
      {message ? <p className="settings-message" role="status">{message}</p> : null}
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </section>
  );
}
