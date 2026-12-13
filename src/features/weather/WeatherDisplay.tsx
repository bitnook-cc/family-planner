import {
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Moon,
  Snowflake,
  Sun,
} from "lucide-react";

export function WeatherIcon({ code, isDay = true, size }: { code: number; isDay?: boolean; size: number }) {
  if (code === 0) return isDay
    ? <Sun size={size} aria-hidden="true" />
    : <Moon size={size} aria-hidden="true" />;
  if ([1, 2].includes(code)) return <CloudSun size={size} aria-hidden="true" />;
  if (code === 3) return <Cloud size={size} aria-hidden="true" />;
  if ([45, 48].includes(code)) return <CloudFog size={size} aria-hidden="true" />;
  if ([71, 73, 75, 77, 85, 86].includes(code)) return <Snowflake size={size} aria-hidden="true" />;
  if ([95, 96, 99].includes(code)) return <CloudLightning size={size} aria-hidden="true" />;
  return <CloudRain size={size} aria-hidden="true" />;
}
