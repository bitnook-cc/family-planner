import { Scale } from "lucide-react";
import { UnitSettings } from "@homebase/ui";
import { SettingsCard } from "../settings/SettingsCard";

/** The units recipes and their shopping lines are shown in, on this device. */
export function RecipeUnitsSettings() {
  return (
    <SettingsCard
      description="Ingredient amounts, shopping items and oven temperatures in recipes are converted to these units."
      icon={<Scale size={18} aria-hidden="true" />}
      title="Recipe units"
      titleId="recipe-units"
    >
      <UnitSettings labelledBy="recipe-units" />
    </SettingsCard>
  );
}
