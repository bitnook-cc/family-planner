import { useState } from "react";
import { MapPinned, Trash2 } from "lucide-react";
import type { GooglePlaceDetails } from "../../integrations/googlePlaces";
import { useHousehold } from "../household/HouseholdContext";
import { GooglePlaceTypeahead } from "../places/GooglePlaceTypeahead";

export function WeatherSettings() {
  const { household, updateWeatherLocation } = useHousehold();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      setMessage(`Weather location set to ${location.name}.`);
    } catch {
      setError("The weather location could not be saved.");
    } finally {
      setSaving(false);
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
          : "Choose a city, suburb, postcode, or address. Homebase stores only the selected location and coordinates."}
      </p>
      <p>This location is also the departure point for opt-in driving estimates. For useful leave-by times, choose the actual starting address rather than a city centre.</p>
      <GooglePlaceTypeahead
        disabled={saving}
        householdId={household?.id ?? ""}
        id="weather-location"
        label="Household location"
        maxLength={500}
        onChange={setQuery}
        onPlaceSelected={choose}
        placeholder="Start typing a city, address, or place"
        value={query}
      />
      {household?.weatherLocation ? (
        <button className="secondary-button weather-remove-location" disabled={saving} onClick={() => {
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
        }} type="button"><Trash2 size={16} />Remove location</button>
      ) : null}
      {message ? <p className="settings-message" role="status">{message}</p> : null}
      {error ? <p className="settings-error" role="alert">{error}</p> : null}
    </section>
  );
}
