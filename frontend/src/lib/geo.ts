/**
 * Address -> map coordinates.
 *
 * 1. A built-in list of Indian industrial areas and cities (works offline).
 * 2. If the address isn't in the list, OpenStreetMap's free Nominatim search (no key needed;
 *    fine for a demo, but heavy production use needs a paid geocoder such as Google or MapmyIndia).
 */
export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
  source: "list" | "openstreetmap";
}

// Most specific names first: "peenya" must win over "bangalore"
const PLACES: [string, number, number][] = [
  ["peenya", 13.0285, 77.5197], ["bommasandra", 12.8182, 77.6894], ["electronic city", 12.8452, 77.6602],
  ["whitefield", 12.9698, 77.75], ["hosur road", 12.87, 77.63], ["yeshwanthpur", 13.0238, 77.5529],
  ["nelamangala", 13.0988, 77.3878], ["rajajinagar", 12.99, 77.55], ["hebbal", 13.0358, 77.597],
  ["hosur sipcot", 12.7409, 77.8253], ["hosur", 12.7409, 77.8253],
  ["ambattur", 13.1143, 80.1548], ["oragadam", 12.8398, 79.9572], ["guindy", 13.0067, 80.2025],
  ["sriperumbudur", 12.9696, 79.9438], ["maraimalai nagar", 12.79, 80.02], ["ranipet", 12.9272, 79.333],
  ["vellore", 12.9165, 79.1325], ["krishnagiri", 12.5266, 78.2144],
  ["sri city", 13.5303, 80.0382], ["tada", 13.59, 80.02],
  ["ring road textile", 21.186, 72.842], ["surat textile market", 21.186, 72.842], ["pandesara", 21.14, 72.82],
  ["sachin gidc", 21.08, 72.88], ["surat", 21.1702, 72.8311], ["bhiwandi", 19.2813, 73.0483],
  ["kalher", 19.23, 73.01], ["thane", 19.2183, 72.9781], ["dadar", 19.0178, 72.8478], ["vashi", 19.07, 73.0],
  ["navi mumbai", 19.033, 73.0297], ["mumbai", 19.076, 72.8777], ["pune", 18.5204, 73.8567],
  ["ankleshwar", 21.6264, 73.0033], ["vapi", 20.3721, 72.9106], ["jamnagar", 22.4707, 70.0577],
  ["ahmedabad", 23.0225, 72.5714], ["vadodara", 22.3072, 73.1812],
  ["ooty road", 12.2958, 76.6394], ["mysore", 12.2958, 76.6394], ["mysuru", 12.2958, 76.6394],
  ["coimbatore", 11.0168, 76.9558], ["madurai", 9.9252, 78.1198], ["trichy", 10.7905, 78.7047],
  ["hyderabad", 17.385, 78.4867], ["vijayawada", 16.5062, 80.648], ["visakhapatnam", 17.6868, 83.2185],
  ["kochi", 9.9312, 76.2673], ["mangalore", 12.9141, 74.856], ["hubli", 15.3647, 75.124], ["belgaum", 15.8497, 74.4977],
  ["nehru place", 28.55, 77.25], ["delhi", 28.6139, 77.209], ["gurgaon", 28.4595, 77.0266], ["noida", 28.5355, 77.391],
  ["vishwakarma industrial", 26.98, 75.77], ["jaipur", 26.9124, 75.7873], ["kolkata", 22.5726, 88.3639],
  ["bangalore", 12.9716, 77.5946], ["bengaluru", 12.9716, 77.5946], ["blr", 12.9716, 77.5946],
  ["chennai", 13.0827, 80.2707],
];

export function lookupPlace(address: string): GeoPoint | null {
  const a = address.toLowerCase();
  const hit = PLACES.find(([name]) => a.includes(name));
  return hit ? { lat: hit[1], lng: hit[2], label: hit[0], source: "list" } : null;
}

export async function geocode(address: string): Promise<GeoPoint | null> {
  const local = lookupPlace(address);
  if (local) return local;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(address)}`;
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/json" } });
    clearTimeout(timer);
    const rows = await res.json();
    if (Array.isArray(rows) && rows.length) {
      return { lat: Number(rows[0].lat), lng: Number(rows[0].lon), label: rows[0].display_name, source: "openstreetmap" };
    }
  } catch {
    /* offline or blocked: fall through */
  }
  return null;
}
