import { isGovernment } from "./rules.ts";
import type { Outlet } from "./types.ts";

/** 出来事を報じた国を、独立した媒体が報じた国と、国営・政府系の媒体だけが報じた国に分ける。並びは countries の順 */
export function splitCountries(countries: string[], reporting: Outlet[]) {
  const all = new Set(reporting.map((o) => o.country_code));
  const independent = new Set(reporting.filter((o) => !isGovernment(o)).map((o) => o.country_code));
  return {
    independent: countries.filter((c) => independent.has(c)),
    gov: countries.filter((c) => all.has(c) && !independent.has(c)),
  };
}
