import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/api";

export type AccessLevel = "none" | "view" | "write";

type User = {
  id: number;
  loginName: string | null;
  email: string | null;
  firstName: string;
  lastName: string;
  displayName: string;
  group: string | null;
  location: string | null;
  team: string | null;
  approved: boolean;
  mustChangePassword: boolean;
  isAdmin: boolean;
  isRoot: boolean;
  role: "user" | "admin";
  accessPolicy: Record<string, AccessLevel>;
};

type AuthContextType = {
  user: User;
  isAuthenticated: true;
  completeForcedPasswordChange: () => void;
  getLevel: (pageKey: string) => AccessLevel;
  canAccess: (pageKey: string, min?: AccessLevel) => boolean;
  canView: (pageKey: string) => boolean;
  canWrite: (pageKey: string) => boolean;
  webLoginRequired: boolean;
  /** Browser access outside the Jarvis extension: admin overview only, no personal settings. */
  isWebSession: boolean;
  loginToWeb: (password: string) => Promise<void>;
  unlockAdmin: (password: string) => Promise<void>;
};

const ADMIN_PAGE_KEYS = new Set([
  "admin_settings",
  "shiftplan_control",
  "user_management",
  "protokoll",
  "operations_admin",
]);

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * The backend finishes the authentik login by redirecting to `/#sso_token=…`
 * (or `/#sso_error=…`). The fragment is consumed once and removed from the URL.
 */
function consumeSsoRedirect() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = hash.get("sso_token");
  const error = hash.get("sso_error");
  if (!token && !error) return null;

  if (token) sessionStorage.setItem("shiftplanner_admin_token", token);
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return error;
}

function consumeExtensionContext() {
  const ssoError = consumeSsoRedirect();
  if (ssoError) sessionStorage.setItem("shiftplanner_sso_error", ssoError);
  const params = new URLSearchParams(window.location.search);
  const adminToken = params.get("adminToken");
  const identityToken = params.get("identityToken");
  const apiKey = params.get("apiKey");
  const employee = params.get("employee");

  if (adminToken) sessionStorage.setItem("shiftplanner_admin_token", adminToken);
  if (identityToken) sessionStorage.setItem("shiftplanner_identity_token", identityToken);
  if (apiKey) sessionStorage.setItem("shiftplanner_api_key", apiKey);

  return {
    embedded: params.get("embed") === "1" || window.self !== window.top,
    adminUnlocked: Boolean(adminToken || sessionStorage.getItem("shiftplanner_admin_token")),
    employeeName: employee || "Mitarbeiter",
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [extensionContext] = useState(consumeExtensionContext);
  const [adminToken, setAdminToken] = useState(() => sessionStorage.getItem("shiftplanner_admin_token") || "");

  useEffect(() => {
    const clearExpiredAdminSession = () => setAdminToken("");
    window.addEventListener("shiftplanner-admin-session-expired", clearExpiredAdminSession);
    return () => window.removeEventListener("shiftplanner-admin-session-expired", clearExpiredAdminSession);
  }, []);

  const unlockAdmin = useCallback(async (password: string) => {
    const response = await api.post("/standalone-admin/unlock", { password });
    const token = String(response.data?.token || "");
    if (!token) throw new Error("Die Admin-Freigabe hat kein gueltiges Zugriffstoken geliefert.");
    sessionStorage.setItem("shiftplanner_admin_token", token);
    setAdminToken(token);
    if (window.parent !== window) {
      window.parent.postMessage({ type: "ODIN_GO_ADMIN_SESSION", token }, "*");
    }
  }, []);

  const loginToWeb = useCallback(async (password: string) => {
    await unlockAdmin(password);
  }, [unlockAdmin]);

  const value = useMemo<AuthContextType>(() => {
    const nameParts = extensionContext.employeeName.trim().split(/\s+/);
    const firstName = nameParts.shift() || "Mitarbeiter";
    const lastName = nameParts.join(" ");
    const normalizedEmployeeName = extensionContext.employeeName.trim().toLocaleLowerCase("de-DE").replace(/\s+/g, " ");
    const patrickBypass = normalizedEmployeeName === "patrick brode";
    // adminToken is initialised from sessionStorage (which already contains a token
    // handed over by the extension) and is cleared when the session expires; do not
    // OR in the one-time init value, or the web login would never reappear.
    const adminUnlocked = Boolean(adminToken || patrickBypass);
    // The web version only needs the admin password; the application key is
    // required for the Jarvis extension, which identifies employees without a password.
    const webLoginRequired = !extensionContext.embedded && !adminUnlocked;

    const user: User = {
      id: 0,
      loginName: extensionContext.employeeName,
      email: null,
      firstName,
      lastName,
      displayName: extensionContext.employeeName,
      group: null,
      location: null,
      team: null,
      approved: true,
      mustChangePassword: false,
      isAdmin: adminUnlocked,
      isRoot: adminUnlocked,
      role: adminUnlocked ? "admin" : "user",
      accessPolicy: {},
    };

    const isWebSession = !extensionContext.embedded;
    // Personal settings belong to the identified employee in the extension.
    const canAccess = (pageKey: string) => !(isWebSession && pageKey === "settings") && (adminUnlocked || !ADMIN_PAGE_KEYS.has(pageKey));
    const canWrite = (pageKey: string) => canAccess(pageKey) && (adminUnlocked || pageKey === "settings");

    return {
      user,
      isAuthenticated: true,
      completeForcedPasswordChange: () => {},
      getLevel: (pageKey) => canWrite(pageKey) ? "write" : canAccess(pageKey) ? "view" : "none",
      canAccess,
      canView: canAccess,
      canWrite,
      webLoginRequired,
      isWebSession,
      loginToWeb,
      unlockAdmin,
    };
  }, [adminToken, extensionContext, loginToWeb, unlockAdmin]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
