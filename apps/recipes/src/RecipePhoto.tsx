import { useState } from "react";
import { ChefHat } from "lucide-react";

/**
 * A recipe's photo, loaded from where it lives (usually the source site).
 * No referrer is sent, so sites that block other sites' pages still serve it;
 * if it can't load, a plain placeholder shows instead of a broken image.
 */
export function RecipePhoto({ url, className, eager = false }: { url: string | null; className: string; eager?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!url || failed === url) {
    return <div aria-hidden="true" className={`${className} recipe-photo-empty`}><ChefHat size={28} /></div>;
  }
  return <img alt="" className={className} decoding="async" loading={eager ? "eager" : "lazy"} onError={() => setFailed(url)} referrerPolicy="no-referrer" src={url} />;
}
