import { Navigate, useParams } from "react-router-dom";
import { TOWNS } from "@/lib/towns";
import { BusinessSitePage } from "./BusinessSitePage";
import { TownPage } from "./TownPage";

/** Short addresses: `/@mia-nails` is a business's own page, `/luton` a town. Anything else goes home. */
export function HandlePage() {
  const { handle = "" } = useParams<{ handle: string }>();
  if (handle.startsWith("@")) return <BusinessSitePage key={handle} slug={handle.slice(1)} />;
  const town = handle.toLowerCase();
  if (Object.keys(TOWNS).includes(town)) return <TownPage key={town} slug={town} />;
  return <Navigate to="/" replace />;
}
