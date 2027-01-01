import { MARINE_BOAT_MAKES, MARINE_ENGINE_MAKES } from "./marine";

const sorted = (names: readonly string[]) => [...names].sort((a, b) => a.localeCompare(b, "sv"));

/** Suggestions for the boat form (W2 "märkeslistor"), from the catalog. Free text is always allowed. */
export const BOAT_MAKES: readonly string[] = sorted(MARINE_BOAT_MAKES);

export const ENGINE_MAKES: readonly string[] = sorted(MARINE_ENGINE_MAKES);
