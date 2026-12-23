import { describe, expect, it, vi } from "vitest";

vi.mock("@/i18n", () => ({ t: (key: string) => key }));
import { authErrorKey, validateFields } from "./authErrors";

const http = (status: number, detail?: unknown) => ({ response: { status, data: { detail } } });

describe("authErrorKey", () => {
  it("tells apart the failures a person can act on", () => {
    expect(authErrorKey(new Error("Network Error"), "register")).toBe("auth.err.network");
    expect(authErrorKey(http(401), "signin")).toBe("login.invalid_credentials");
    expect(authErrorKey(http(429), "signin")).toBe("auth.err.too_many");
    expect(authErrorKey(http(409, "Email already registered"), "claim")).toBe("auth.err.email_taken");
    expect(authErrorKey(http(409, "This business already has an owner"), "claim")).toBe("auth.err.claim");
    expect(authErrorKey(http(400, "Invite has expired"), "invite")).toBe("auth.err.invite");
    expect(authErrorKey(http(422, [{ loc: ["body", "email"] }]), "register")).toBe("auth.err.email");
    expect(authErrorKey(http(500), "register")).toBe("common.error");
  });
});

describe("validateFields", () => {
  it("reports missing, malformed and short values", () => {
    expect(validateFields({ name: " ", email: "a@b", password: "short" }, ["name", "email", "password"])).toEqual({
      name: "auth.err.required", email: "auth.err.email", password: "auth.err.password",
    });
    expect(validateFields({ name: "Mia", email: "mia@example.com", password: "longenough" }, ["name", "email"])).toEqual({});
  });
});
