type TenantLike = {
  tenantId: number;
  tenantName: string;
  isActive: boolean;
  subscriptionPackage: string;
  city: string | null;
  state: string | null;
};

export type TenantMapPoint = {
  tenantId: number;
  tenantName: string;
  active: boolean;
  subscriptionPackage: string;
  location: string;
  latitude: number;
  longitude: number;
};

/** Approximate state centers for India — used to place a tenant on the map from its firm's
 * City/State text when no geocoded coordinates are on file. Matched fuzzily (substring) so
 * common misspellings/abbreviations ("M.P", "GUJRAT", "U.P") still resolve. */
const STATE_CENTERS: Array<[RegExp, [number, number]]> = [
  [/GUJ|AHMEDABAD|GANDHINAGAR|BODAKDEV|SURAT|VADODARA|RAJKOT/, [22.2587, 71.1924]],
  [/RAJ/, [27.0238, 74.2179]],
  [/MAHAR|MUMBAI|PUNE/, [19.7515, 75.7139]],
  [/HARYANA|GURGAON|GURUGRAM/, [29.0588, 76.0856]],
  [/MADHYA|^M\.?P\.?$/, [22.9734, 78.6569]],
  [/UTTAR PRA|^U\.?P\.?$/, [26.8467, 80.9462]],
  [/DELHI|NCR/, [28.7041, 77.1025]],
  [/TAMIL|CHENNAI/, [11.1271, 78.6569]],
  [/TELANG|HYDERABAD/, [18.1124, 79.0193]],
  [/KARNAT|BANGALORE|BENGALURU/, [15.3173, 75.7139]],
  [/GOA/, [15.2993, 74.124]],
  [/ORIS|ODISHA/, [20.9517, 85.0985]],
  [/JAMMU|KASHMIR/, [33.7782, 76.5762]],
  [/ANDHRA/, [15.9129, 79.74]],
  [/BENGAL|KOLKATA/, [22.9868, 87.855]],
  [/PUNJAB/, [31.1471, 75.3412]],
  [/CH.*ATTIS|CHATIS/, [21.2787, 81.8661]],
  [/DAMAN|DIU/, [20.4283, 72.8397]],
  [/KERALA|KOCHI/, [10.8505, 76.2711]],
  [/BIHAR|PATNA/, [25.0961, 85.3131]],
  [/JHARKHAND|RANCHI/, [23.6102, 85.2799]],
  [/ASSAM|GUWAHATI/, [26.2006, 92.9376]],
  [/UTTARAKHAND/, [30.0668, 79.0193]],
  [/HIMACHAL/, [31.1048, 77.1734]],
];

const DEFAULT_CENTER: [number, number] = [22.2587, 71.1924]; // Gujarat — most common in this dataset

// Deterministic jitter so a tenant's pin doesn't move on every reload, but still spreads
// tenants that share a state apart instead of stacking on one point.
function seededJitter(seed: number) {
  const x = Math.sin(seed * 999331) * 10000;
  return x - Math.floor(x) - 0.5; // -0.5..0.5
}

export function resolveTenantCenter(city: string | null, state: string | null): [number, number] {
  const text = `${city ?? ""} ${state ?? ""}`.toUpperCase();
  for (const [pattern, center] of STATE_CENTERS) {
    if (pattern.test(text)) return center;
  }
  return DEFAULT_CENTER;
}

export function toTenantMapPoints(tenants: TenantLike[]): TenantMapPoint[] {
  return tenants
    .filter((t) => t.city || t.state)
    .map((t) => {
      const [lat, lng] = resolveTenantCenter(t.city, t.state);
      return {
        tenantId: t.tenantId,
        tenantName: t.tenantName,
        active: t.isActive,
        subscriptionPackage: t.subscriptionPackage,
        location: [t.city, t.state].filter(Boolean).join(", "),
        latitude: lat + seededJitter(t.tenantId) * 1.6,
        longitude: lng + seededJitter(t.tenantId * 7 + 3) * 1.6,
      };
    });
}
