import { useState, useRef, useCallback, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useInfiniteProviders, useProviderCategories } from "@/hooks/useSalon";
import { useAuthContext } from "@/context/AuthContext";
import { useLogout } from "@/hooks/useAuth";
import { professionalsApi } from "@/api/masters";
import { AppHeader } from "@/components/mobile/AppHeader";
import { CategoryChip } from "@/components/mobile/CategoryChip";
import { ProviderCard } from "@/components/mobile/ProviderCard";
import { SearchBar } from "@/components/mobile/SearchBar";
import { FilterBar } from "@/components/mobile/FilterBar";
import { FilterSheet } from "@/components/mobile/FilterSheet";
import { useUserLocation } from "@/hooks/useUserLocation";
import { countActiveFilters, loadDiscover, saveDiscover, type FilterValues } from "@/utils/filters";
import { localDateString } from "@/utils/slots";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { t } from "@/i18n";
import { useNextAvailable } from "@/hooks/useBooking";
import { bookingPrefillUrl } from "@/utils/slots";
import { useFavourites } from "@/hooks/useFavourites";
import { DiscoverHero } from "@/features/business/DiscoverHero";
import type { AvailableSlot, Provider } from "@/types";


export function SalonSelectorPage() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading: isLoadingUser, role } = useAuthContext();
  const showDashboard = isAuthenticated && (role === "provider_owner" || role === "professional" || role === "platform_admin");
  const logout = useLogout();
  const [search, setSearch] = useState("");
  // Last used filters + category are restored on the next visit
  const [initial] = useState(() => loadDiscover(window.localStorage, localDateString(new Date())));
  const [activeCategory, setActiveCategory] = useState(initial.category);
  const { favourites: saved, toggleFavourite } = useFavourites();
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterValues>(initial.filters);
  useEffect(() => {
    saveDiscover(window.localStorage, { filters, category: activeCategory });
  }, [filters, activeCategory]);
  const { location, status: locationStatus } = useUserLocation(filters.maxDistanceKm > 0);

  const { data: categories = [] } = useProviderCategories();

  const {
    data,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteProviders({
    q: search || undefined,
    category: activeCategory,
    filters,
    // Distance filter waits for the location; without one it is ignored rather than returning nothing
    location: filters.maxDistanceKm > 0 && locationStatus === "locating" ? null : location,
  });

  const filtered = data?.pages.flat() ?? [];

  // Search professionals by name when query is 2+ chars
  const { data: matchingProfessionals = [] } = useQuery({
    queryKey: ["professionals", "discover", search],
    queryFn: () => professionalsApi.discover({ search, limit: 5 }),
    enabled: search.length >= 2,
  });

  // Infinite scroll observer
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const handleObserver = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage]
  );
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(handleObserver, { threshold: 0.1 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [handleObserver]);

  function handleToggleSave(id: number) {
    toggleFavourite(id);
  }

  const hasActiveFilters = countActiveFilters(filters) > 0;

  // Introduces ProBook to visitors; signed-in people go straight to search
  const showHero = !isLoadingUser && !isAuthenticated;
  const Heading = showHero ? "h2" : "h1";

  const HeaderRight = (
    <div className="flex items-center gap-ds-2">
      <LanguageSwitcher />
      {isAuthenticated ? (
        <div className="flex items-center gap-ds-1">
          {showDashboard && (
            <Button
              variant="default"
              size="sm"
              className="h-[32px] rounded-ds-full px-ds-3 ds-label-small"
              onClick={() => navigate("/dashboard")}
            >
              {t("nav.dashboard")}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-[32px] rounded-ds-full px-ds-3 ds-label-small"
            onClick={() => logout.mutate(undefined)}
          >
            {t("profile.sign_out")}
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="h-[32px] rounded-ds-full px-ds-3 ds-label-small"
          onClick={() => navigate("/login")}
        >
          {t("providers.sign_in")}
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex flex-col min-h-full bg-ds-bg-secondary">
      <AppHeader variant="brand" rightElement={HeaderRight} />

      {showHero && <DiscoverHero />}

      {/* Search section */}
      <div className="px-ds-4 pt-ds-5 pb-ds-3 bg-ds-bg-primary">
        <Heading className="ds-h1 text-ds-text-primary mb-ds-3">{t("providers.find_nearby")}</Heading>

        {/* Search pill */}
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder={t("providers.search_placeholder")}
        />

        {/* Filter bar */}
        <FilterBar
          onOpenFilters={() => setFilterOpen(true)}
          hasActiveFilters={hasActiveFilters}
          activeNationality={filters.nationality}
          activeCount={countActiveFilters(filters)}
          openNow={filters.openNow}
          onToggleOpenNow={() => setFilters((prev) => ({ ...prev, openNow: !prev.openNow }))}
          activePriceRange={
            filters.minPrice || filters.maxPrice
              ? {
                  min: Number(filters.minPrice) || undefined,
                  max: Number(filters.maxPrice) || undefined,
                }
              : undefined
          }
        />
      </div>

      {filters.maxDistanceKm > 0 && (locationStatus === "denied" || locationStatus === "unavailable") && (
        <p className="px-ds-4 py-ds-2 bg-ds-bg-primary ds-caption text-ds-text-secondary">{t("filters.location_denied")}</p>
      )}

      {/* Category chips */}
      <div className="flex gap-ds-2 px-ds-4 py-ds-3 overflow-x-auto scrollbar-none bg-ds-bg-primary border-b border-ds-border">
        <CategoryChip
          key="All"
          label={t("providers.category.all")}
          active={activeCategory === "All"}
          onClick={() => setActiveCategory("All")}
        />
        {categories.map((cat) => (
          <CategoryChip
            key={cat}
            label={cat}
            active={activeCategory === cat}
            onClick={() => setActiveCategory(cat)}
          />
        ))}
      </div>

      {/* Results header */}
      <div className="flex items-center justify-between px-ds-4 py-ds-2">
        <span className="ds-body-small text-ds-text-secondary">
          {isLoading ? t("common.loading") : t("providers.count", { count: filtered.length })}
        </span>
        <Button
          variant="ghost"
          size="sm"
          className="ds-body-small text-ds-interactive h-auto py-0 px-0 flex items-center gap-[4px]"
          onClick={() => {
            setFilters((prev) => ({
              ...prev,
              sort: prev.sort === "nearest" ? "price_asc" : prev.sort === "price_asc" ? "price_desc" : "nearest",
            }));
          }}
        >
          {t("providers.sort")}
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            {filters.sort !== "price_desc" && (
              <path d="M6 1L9 4.5H3L6 1Z" fill={filters.sort === "price_asc" ? "currentColor" : "var(--ds-text-disabled)"} />
            )}
            {filters.sort !== "price_asc" && (
              <path d="M6 11L3 7.5H9L6 11Z" fill={filters.sort === "price_desc" ? "currentColor" : "var(--ds-text-disabled)"} />
            )}
          </svg>
        </Button>
      </div>

      {/* Matching professionals */}
      {matchingProfessionals.length > 0 && (
        <div className="px-ds-4 pb-ds-2">
          <p className="ds-label text-ds-text-secondary mb-ds-2">{t("nav.professionals")}</p>
          <div className="flex gap-ds-2 overflow-x-auto pb-ds-1">
            {matchingProfessionals.map((prof: any) => (
              <button
                key={prof.id}
                onClick={() => navigate(`/professionals/${prof.id}`)}
                className="flex items-center gap-ds-2 px-ds-3 py-ds-2 bg-ds-bg-primary border border-ds-border rounded-ds-xl shrink-0 hover:border-ds-interactive transition-colors"
              >
                {prof.avatar_url ? (
                  <img src={prof.avatar_url} alt="" className="w-[36px] h-[36px] rounded-full object-cover" />
                ) : (
                  <div className="w-[36px] h-[36px] rounded-full bg-ds-bg-secondary flex items-center justify-center text-ds-text-secondary ds-body-strong">
                    {prof.name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                )}
                <div className="text-left">
                  <p className="ds-body-strong text-ds-text-primary text-sm">{prof.name}</p>
                  {prof.experience_years && (
                    <p className="ds-caption text-ds-text-secondary">{prof.experience_years}y exp</p>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Provider list */}
      <div className="flex flex-col gap-ds-3 px-ds-4 pb-ds-4">
        {isLoading ? (
          Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-[100px] bg-ds-bg-primary rounded-ds-2xl border border-ds-border animate-pulse" />
          ))
        ) : filtered.length === 0 ? (
          <div className="text-center py-ds-12">
            <p className="ds-body text-ds-text-secondary">{t("providers.no_providers")}</p>
          </div>
        ) : (
          <>
            {(data?.pages ?? []).map((page, i) => (
              <ProviderPage
                key={i}
                providers={page}
                saved={saved}
                onToggleSave={handleToggleSave}
                onOpen={(id) => navigate(`/providers/${id}`)}
                onSlot={(providerId, slot) =>
                  navigate(bookingPrefillUrl(providerId, {
                    date: slot.slot_date,
                    time: slot.start_time.slice(0, 5),
                    professionalId: slot.professional_id,
                  }))
                }
              />
            ))}
            <div ref={sentinelRef} className="h-1" />
            {isFetchingNextPage && (
              <div className="flex justify-center py-ds-3">
                <div className="h-6 w-6 border-2 border-ds-interactive border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </>
        )}
      </div>

      <FilterSheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        values={filters}
        onApply={(v) => { setFilters(v); setFilterOpen(false); }}
        resultCount={filtered.length}
      />
    </div>
  );
}

/** One loaded page of providers, with their next free slots fetched in a single request. */
function ProviderPage({ providers, saved, onToggleSave, onOpen, onSlot }: {
  providers: Provider[];
  saved: number[];
  onToggleSave: (id: number) => void;
  onOpen: (id: number) => void;
  onSlot: (providerId: number, slot: AvailableSlot) => void;
}) {
  const { data: nextSlots } = useNextAvailable(providers.filter((p) => !p.is_demo).map((p) => p.id));
  return (
    <>
      {providers.map((provider) => (
        <ProviderCard
          key={provider.id}
          provider={provider}
          variant="list"
          saved={saved.includes(provider.id)}
          onToggleSave={onToggleSave}
          onClick={onOpen}
          nextSlots={provider.is_claimed === false ? undefined : nextSlots?.[String(provider.id)]}
          onSlotSelect={(slot) => onSlot(provider.id, slot)}
        />
      ))}
    </>
  );
}
