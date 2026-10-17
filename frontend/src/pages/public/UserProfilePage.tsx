import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuthContext } from "@/context/AuthContext";
import { useLogout } from "@/hooks/useAuth";
import { useGuestSession } from "@/hooks/useGuestSession";
import { bookingApi, BookingLookupResult } from "@/api/booking";
import { usersApi } from "@/api/users";
import { uploadsApi } from "@/api/uploads";
import { AppHeader } from "@/components/mobile/AppHeader";
import { t } from "@/i18n";
import { SignInMethods } from "@/features/auth/SignInMethods";

function IconCircle({ children }: { children: React.ReactNode }) {
  return (
    <div className="size-[36px] rounded-full bg-ds-bg-secondary flex items-center justify-center shrink-0 text-ds-text-secondary">
      {children}
    </div>
  );
}

function ChevronRight() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-ds-text-muted shrink-0">
      <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface MenuRowProps {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  onClick: () => void;
}

function MenuRow({ icon, label, subtitle, onClick }: MenuRowProps) {
  const height = subtitle ? "h-[58px]" : "h-[56px]";
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-ds-3 px-ds-4 ${height} border-b border-ds-border last:border-b-0 active:bg-ds-bg-secondary`}
    >
      <IconCircle>{icon}</IconCircle>
      <div className="flex-1 flex flex-col items-start min-w-0">
        <span className="ds-body-strong text-ds-text-primary">{label}</span>
        {subtitle && <span className="ds-caption text-ds-text-secondary">{subtitle}</span>}
      </div>
      <ChevronRight />
    </button>
  );
}

function InitialsAvatar({ name, imageUrl, onClick }: { name: string; imageUrl?: string; onClick?: () => void }) {
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase() || "G";
  return (
    <button type="button" onClick={onClick} className="relative shrink-0" aria-label="Change avatar">
      {imageUrl ? (
        <img src={imageUrl} alt="avatar" className="size-[72px] rounded-[10px] object-cover" />
      ) : (
        <div className="size-[72px] rounded-[10px] bg-ds-avatar-navy flex items-center justify-center">
          <span className="text-[28px] font-semibold text-ds-text-inverse leading-none">{initials}</span>
        </div>
      )}
      {onClick && (
        <div className="absolute -bottom-[6px] -right-[6px] size-[20px] rounded-full bg-ds-interactive flex items-center justify-center shadow-sm">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
            <path d="M1 11h10M6 1v8M6 1l-3 3M6 1l3 3" stroke="white" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      )}
    </button>
  );
}

export function UserProfilePage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, role, refreshUser } = useAuthContext();
  const logout = useLogout();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteAccount = useMutation({
    mutationFn: usersApi.deleteMe,
    onSuccess: () => {
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      window.location.href = "/";
    },
  });
  const { guestProfile, guestBookings } = useGuestSession();
  const isClient = isAuthenticated && role === "client";
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadAvatar = useMutation({
    mutationFn: async (file: File) => {
      const url = await uploadsApi.uploadImage(file, 400);
      await usersApi.updateMe({ avatar_url: url });
      return url;
    },
    onSuccess: () => refreshUser(),
  });

  function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) uploadAvatar.mutate(file);
  }

  const lookupPhone = isClient ? user?.phone : guestProfile?.phone;
  const { data: clientBookings = [] } = useQuery<BookingLookupResult[]>({
    queryKey: ["client-bookings", lookupPhone],
    queryFn: () => bookingApi.lookupByPhone(lookupPhone!),
    enabled: !!lookupPhone,
    staleTime: 0,
  });

  const displayName = isAuthenticated && user
    ? (user.name || user.email.split("@")[0])
    : (guestProfile?.name || t("profile.guest"));

  // For both guests and auth clients: use API lookup
  const guestUpcomingCount = !isAuthenticated ? clientBookings.filter((b) => new Date(b.starts_at) >= new Date()).length : null;
  const clientUpcomingCount = isClient ? clientBookings.filter((b) => new Date(b.starts_at) >= new Date()).length : null;

  const SettingsButton = (
    <button aria-label={t("common.settings")} className="size-[32px] rounded-full bg-ds-bg-secondary flex items-center justify-center text-ds-text-primary">
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
        <circle cx="10" cy="10" r="2" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.22 4.22l1.42 1.42M14.36 14.36l1.42 1.42M4.22 15.78l1.42-1.42M14.36 5.64l1.42-1.42" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </button>
  );

  const outerBg = isAuthenticated ? "bg-ds-bg-primary" : "bg-ds-bg-secondary";

  return (
    <div className={`flex flex-col min-h-full ${outerBg}`}>
      <AppHeader variant="title-action" title={t("profile.page_title")} rightElement={SettingsButton} />

      {/* Hidden file input for avatar upload */}
      {isAuthenticated && (
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFile} />
      )}

      {/* Profile card */}
      <div className="bg-ds-bg-primary border border-ds-border flex flex-col items-center gap-[6px] pt-6 pb-5">
        <InitialsAvatar
          name={displayName}
          imageUrl={user?.avatar_url ?? undefined}
          onClick={isAuthenticated ? () => fileRef.current?.click() : undefined}
        />
        <p className="ds-h4 text-ds-text-primary mt-[2px]">{displayName}</p>

        {isAuthenticated && user ? (
          <div className="flex items-center gap-[6px]">
            <span className="ds-body-small text-ds-text-muted">{user.email}</span>
            <button
              onClick={() => navigate(isClient ? "/profile/client" : "/profile/professional")}
              className="ds-label text-ds-text-primary"
            >
              · {t("profile.edit")}
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-ds-2 mt-ds-1">
            <button
              onClick={() => navigate("/login")}
              className="h-[44px] px-ds-6 bg-ds-interactive rounded-ds-2xl ds-body-strong text-ds-text-inverse"
            >
              {t("profile.sign_in_cta")}
            </button>
            <button
              onClick={() => navigate("/register/client")}
              className="ds-body-small text-ds-interactive"
            >
              {t("profile.create_account")}
            </button>
          </div>
        )}
      </div>

      {/* Menu */}
      <div className={`bg-ds-bg-primary border border-ds-border ${isAuthenticated ? "" : "mt-ds-3"}`}>
        <MenuRow
          icon={
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <rect x="2" y="3" width="14" height="13" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M6 1V5M12 1V5M2 8H16" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          }
          label={t("profile.my_bookings")}
          subtitle={
            guestUpcomingCount !== null
              ? guestUpcomingCount > 0
                ? t("profile.guest_bookings_count", { count: String(guestUpcomingCount) })
                : t("profile.no_bookings")
              : clientUpcomingCount !== null
                ? clientUpcomingCount > 0
                  ? t("profile.guest_bookings_count", { count: String(clientUpcomingCount) })
                  : t("profile.no_bookings")
                : undefined
          }
          onClick={() => {
            if (isClient || !isAuthenticated) {
              navigate("/bookings/client");
            } else if (isAuthenticated) {
              navigate("/sessions");
            }
          }}
        />
        {isAuthenticated && (
          <MenuRow
            icon={
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M9 2L11.09 6.26L16 7.27L12.5 10.67L13.18 15.59L9 13.36L4.82 15.59L5.5 10.67L2 7.27L6.91 6.26L9 2Z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
            label={t("profile.my_reviews")}
            onClick={() => navigate("/reviews/client")}
          />
        )}
        {isAuthenticated && (
          <MenuRow
            icon={
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <rect x="1" y="4" width="16" height="11" rx="2" stroke="currentColor" strokeWidth="1.4" />
                <path d="M1 8H17" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            }
            label={t("profile.payment_methods")}
            onClick={() => {}}
          />
        )}
        {isAuthenticated && (
          <MenuRow
            icon={
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M9 2C6.239 2 4 4.239 4 7V11L2 13H16L14 11V7C14 4.239 11.761 2 9 2Z" stroke="currentColor" strokeWidth="1.4" />
                <path d="M7 13C7 14.105 7.895 15 9 15C10.105 15 11 14.105 11 13" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            }
            label={t("profile.notifications")}
            onClick={() => navigate("/notifications")}
          />
        )}
        <MenuRow
          icon={
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth="1.4" />
              <path d="M9 10V10.5M6.5 7C6.5 5.619 7.619 5 9 5C10.381 5 11.5 5.619 11.5 7C11.5 8.381 9 9 9 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          }
          label={t("profile.help_support")}
          onClick={() => navigate("/help")}
        />
      </div>

      {/* Apple / Google sign-in methods + add a password */}
      {isAuthenticated && <SignInMethods />}

      {/* Legal links */}
      <div className="flex items-center justify-center gap-4 mt-ds-3 px-ds-4">
        <button onClick={() => navigate("/terms")} className="text-[12px] text-gray-400 hover:text-gray-600">
          Terms of Service
        </button>
        <span className="text-gray-300">|</span>
        <button onClick={() => navigate("/privacy")} className="text-[12px] text-gray-400 hover:text-gray-600">
          Privacy Policy
        </button>
      </div>

      {/* Sign out — only when authenticated */}
      {isAuthenticated && (
        <div className="bg-ds-bg-primary border border-ds-border mt-ds-3">
          <MenuRow
            icon={
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M7 3H3C2.448 3 2 3.448 2 4V14C2 14.552 2.448 15 3 15H7M12 12L16 9L12 6M16 9H7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            }
            label={t("profile.sign_out")}
            onClick={() => logout.mutate(undefined, { onSuccess: () => navigate("/") })}
          />
        </div>
      )}

      {/* Delete account — required by App Store / Google Play for apps with sign-up */}
      {isAuthenticated && (
        <div className="bg-ds-bg-primary border border-ds-border mt-ds-3">
          {!confirmDelete ? (
            <MenuRow
              icon={
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M3 5H15M7 5V3.5C7 3.224 7.224 3 7.5 3H10.5C10.776 3 11 3.224 11 3.5V5M5 5V14.5C5 14.776 5.224 15 5.5 15H12.5C12.776 15 13 14.776 13 14.5V5M7.5 8V12M10.5 8V12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              }
              label={t("profile.delete_account")}
              onClick={() => setConfirmDelete(true)}
            />
          ) : (
            <div className="p-ds-4 flex flex-col gap-ds-3">
              <p className="ds-body-strong text-ds-text-primary">{t("profile.delete_account")}</p>
              <p className="ds-caption text-ds-text-secondary">{t("profile.delete_account_desc")}</p>
              <div className="flex gap-ds-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleteAccount.isPending}
                  className="flex-1 h-[44px] rounded-ds-lg border border-ds-border ds-body-strong text-ds-text-primary"
                >
                  {t("profile.delete_account_cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => deleteAccount.mutate()}
                  disabled={deleteAccount.isPending}
                  className="flex-1 h-[44px] rounded-ds-lg bg-ds-feedback-error text-ds-text-inverse ds-body-strong disabled:opacity-60"
                >
                  {deleteAccount.isPending ? t("profile.delete_account_busy") : t("profile.delete_account_confirm")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Next booking preview */}
      {(() => {
        const allBookings = clientBookings.length > 0 ? clientBookings : guestBookings;
        const now = new Date();
        const next = allBookings
          .filter((b) => new Date(b.starts_at) >= now && ("status" in b ? b.status !== "cancelled" : true))
          .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())[0];
        if (!next) return null;
        return (
          <button
            type="button"
            onClick={() => navigate("/bookings/client")}
            className="mt-ds-3 mx-ds-4 bg-ds-bg-primary border border-ds-border rounded-ds-xl p-ds-3 flex flex-col gap-[6px] text-left w-[calc(100%-32px)]"
          >
            <div className="flex items-start justify-between gap-ds-2">
              <div className="flex-1 min-w-0">
                <p className="ds-body-strong text-ds-text-primary truncate">{next.service_name ?? t("profile.my_bookings")}</p>
                <p className="ds-caption text-ds-text-secondary truncate">{next.provider_name}</p>
              </div>
              <span className="ds-caption text-ds-interactive font-semibold shrink-0">View all →</span>
            </div>
            <span className="ds-caption text-ds-text-secondary">
              {new Date(next.starts_at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
              {" · "}
              {new Date(next.starts_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
            </span>
          </button>
        );
      })()}
    </div>
  );
}
