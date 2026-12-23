import { useNavigate } from "react-router-dom";
import { ProviderCard } from "@/components/mobile/ProviderCard";
import { useNextAvailable } from "@/hooks/useBooking";
import { useFavourites } from "@/hooks/useFavourites";
import type { Provider } from "@/types";
import { bookingPrefillUrl } from "@/utils/slots";

/** One loaded page of providers, with their next free slots fetched in a single request. */
export function ProviderList({ providers }: Readonly<{ providers: Provider[] }>) {
  const navigate = useNavigate();
  const { favourites, toggleFavourite } = useFavourites();
  const { data: nextSlots } = useNextAvailable(providers.filter((p) => !p.is_demo && p.is_claimed !== false).map((p) => p.id));
  return (
    <>
      {providers.map((provider) => (
        <ProviderCard
          key={provider.id}
          provider={provider}
          variant="list"
          saved={favourites.includes(provider.id)}
          onToggleSave={toggleFavourite}
          onClick={(id) => navigate(`/providers/${id}`)}
          nextSlots={nextSlots?.[String(provider.id)]}
          onSlotSelect={(slot) =>
            navigate(bookingPrefillUrl(provider.id, {
              date: slot.slot_date,
              time: slot.start_time.slice(0, 5),
              professionalId: slot.professional_id,
            }))
          }
        />
      ))}
    </>
  );
}
