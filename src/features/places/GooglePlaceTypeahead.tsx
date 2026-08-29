import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { LoaderCircle, MapPin } from "lucide-react";
import {
  autocompleteGooglePlaces,
  getGooglePlaceDetails,
} from "../../integrations/googlePlaces";
import type {
  GooglePlaceDetails,
  GooglePlaceSuggestion,
} from "../../integrations/googlePlaces";

const SEARCH_DELAY_MS = 250;

function newSessionToken() {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-places`;
}

export function GooglePlaceTypeahead({
  householdId,
  id,
  label,
  value,
  onChange,
  onPlaceSelected,
  placeholder,
  maxLength = 500,
  disabled = false,
}: {
  householdId: string;
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onPlaceSelected?: (place: GooglePlaceDetails) => void | Promise<void>;
  placeholder?: string;
  maxLength?: number;
  disabled?: boolean;
}) {
  const reactId = useId().replaceAll(":", "");
  const listboxId = `${id}-${reactId}-suggestions`;
  const [suggestions, setSuggestions] = useState<GooglePlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const sessionTokenRef = useRef(newSessionToken());
  const skipQueryRef = useRef<string | null>(null);

  useEffect(() => {
    const query = value.trim();
    if (skipQueryRef.current === query) {
      skipQueryRef.current = null;
      return;
    }
    if (disabled || !householdId || query.length < 2) return;

    let current = true;
    const timeout = window.setTimeout(() => {
      if (!current) return;
      setSearching(true);
      setError(null);
      void autocompleteGooglePlaces(householdId, query, sessionTokenRef.current)
        .then((results) => {
          if (!current) return;
          setSuggestions(results);
          setActiveIndex(results.length ? 0 : -1);
          setOpen(Boolean(results.length));
        })
        .catch(() => {
          if (!current) return;
          setSuggestions([]);
          setOpen(false);
          setError("Location suggestions are unavailable. You can still type a location.");
        })
        .finally(() => {
          if (current) setSearching(false);
        });
    }, SEARCH_DELAY_MS);

    return () => {
      current = false;
      window.clearTimeout(timeout);
    };
  }, [disabled, householdId, value]);

  const chooseSuggestion = async (suggestion: GooglePlaceSuggestion) => {
    setSelecting(true);
    setOpen(false);
    setError(null);
    try {
      const place = await getGooglePlaceDetails(
        householdId,
        suggestion.id,
        sessionTokenRef.current,
      );
      skipQueryRef.current = place.name;
      sessionTokenRef.current = newSessionToken();
      setSuggestions([]);
      onChange(place.name);
      await onPlaceSelected?.(place);
    } catch {
      setError("That location could not be selected. You can still type a location.");
    } finally {
      setSelecting(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || !suggestions.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      void chooseSuggestion(suggestions[activeIndex]);
    }
  };

  return (
    <div className="google-place-typeahead">
      <label htmlFor={id}>{label}</label>
      <div className="google-place-input-wrap">
        <MapPin aria-hidden="true" size={17} />
        <input
          aria-activedescendant={open && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-expanded={open}
          autoComplete="off"
          disabled={disabled || selecting}
          id={id}
          maxLength={maxLength}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            onChange(event.target.value);
            setSuggestions([]);
            setActiveIndex(-1);
            setError(null);
            setOpen(false);
          }}
          onFocus={() => setOpen(Boolean(suggestions.length))}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          role="combobox"
          value={value}
        />
        {searching || selecting ? <LoaderCircle aria-label="Loading locations" className="typeahead-spinner" size={17} /> : null}
        {open && suggestions.length ? (
          <div className="google-place-suggestions" id={listboxId} role="listbox">
            {suggestions.map((suggestion, index) => (
              <button
                aria-selected={activeIndex === index}
                className={activeIndex === index ? "active" : ""}
                id={`${listboxId}-${index}`}
                key={suggestion.id}
                onClick={() => void chooseSuggestion(suggestion)}
                onPointerDown={(event) => event.preventDefault()}
                role="option"
                type="button"
              >
                <strong>{suggestion.primaryText}</strong>
                {suggestion.secondaryText ? <span>{suggestion.secondaryText}</span> : null}
              </button>
            ))}
            <p aria-label="Google Maps" className="google-places-attribution" translate="no">Google Maps</p>
          </div>
        ) : null}
      </div>
      {error ? <p className="typeahead-help" role="status">{error}</p> : null}
    </div>
  );
}
