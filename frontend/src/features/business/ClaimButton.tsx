import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { providersApi } from "@/api/salons";
import { useAuthContext } from "@/context/AuthContext";
import { authErrorKey } from "@/features/auth/authErrors";
import { toast } from "@/hooks/useToast";
import { t } from "@/i18n";

/** Starts a claim on an unowned listing: guests sign up first, signed-in owners claim directly. */
export function ClaimButton({ providerId, label, className }: Readonly<{ providerId: number; label: string; className: string }>) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated, role } = useAuthContext();
  const claim = useMutation({
    mutationFn: () => providersApi.claim(providerId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["providers", "my"] });
      navigate("/dashboard");
    },
    onError: (err) => toast({ title: t(authErrorKey(err, "claim")), variant: "destructive" }),
  });
  if (isAuthenticated && role !== "provider_owner") return null; // needs a business account
  return (
    <button
      type="button"
      disabled={claim.isPending}
      onClick={() => (isAuthenticated ? claim.mutate() : navigate(`/login?tab=business&claim=${providerId}`))}
      className={className}
    >
      {label}
    </button>
  );
}
