/* ------------------------------------------------ */
/* USERS – USER MANAGEMENT PAGE                     */
/* ------------------------------------------------ */

import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { BarChart3, Plus, Trash2, Users as UsersIcon, CalendarHeart, Pencil, Save, X, ChevronDown, ChevronUp, Download } from "lucide-react";
import { EnterprisePageShell, EnterpriseCard, EnterpriseFeatureHero, EnterpriseHeader } from "../layout/EnterpriseLayout";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";

import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";

import { useAuth } from "../../context/AuthContext";
import { api } from "../../api/api";
import { useLanguage, getLanguageLocale } from "../../context/LanguageContext";
import { formatAbsoluteDateTime, formatRelativeTime } from "../../utils/loginStatus";

import { AddUserModal } from "../users/AddUserModal";
import { UserVacationDialog } from "../users/UserVacationDialog";
import { EmployeeStatistics } from "../users/EmployeeStatistics";
import { UserPreferenceEditor } from "../users/UserPreferenceEditor";
import { fetchAllVacations } from "../../api/vacations";
import type { Absence } from "../../api/absences";
import { FieldHelp } from "../ui/FieldHelp";

/* ------------------------------------------------ */
/* TYPES                                           */
/* ------------------------------------------------ */

interface User {
  id: number;
  firstName: string | null;
  lastName: string | null;
  loginName: string | null;
  email: string | null;
  group: string;
  department?: string | null;
  approved: boolean;
  isAdmin: boolean;
  isRoot?: boolean;
  provisionedFromShiftplan?: boolean;
  shiftplanManual?: boolean;
  provisionedEmployeeName?: string | null;
  hasShiftPreferences?: boolean;
  /** Number of months with different shift wishes than the employee's usual ones. */
  monthlyDeviationCount?: number;
  lastLogin?: string | null;
  createdAt: string;
}

interface UserPreferences {
  preferredShifts?: string[];
  unwantedShifts?: string[];
  preferredHolidays?: string[];
  maxNightsPerMonth?: number | null;
  preferredDays?: string[];
  blockedDays?: string[];
  avoidColleagues?: string[];
  preferredColleagues?: Array<{ id: number; name: string }>;
  /** Admin switch "Wunschkollegen im Generator"; the selection is stored either way. */
  colleaguesGeneratorEnabled?: boolean;
  monthlyPreferences?: Record<string, { preferred_shifts?: string[]; unwanted_shifts?: string[] }> | null;
  notes?: string | null;
  updatedAt?: string | null;
}

/* ------------------------------------------------ */
/* HELPERS                                         */
/* ------------------------------------------------ */

function getDisplayName(user: User) {
  return `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.loginName || user.email || "-";
}

const USERS_COPY = {
  de: {
    title: "USER MANAGEMENT",
    subtitle: "Mitarbeiter, Rechte und Jarvis-SSO-Zuordnung verwalten",
    addUser: "User anlegen",
    introExternal: "Alle Mitarbeiter werden über ihre Equinix-E-Mail eindeutig der Jarvis-SSO-Identität zugeordnet. Es gibt keine Mitarbeiterpasswörter.",
    introCompetence: "Kompetenzprofile werden in den Schichtplan-Einstellungen gepflegt und hier nur zur Einordnung angezeigt.",
    user: "User",
    department: "Abteilung",
    source: "Quelle",
    competence: "Kompetenz",
    login: "Jarvis SSO",
    role: "Rolle",
    status: "Status",
    actions: "Aktionen",
    loading: "User werden geladen…",
    empty: "Keine User gefunden",
    shiftplan: "Shiftplan",
    external: "Extern / anderes Team",
    noProfile: "Noch kein Profil",
    profile: "Profil",
    neverLoggedIn: "E-Mail fehlt",
    lastLogin: "SSO bereit",
    ago: "vor",
    active: "Aktiv",
    pending: "Ausstehend",
    root: "Root",
    admin: "Admin",
    userRole: "User",
    rights: "Rechte",
    approve: "Freigeben",
    delete: "Löschen",
    deleteConfirm: "User wirklich löschen?",
    deleteFinal: "Dieser Vorgang ist endgültig.",
    adminToggle: "Admin",
    shiftPrefs: "Dienstwünsche",
    shiftPrefsYes: "Konfiguriert",
    shiftPrefsNo: "Nicht konfiguriert",
    lastLoginAt: "Zuletzt eingeloggt",
    neverLoggedInAt: "Noch nie eingeloggt",
  },
  en: {
    title: "USER MANAGEMENT",
    subtitle: "Manage employees, access rights, and Jarvis SSO mapping",
    addUser: "Add user",
    introExternal: "Every employee is mapped to their Jarvis SSO identity through the Equinix email address. Employee passwords are not used.",
    introCompetence: "Competence profiles stay in shift admin settings and are shown here as read-only context.",
    user: "User",
    department: "Department",
    source: "Source",
    competence: "Competence",
    login: "Jarvis SSO",
    role: "Role",
    status: "Status",
    actions: "Actions",
    loading: "Loading users…",
    empty: "No users found",
    shiftplan: "Shiftplan",
    external: "External / other team",
    noProfile: "No profile yet",
    profile: "Profile",
    neverLoggedIn: "Email missing",
    lastLogin: "SSO ready",
    ago: "ago",
    active: "Active",
    pending: "Pending",
    root: "Root",
    admin: "Admin",
    userRole: "User",
    rights: "Rights",
    approve: "Approve",
    delete: "Delete",
    deleteConfirm: "Delete user now?",
    deleteFinal: "This action is permanent.",
    adminToggle: "Admin",
    shiftPrefs: "Shift preferences",
    shiftPrefsYes: "Configured",
    shiftPrefsNo: "Not configured",
    lastLoginAt: "Last login",
    neverLoggedInAt: "Never logged in",
  },
  ro: {
    title: "USER MANAGEMENT",
    subtitle: "Administrare utilizatori, drepturi si stare de login",
    addUser: "Adauga utilizator",
    introExternal: "Aici pot fi creati si utilizatori care nu exista in planul de ture, de exemplu pentru alte echipe sau doar pentru distributia tichetelor.",
    introCompetence: "Profilurile de competenta raman in setarile de administrare a turelor si sunt afisate aici doar informativ.",
    user: "Utilizator",
    department: "Departament",
    source: "Sursa",
    competence: "Competenta",
    login: "Login",
    role: "Rol",
    status: "Stare",
    actions: "Actiuni",
    loading: "Se incarca utilizatorii…",
    empty: "Nu au fost gasiti utilizatori",
    shiftplan: "Shiftplan",
    external: "Extern / alta echipa",
    noProfile: "Inca fara profil",
    profile: "Profil",
    neverLoggedIn: "Nu s-a autentificat niciodata",
    lastLogin: "Ultima autentificare",
    ago: "in urma",
    active: "Activ",
    pending: "In asteptare",
    root: "Root",
    admin: "Admin",
    userRole: "Utilizator",
    rights: "Drepturi",
    approve: "Aproba",
    delete: "Sterge",
    deleteConfirm: "Stergi acest utilizator?",
    deleteFinal: "Aceasta actiune este definitiva.",
    adminToggle: "Admin",
    shiftPrefs: "Preferinte ture",
    shiftPrefsYes: "Configurat",
    shiftPrefsNo: "Neconfigurat",
    lastLoginAt: "Ultima autentificare",
    neverLoggedInAt: "Nu s-a autentificat niciodata",
  },
  ar: {
    title: "إدارة المستخدمين",
    subtitle: "إدارة المستخدمين والصلاحيات وحالة تسجيل الدخول",
    addUser: "إضافة مستخدم",
    introExternal: "يمكن أيضاً إنشاء مستخدمين غير موجودين في خطة الشفت، مثلاً لفرق أخرى أو لتوزيع التذاكر فقط.",
    introCompetence: "تبقى ملفات الكفاءة في إعدادات إدارة الشفت وتُعرض هنا للقراءة فقط.",
    user: "المستخدم",
    department: "القسم",
    source: "المصدر",
    competence: "الكفاءة",
    login: "تسجيل الدخول",
    role: "الدور",
    status: "الحالة",
    actions: "الإجراءات",
    loading: "جارٍ تحميل المستخدمين…",
    empty: "لم يتم العثور على مستخدمين",
    shiftplan: "Shiftplan",
    external: "خارجي / فريق آخر",
    noProfile: "لا يوجد ملف بعد",
    profile: "الملف",
    neverLoggedIn: "لم يسجل الدخول من قبل",
    lastLogin: "آخر تسجيل دخول",
    ago: "منذ",
    active: "نشط",
    pending: "قيد الانتظار",
    root: "Root",
    admin: "Admin",
    userRole: "مستخدم",
    rights: "الصلاحيات",
    approve: "اعتماد",
    delete: "حذف",
    deleteConfirm: "هل تريد حذف هذا المستخدم؟",
    deleteFinal: "هذا الإجراء نهائي.",
    adminToggle: "Admin",
    shiftPrefs: "تفضيلات الورديات",
    shiftPrefsYes: "مُعَد",
    shiftPrefsNo: "غير مُعَد",
    lastLoginAt: "آخر تسجيل دخول",
    neverLoggedInAt: "لم يسجل الدخول بعد",
  },
} as const;

function getSsoDotClass(hasSsoIdentity: boolean) {
  return hasSsoIdentity ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.45)]" : "bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.45)]";
}

/* ------------------------------------------------ */
/* COMPONENT                                       */
/* ------------------------------------------------ */

export default function Users() {
  const { canAccess } = useAuth();
  const { language } = useLanguage();
  const locale = getLanguageLocale(language);
  const copy = USERS_COPY[language as keyof typeof USERS_COPY] || USERS_COPY.en;

  /* 🔑 WRITE = darf verwalten */
  const canManageUsers = canAccess("user_management", "write");

  /* ------------------------------------------------ */
  /* STATE                                           */
  /* ------------------------------------------------ */

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [vacationUser, setVacationUser] = useState<User | null>(null);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<{ firstName: string; lastName: string; email: string; } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [expandedUserId, setExpandedUserId] = useState<number | null>(null);
  const [preferenceDetails, setPreferenceDetails] = useState<Record<number, UserPreferences | null>>({});
  // Vacation entries (incl. wishes of the employee) shown inside the expanded wish panel.
  const [vacationPreview, setVacationPreview] = useState<Record<number, Absence[]>>({});
  const [savingNotesForUser, setSavingNotesForUser] = useState<number | null>(null);
  const [userMessage, setUserMessage] = useState("");
  // Filter: everybody / only employees who submitted wishes / only those without wishes.
  const [wishFilter, setWishFilter] = useState<"all" | "submitted" | "missing">("all");

  /* ------------------------------------------------ */
  /* LOAD USERS                                      */
  /* ------------------------------------------------ */

  async function loadUsers() {
    setLoading(true);
    setLoadError("");
    try {
      const res = await api.get<User[]>("/admin/users");
      const list = Array.isArray(res.data) ? res.data : [];
      setUsers(list);
    } catch (err: any) {
      console.error("LOAD USERS ERROR:", err);
      setLoadError(err?.response?.data?.message || "Die Mitarbeiter konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  /* ------------------------------------------------ */
  /* DELETE USER                                     */
  /* ------------------------------------------------ */

  async function deleteUser(userId: number, email: string) {
    const ok = window.confirm(
      `${copy.deleteConfirm}\n\n${email}\n\n${copy.deleteFinal}`
    );
    if (!ok) return;

    try {
      await api.delete(`/admin/users/${userId}`);
      loadUsers();
    } catch (err) {
      console.error("DELETE USER ERROR:", err);
      loadUsers();
    }
  }

  async function togglePreferences(userId: number) {
    if (expandedUserId === userId) {
      setExpandedUserId(null);
      return;
    }

    setExpandedUserId(userId);
    fetchAllVacations(userId)
      .then((entries) => setVacationPreview((prev) => ({ ...prev, [userId]: entries })))
      .catch(() => setVacationPreview((prev) => ({ ...prev, [userId]: [] })));
    if (Object.prototype.hasOwnProperty.call(preferenceDetails, userId)) return;

    try {
      const res = await api.get(`/admin/users/${userId}/preferences`);
      setPreferenceDetails((prev) => ({ ...prev, [userId]: { ...(res.data?.preferences || { notes: null }), colleaguesGeneratorEnabled: res.data?.preferredColleaguesEnabled === true } }));
    } catch (err) {
      console.error("LOAD USER PREFERENCES ERROR:", err);
      setPreferenceDetails((prev) => ({ ...prev, [userId]: null }));
    }
  }

  async function reloadPreferences(userId: number) {
    try {
      const res = await api.get(`/admin/users/${userId}/preferences`);
      setPreferenceDetails((prev) => ({ ...prev, [userId]: { ...(res.data?.preferences || { notes: null }), colleaguesGeneratorEnabled: res.data?.preferredColleaguesEnabled === true } }));
      setUsers((current) => current.map((entry) => (entry.id === userId ? { ...entry, hasShiftPreferences: true } : entry)));
    } catch (err) {
      console.error("RELOAD USER PREFERENCES ERROR:", err);
    }
  }

  async function saveUserNotes(userId: number) {
    const notes = preferenceDetails[userId]?.notes || "";
    setSavingNotesForUser(userId);
    try {
      const response = await api.put(`/admin/users/${userId}/preferences/notes`, { notes });
      setPreferenceDetails((current) => ({
        ...current,
        [userId]: {
          ...(current[userId] || {}),
          notes: response.data?.preferences?.notes || null,
          updatedAt: response.data?.preferences?.updatedAt || current[userId]?.updatedAt,
        },
      }));
    } catch (error) {
      console.error("SAVE USER NOTES ERROR:", error);
    } finally {
      setSavingNotesForUser(null);
    }
  }

  async function exportPreferencesMarkdown() {
    if (!canManageUsers || users.length === 0) return;
    setUserMessage("Wünsche werden exportiert …");
    const rows = await Promise.all(users.map(async (user) => {
      try {
        const response = await api.get(`/admin/users/${user.id}/preferences`);
        return { user, preferences: response.data?.preferences || null, colleaguesEnabled: response.data?.preferredColleaguesEnabled === true };
      } catch {
        return { user, preferences: null, colleaguesEnabled: false };
      }
    }));
    const preferredColleaguesEnabled = rows.some((row) => row.colleaguesEnabled);
    const lines = [
      "# Mitarbeiterwünsche",
      "",
      `Export erstellt: ${new Date().toLocaleString(locale)}`,
      `Anzahl Mitarbeiter: ${rows.length}`,
      `Wunschkollegen im Generator: ${preferredColleaguesEnabled ? "aktiv" : "deaktiviert (Auswahl gespeichert, wird ignoriert)"}`,
      "",
    ];
    for (const { user, preferences } of rows) {
      const name = getDisplayName(user);
      lines.push(`## ${name}`);
      lines.push(`- E-Mail: ${user.email || user.loginName || "–"}`);
      lines.push(`- Letzter Login: ${user.lastLogin ? formatAbsoluteDateTime(user.lastLogin, locale) : "–"}`);
      if (!preferences) { lines.push("- Keine Wünsche gespeichert.", ""); continue; }
      const labels: Array<[string, unknown]> = [
        ["Bevorzugte Schichten", preferences.preferredShifts],
        ["Unerwünschte Schichten", preferences.unwantedShifts],
        ["Bevorzugte Feiertage", preferences.preferredHolidays],
        ["Bevorzugte Tage", preferences.preferredDays],
        ["Gesperrte Tage", preferences.blockedDays],
        ["Zu vermeidende Kollegen", preferences.avoidColleagues],
        ["Wunschkollegen", Array.isArray(preferences.preferredColleagues) ? preferences.preferredColleagues.map((colleague: any) => colleague?.name || `#${colleague?.id}`) : []],
        ["Max. Nachtschichten/Monat", preferences.maxNightsPerMonth],
        ["Nachtschicht-Modell", preferences.nightModel === "SHORT" ? "Kurze Nachtschicht" : preferences.nightModel ? "7-Tage-Nachtblock" : null],
        ["Max. Wochenenden/Monat", preferences.maxWeekendsPerMonth],
        ["Monatliche Präferenzen", preferences.monthlyPreferences],
        ["Notizen", preferences.notes],
        ["Zuletzt geändert", preferences.updatedAt ? formatAbsoluteDateTime(preferences.updatedAt, locale) : null],
      ];
      for (const [label, value] of labels) lines.push(`- ${label}: ${renderPreferenceValue(value)}`);
      lines.push("");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `mitarbeiterwuensche-${new Date().toISOString().slice(0, 10)}.md`; anchor.click();
    URL.revokeObjectURL(url);
    setUserMessage("Markdown-Export wurde erstellt.");
  }

  function renderPreferenceValue(value: unknown): string {
    if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : "–";
    if (value == null || value === "") return "–";
    if (typeof value === "object") {
      const entries = Object.entries(value as Record<string, unknown>);
      if (entries.length === 0) return "–";
      return entries.map(([key, entry]) => `${key}: ${renderPreferenceValue(entry)}`).join("; ");
    }
    return String(value);
  }

  /** Months in which the employee asked for other shifts than usual (sorted, with a readable label). */
  function deviatingMonths(prefs: UserPreferences | null | undefined) {
    const monthly = prefs?.monthlyPreferences;
    if (!monthly || typeof monthly !== "object") return [];
    return Object.entries(monthly)
      .map(([key, value]) => {
        const preferred = Array.isArray(value?.preferred_shifts) ? value.preferred_shifts.map(String) : [];
        const unwanted = Array.isArray(value?.unwanted_shifts) ? value.unwanted_shifts.map(String) : [];
        const [year, month] = key.split("-").map(Number);
        const label = Number.isInteger(year) && Number.isInteger(month)
          ? new Date(year, month - 1, 1).toLocaleDateString(language === "de" ? "de-DE" : "en-US", { month: "long", year: "numeric" })
          : key;
        return { key, label, preferred, unwanted };
      })
      .filter((entry) => entry.preferred.length > 0 || entry.unwanted.length > 0)
      .sort((left, right) => left.key.localeCompare(right.key));
  }

  function renderPreferenceChips(value: unknown, tone: "default" | "success" | "warning" | "danger" = "default") {
    const entries = Array.isArray(value)
      ? value.map((entry) => String(entry ?? "").trim()).filter(Boolean)
      : String(value ?? "").trim()
        ? [String(value)]
        : [];
    if (entries.length === 0) {
      return <span className="text-xs text-muted-foreground">Keine Angabe</span>;
    }

    const toneClass = {
      default: "border-slate-500/30 bg-slate-500/10 text-slate-200",
      success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
      warning: "border-amber-500/30 bg-amber-500/10 text-amber-300",
      danger: "border-red-500/30 bg-red-500/10 text-red-300",
    }[tone];

    return (
      <div className="flex flex-wrap gap-1.5">
        {entries.map((entry) => (
          <Badge key={entry} variant="outline" className={`${toneClass} text-[11px] font-semibold`}>
            {entry}
          </Badge>
        ))}
      </div>
    );
  }

  function renderPreferenceCard(title: string, description: string, content: ReactNode, accent: string) {
    return (
      <div className={`rounded-xl border ${accent} bg-background/60 p-3 shadow-sm`}>
        <div className="text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">{title}</div>
        <div className="mt-1 text-xs text-muted-foreground">{description}</div>
        <div className="mt-3">{content}</div>
      </div>
    );
  }

  function renderLastLogin(value: string | null | undefined) {
    if (!value) return <span className="text-xs text-muted-foreground">{copy.neverLoggedInAt}</span>;
    const absolute = formatAbsoluteDateTime(value, locale);
    const relative = formatRelativeTime(value, locale);
    return (
      <div>
        <div className="text-sm font-medium text-foreground">{absolute || copy.neverLoggedInAt}</div>
        {relative ? <div className="mt-0.5 text-xs text-muted-foreground">{relative}</div> : null}
      </div>
    );
  }

  function startEditing(user: User) {
    setEditingUserId(user.id);
    setSavingEdit(false);
    setEditError("");
    setEditingDraft({
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      email: user.email ?? user.loginName ?? "",
    });
  }

  function cancelEditing() {
    setEditingUserId(null);
    setEditingDraft(null);
    setSavingEdit(false);
    setEditError("");
  }

  async function saveEditing(userId: number) {
    if (!editingDraft) return;

    setSavingEdit(true);
    setEditError("");

    try {
      await api.patch(`/admin/users/${userId}`, {
        firstName: editingDraft.firstName.trim(),
        lastName: editingDraft.lastName.trim(),
        email: editingDraft.email.trim(),
      });
      cancelEditing();
      await loadUsers();
    } catch (err: any) {
      setEditError(err?.response?.data?.message || "Unable to save user changes.");
      setSavingEdit(false);
    }
  }

  const wishCounts = useMemo(() => {
    const submitted = users.filter((user) => Boolean(user.hasShiftPreferences)).length;
    return { all: users.length, submitted, missing: users.length - submitted };
  }, [users]);

  const userRows = useMemo(
    () => users
      .filter((user) => wishFilter === "all" || (wishFilter === "submitted") === Boolean(user.hasShiftPreferences))
      .map((user) => ({
        user,
        displayName: getDisplayName(user),
      })),
    [users, wishFilter]
  );

  /* ------------------------------------------------ */
  /* RENDER                                          */
  /* ------------------------------------------------ */

  const [usersView, setUsersView] = useState<"users" | "stats">("users");

  return (
    <EnterprisePageShell>
      {/* HEADER */}
      <EnterpriseHeader
        title={copy.title}
        subtitle={<span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{copy.subtitle}</span>}
        icon={<UsersIcon className="w-5 h-5 text-indigo-400" />}
        rightContent={
          canManageUsers && (
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="h-7 px-3 text-[11px] font-bold tracking-wider uppercase" onClick={() => void exportPreferencesMarkdown()} disabled={loading || users.length === 0}>
                <Download className="w-3.5 h-3.5 mr-2" /> Wünsche exportieren
              </Button>
              <FieldHelp text={language === "de" ? "Erstellt eine Übersicht aller Mitarbeiterwünsche als Textdatei zum Herunterladen." : "Creates an overview of all employee wishes as a text file to download."} />
              <Button
                size="sm"
                className="h-7 px-3 text-[11px] font-bold tracking-wider uppercase bg-indigo-600/90 hover:bg-indigo-600 text-white shadow-sm border-transparent"
                onClick={() => setAddUserOpen(true)}
              >
                <Plus className="w-3.5 h-3.5 mr-2" />
                {copy.addUser}
              </Button>
              <FieldHelp text={language === "de" ? "Öffnet ein Fenster, in dem du einen neuen Benutzer anlegst. Die nötigen Angaben werden dort abgefragt." : "Opens a window where you create a new user. The required details are asked there."} />
            </div>
          )
        }
      />

      {/* TABS: user list | statistics */}
      <div role="tablist" aria-label={language === "de" ? "Benutzerverwaltung" : "User management"} className="flex gap-1 border-b border-white/10">
        {([["users", language === "de" ? "Benutzer" : "Users", UsersIcon], ["stats", language === "de" ? "Statistik" : "Statistics", BarChart3]] as const).map(([key, label, Icon]) => (
          <button key={key} type="button" role="tab" aria-selected={usersView === key} onClick={() => setUsersView(key)}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${usersView === key ? "border-indigo-400 text-white" : "border-transparent text-slate-400 hover:text-slate-200"}`}>
            <Icon className="h-4 w-4" />{label}
          </button>
        ))}
      </div>

      {usersView === "stats" ? <EmployeeStatistics /> : (
        <>
      <EnterpriseFeatureHero
        tone="cyan"
        eyebrow={copy.subtitle}
        title={copy.title}
        description={copy.introExternal}
        metrics={[
          { label: copy.user, value: loading ? copy.loading : users.length },
          { label: copy.actions, value: canManageUsers ? copy.addUser : "Read only" },
          { label: "Identitaet", value: "Jarvis SSO" },
        ]}
      />

      <EnterpriseCard className="mb-4">
        <div className="flex flex-col gap-2 text-sm text-muted-foreground">
          <p>{copy.introExternal}</p>
          {userMessage ? <p className="font-semibold text-cyan-300">{userMessage}</p> : null}
        </div>
      </EnterpriseCard>

      {/* WISH FILTER */}
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label={language === "de" ? "Filter nach Wünschen" : "Filter by wishes"}>
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{language === "de" ? "Wünsche" : "Wishes"}</span>
        <FieldHelp text={language === "de" ? "Filtert die Mitarbeiterliste danach, ob Wünsche abgegeben wurden. „Keine Wünsche“ zeigt alle, die noch nichts eingereicht haben." : "Filters the employee list by whether wishes were submitted. 'No wishes' shows everyone who has not submitted anything yet."} />
        {([
          ["all", language === "de" ? "Alle" : "All", wishCounts.all],
          ["submitted", language === "de" ? "Wünsche abgegeben" : "Wishes submitted", wishCounts.submitted],
          ["missing", language === "de" ? "Keine Wünsche" : "No wishes", wishCounts.missing],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            aria-pressed={wishFilter === key}
            onClick={() => setWishFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${wishFilter === key
              ? (key === "missing" ? "border-amber-400/60 bg-amber-500/20 text-amber-100" : "border-indigo-400/60 bg-indigo-500/20 text-indigo-100")
              : "border-border/40 text-muted-foreground hover:bg-muted/40"}`}
          >
            {label} <span className="ml-1 opacity-80">({count})</span>
          </button>
        ))}
      </div>

      {/* TABLE */}
      <EnterpriseCard
        noPadding
        className="flex flex-1 min-h-0 flex-col overflow-hidden"
        style={{ background: "transparent", border: "0", boxShadow: "none" }}
      >
        <div className="overflow-auto border rounded-xl bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.user}</TableHead>
                <TableHead>{language === "de" ? "E-Mail" : "Email"}</TableHead>
                <TableHead>{copy.lastLoginAt}</TableHead>
                <TableHead>{copy.source}</TableHead>
                <TableHead>{copy.shiftPrefs}</TableHead>
                <TableHead className="text-right">{copy.actions}</TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-[13px] text-[#4b5563]">
                    {copy.loading}
                  </TableCell>
                </TableRow>
              ) : loadError ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center">
                    <div className="mx-auto max-w-lg rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                      <div className="font-semibold">Mitarbeiter konnten nicht geladen werden</div>
                      <div className="mt-1 text-xs text-red-300/80">{loadError}</div>
                      <Button type="button" size="sm" variant="outline" className="mt-3 border-red-400/30 text-red-200 hover:bg-red-500/10" onClick={() => void loadUsers()}>
                        Erneut laden
                      </Button>
                      <FieldHelp text={language === "de" ? "Lädt die Mitarbeiterliste erneut, nachdem sie nicht geladen werden konnte." : "Loads the employee list again after it could not be loaded."} />
                    </div>
                  </TableCell>
                </TableRow>
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-[13px] text-[#4b5563]">
                    {copy.empty}
                  </TableCell>
                </TableRow>
              ) : userRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-[13px] text-muted-foreground">
                    {language === "de" ? "Keine Mitarbeiter für diesen Filter." : "No employees match this filter."}
                  </TableCell>
                </TableRow>
              ) : (
                userRows.map(({ user, displayName }) => {
                  const isEditing = editingUserId === user.id && editingDraft !== null;
                  const hasSsoIdentity = Boolean(user.email);

                  const prefs = preferenceDetails[user.id];
                  return (
                    <Fragment key={user.id}>
                    <TableRow>
                      <TableCell className="font-medium">
                        {isEditing && editingDraft ? (
                          <div className="space-y-2">
                            <Input
                              value={editingDraft.firstName}
                              onChange={(event) => setEditingDraft({ ...editingDraft, firstName: event.target.value })}
                            />
                            <FieldHelp text={language === "de" ? "Vorname des Benutzers, so wie er in Listen und Plänen angezeigt wird." : "First name of the user, as shown in lists and plans."} />
                            <Input
                              value={editingDraft.lastName}
                              onChange={(event) => setEditingDraft({ ...editingDraft, lastName: event.target.value })}
                            />
                            <FieldHelp text={language === "de" ? "Nachname des Benutzers, so wie er in Listen und Plänen angezeigt wird." : "Last name of the user, as shown in lists and plans."} />
                          </div>
                        ) : (
                          <>
                          <button
                            type="button"
                            onClick={() => togglePreferences(user.id)}
                            className="flex items-center gap-2 text-left hover:text-blue-300"
                            title={expandedUserId === user.id ? (language === "de" ? "Wünsche ausblenden" : "Hide wishes") : (language === "de" ? "Wünsche anzeigen" : "Show wishes")}
                          >
                            {expandedUserId === user.id ? <ChevronUp className="h-4 w-4 text-blue-300" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                            <span className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${getSsoDotClass(hasSsoIdentity)}`} />
                            <span>{displayName}</span>
                          </button>
                          <FieldHelp text={language === "de" ? "Klappt die Wunschliste dieses Mitarbeiters auf oder zu. Dort siehst du Schichtwünsche und Notizen." : "Expands or collapses this employee's wish list. It shows shift wishes and notes."} />
                          </>
                        )}
                      </TableCell>

                      <TableCell>
                        {isEditing && editingDraft ? (
                          <>
                          <Input
                            type="email"
                            value={editingDraft.email}
                            onChange={(event) => setEditingDraft({ ...editingDraft, email: event.target.value })}
                            placeholder="name@equinix.com"
                            aria-label={language === "de" ? "E-Mail-Adresse" : "Email address"}
                          />
                          <FieldHelp text={language === "de" ? "E-Mail-Adresse des Benutzers, über die er erreichbar ist." : "Email address of the user, used to reach them."} />
                          </>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className={`inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${getSsoDotClass(hasSsoIdentity)}`} />
                            <span>{user.email || "-"}</span>
                          </div>
                        )}
                      </TableCell>

                      <TableCell>{renderLastLogin(user.lastLogin)}</TableCell>

                      <TableCell>
                        {user.provisionedFromShiftplan && !user.shiftplanManual ? (
                          <Badge className="border-cyan-500/30 bg-cyan-500/15 text-cyan-300">
                            {copy.shiftplan}
                          </Badge>
                        ) : (
                          <Badge className="border-amber-500/30 bg-amber-500/15 text-amber-300">
                            {language === "de" ? "Manuell / leere Planzeile" : "Manual / empty schedule row"}
                          </Badge>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          {user.hasShiftPreferences ? (
                            <Badge className="border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
                              <CalendarHeart className="w-3 h-3 mr-1" />
                              {copy.shiftPrefsYes}
                            </Badge>
                          ) : (
                            <Badge className="border-slate-500/30 bg-slate-500/15 text-slate-400">
                              {copy.shiftPrefsNo}
                            </Badge>
                          )}
                          {(user.monthlyDeviationCount || 0) > 0 ? (
                            <Badge className="border-violet-500/30 bg-violet-500/15 text-violet-300" title={language === "de" ? "Abweichende Schichtwünsche für einzelne Monate/Tage – im aufgeklappten Wunsch-Bereich einsehbar" : "Different shift wishes for individual months/days – see the expanded wish area"}>
                              {language === "de" ? `Abweichend: ${user.monthlyDeviationCount} Monat(e)` : `Deviating: ${user.monthlyDeviationCount} month(s)`}
                            </Badge>
                          ) : null}
                          <span
                            className={`inline-flex h-3 w-3 shrink-0 rounded-full ${user.hasShiftPreferences ? "bg-emerald-400 shadow-[0_0_9px_rgba(52,211,153,0.55)]" : "border border-slate-600 bg-slate-800"}`}
                            title={user.hasShiftPreferences ? (language === "de" ? "Wünsche wurden abgegeben" : "Preferences submitted") : (language === "de" ? "Keine Wünsche abgegeben" : "No preferences submitted")}
                            aria-label={user.hasShiftPreferences ? copy.shiftPrefsYes : copy.shiftPrefsNo}
                          />
                        </div>
                      </TableCell>

                      <TableCell className="text-right space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => setVacationUser(user)}>
                          <CalendarHeart className="w-4 h-4 mr-1 text-amber-500" />
                          {language === "de" ? "Urlaubstage" : "Vacation days"}
                        </Button>
                        <FieldHelp text={language === "de" ? "Öffnet die Urlaubstage dieses Benutzers, um sie einzusehen oder anzupassen." : "Opens this user's vacation days to view or adjust them."} />
                        {editError && isEditing ? (
                          <div className="mb-2 text-xs text-red-400">{editError}</div>
                        ) : null}

                        {canManageUsers ? (
                          isEditing ? (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                title={language === "de" ? "Speichern" : "Save"}
                                onClick={() => saveEditing(user.id)}
                                disabled={savingEdit}
                              >
                                <Save className="w-4 h-4 text-emerald-500" />
                              </Button>
                              <FieldHelp text={language === "de" ? "Speichert die geänderten Namen und die E-Mail-Adresse dieses Benutzers." : "Saves the changed names and email address of this user."} />
                              <Button
                                size="icon"
                                variant="ghost"
                                title={language === "de" ? "Abbrechen" : "Cancel"}
                                onClick={cancelEditing}
                                disabled={savingEdit}
                              >
                                <X className="w-4 h-4 text-slate-400" />
                              </Button>
                              <FieldHelp text={language === "de" ? "Verwirft die Änderungen an diesem Benutzer und beendet den Bearbeitungsmodus." : "Discards the changes to this user and ends edit mode."} />
                            </>
                          ) : (
                            <>
                            <Button
                              size="icon"
                              variant="ghost"
                              title={language === "de" ? "Bearbeiten" : "Edit"}
                              onClick={() => startEditing(user)}
                            >
                              <Pencil className="w-4 h-4 text-cyan-400" />
                            </Button>
                            <FieldHelp text={language === "de" ? "Öffnet die Felder dieses Benutzers, um Name und E-Mail-Adresse zu ändern." : "Opens the fields of this user so you can change name and email address."} />
                            </>
                          )
                        ) : null}

                        {canManageUsers && (
                          <>
                          <Button
                            size="icon"
                            variant="ghost"
                            title={copy.delete}
                            onClick={() =>
                              deleteUser(user.id, user.loginName || user.email || displayName)
                            }
                          >
                            <Trash2 className="w-4 h-4 text-red-500" />
                          </Button>
                          <FieldHelp text={language === "de" ? "Löscht diesen Benutzer nach einer Sicherheitsabfrage. Das lässt sich nicht rückgängig machen." : "Deletes this user after a safety check. This cannot be undone."} />
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                    {expandedUserId === user.id ? (
                      <TableRow>
                        <TableCell colSpan={6} className="bg-muted/20">
                          {prefs ? (
                            <div className="space-y-3 [&>div:not(:first-child)]:hidden">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <div className="text-sm font-bold text-foreground">{language === "de" ? "Schichtplan-Wünsche" : "Shift preferences"}</div>
                                    <div className="text-xs text-muted-foreground">
                                      {language === "de" ? "Kompakte Übersicht für die Generatorprüfung." : "Compact overview for checking the generator result."}
                                    </div>
                                  </div>
                                  <Badge variant="outline" className="border-blue-500/30 bg-blue-500/10 text-blue-300">
                                    {prefs.updatedAt ? formatRelativeTime(prefs.updatedAt, locale) : (language === "de" ? "Kein Zeitstempel" : "No timestamp")}
                                  </Badge>
                                </div>
                                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                                  {renderPreferenceCard(
                                    language === "de" ? "Bevorzugt" : "Preferred",
                                    language === "de" ? "Diese Schichten und Tage sollen bevorzugt werden." : "These shifts and days should be preferred.",
                                    <div className="space-y-2">
                                      {renderPreferenceChips(prefs.preferredShifts, "success")}
                                      {renderPreferenceChips(prefs.preferredDays, "success")}
                                    </div>,
                                    "border-emerald-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Nicht planen" : "Avoid",
                                    language === "de" ? "Diese Angaben sind für den Generator kritisch." : "These values are critical for the generator.",
                                    <div className="space-y-2">
                                      {renderPreferenceChips(prefs.unwantedShifts, "danger")}
                                      {renderPreferenceChips(prefs.blockedDays, "danger")}
                                    </div>,
                                    "border-red-500/25"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Feiertage" : "Holidays",
                                    language === "de" ? "Gewünschte Feiertagseinsätze." : "Preferred holiday assignments.",
                                    renderPreferenceChips(prefs.preferredHolidays, "warning"),
                                    "border-amber-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Nachtschichten" : "Night shifts",
                                    language === "de" ? "Persoenliches Nachtlimit." : "Personal night-shift limit.",
                                    <div className="space-y-2 text-xs">
                                      <div><span className="text-muted-foreground">Nachtlimit:</span> <strong>{renderPreferenceValue(prefs.maxNightsPerMonth)}</strong></div>
                                    </div>,
                                    "border-sky-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Abweichende Wünsche" : "Deviating wishes",
                                    language === "de" ? "Schichtwünsche, die für einzelne Monate vom Standard abweichen." : "Shift wishes that differ from the usual ones for single months.",
                                    deviatingMonths(prefs).length === 0
                                      ? <span className="text-xs text-muted-foreground">{language === "de" ? "Keine abweichenden Wünsche" : "No deviating wishes"}</span>
                                      : <div className="space-y-2 text-xs">
                                        {deviatingMonths(prefs).map((entry) => (
                                          <div key={entry.key} className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2">
                                            <div className="font-semibold text-violet-200">{entry.label}</div>
                                            {entry.preferred.length > 0 ? <div><span className="text-muted-foreground">{language === "de" ? "Gewünscht" : "Wanted"}:</span> {entry.preferred.join(", ")}</div> : null}
                                            {entry.unwanted.length > 0 ? <div><span className="text-muted-foreground">{language === "de" ? "Nicht gewünscht" : "Not wanted"}:</span> {entry.unwanted.join(", ")}</div> : null}
                                          </div>
                                        ))}
                                      </div>,
                                    "border-violet-500/30"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Urlaub" : "Vacation",
                                    language === "de" ? "Eingetragene Urlaube, auch Wünsche des Mitarbeiters." : "Entered vacations, including the employee's wishes.",
                                    (vacationPreview[user.id] || []).length === 0
                                      ? <span className="text-xs text-muted-foreground">{language === "de" ? "Kein Urlaub eingetragen" : "No vacation entered"}</span>
                                      : <div className="space-y-1 text-xs">
                                        {(vacationPreview[user.id] || []).slice(0, 8).map((entry) => (
                                          <div key={entry.id} className="flex items-center justify-between gap-2">
                                            <span>{new Date(`${entry.start_date}T12:00:00`).toLocaleDateString()} – {new Date(`${entry.end_date}T12:00:00`).toLocaleDateString()}</span>
                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${entry.source === "self" ? "bg-violet-500/20 text-violet-300" : "bg-slate-500/20 text-slate-300"}`}>{entry.source === "self" ? (language === "de" ? "Wunsch" : "Wish") : (language === "de" ? "Leitung" : "Mgmt")}</span>
                                          </div>
                                        ))}
                                      </div>,
                                    "border-violet-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Wunschkollegen" : "Preferred colleagues",
                                    prefs.colleaguesGeneratorEnabled
                                      ? (language === "de" ? "Werden vom Generator berücksichtigt." : "Considered by the generator.")
                                      : (language === "de" ? "Gespeichert, aber im Generator derzeit nicht aktiviert." : "Saved, but currently not enabled in the generator."),
                                    renderPreferenceChips((prefs.preferredColleagues || []).map((colleague) => colleague.name), "success"),
                                    "border-emerald-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Kollegen" : "Colleagues",
                                    language === "de" ? "Mitarbeiter, mit denen nicht geplant werden soll." : "Employees that should be avoided.",
                                    renderPreferenceChips(prefs.avoidColleagues, "warning"),
                                    "border-purple-500/20"
                                  )}
                                  {renderPreferenceCard(
                                    language === "de" ? "Anmerkungen" : "Notes",
                                    language === "de" ? "Wird im Benutzermenü durch die Administration gepflegt." : "Maintained by administration in User Management.",
                                    <div className="space-y-2">
                                      <textarea
                                        value={prefs.notes || ""}
                                        onChange={(event) => setPreferenceDetails((current) => ({ ...current, [user.id]: { ...(current[user.id] || {}), notes: event.target.value } }))}
                                        disabled={!canManageUsers || savingNotesForUser === user.id}
                                        placeholder={language === "de" ? "Anmerkung für diesen Mitarbeiter…" : "Note for this employee…"}
                                        className="min-h-20 w-full rounded-lg border border-border/40 bg-background/70 px-2 py-1.5 text-xs text-foreground outline-none focus:border-sky-500/60 disabled:opacity-60"
                                      />
                                      <FieldHelp text={language === "de" ? "Freitext-Notiz zu diesem Mitarbeiter, etwa für Absprachen. Nur berechtigte Personen können sie bearbeiten." : "Free-text note about this employee, for example agreements. Only people with management rights can edit it."} />
                                      {canManageUsers && <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => void saveUserNotes(user.id)} disabled={savingNotesForUser === user.id}>
                                        <Save className="mr-1.5 h-3 w-3" />{savingNotesForUser === user.id ? (language === "de" ? "Speichert…" : "Saving…") : (language === "de" ? "Anmerkung speichern" : "Save note")}
                                      </Button>}
                                      {canManageUsers && <FieldHelp text={language === "de" ? "Speichert die Anmerkung für diesen Mitarbeiter. Die Änderung ist danach sofort sichtbar." : "Saves the note for this employee. The change is visible immediately afterwards."} />}
                                    </div>,
                                    "border-slate-500/20"
                                  )}
                                </div>
                              </div>
                              <div><strong>{language === "de" ? "Gewünschte Schichten" : "Preferred shifts"}:</strong> {renderPreferenceValue(prefs.preferredShifts)}</div>
                              <div><strong>{language === "de" ? "Unerwünschte Schichten" : "Unwanted shifts"}:</strong> {renderPreferenceValue(prefs.unwantedShifts)}</div>
                              <div><strong>{language === "de" ? "Gewünschte Tage" : "Preferred days"}:</strong> {renderPreferenceValue(prefs.preferredDays)}</div>
                              <div><strong>{language === "de" ? "Gesperrte Tage" : "Blocked days"}:</strong> {renderPreferenceValue(prefs.blockedDays)}</div>
                              <div><strong>{language === "de" ? "Feiertagswünsche" : "Holiday wishes"}:</strong> {renderPreferenceValue(prefs.preferredHolidays)}</div>
                              <div><strong>{language === "de" ? "Wunschkollegen" : "Preferred colleagues"}:</strong> {renderPreferenceValue((prefs.preferredColleagues || []).map((colleague) => colleague.name))}</div>
                              <div><strong>{language === "de" ? "Kollegen vermeiden" : "Avoid colleagues"}:</strong> {renderPreferenceValue(prefs.avoidColleagues)}</div>
                              <div><strong>{language === "de" ? "Notizen" : "Notes"}:</strong> {renderPreferenceValue(prefs.notes)}</div>
                            </div>
                          ) : (
                            <div className="text-xs text-muted-foreground">{language === "de" ? "Keine Wünsche eingetragen." : "No wishes entered."}</div>
                          )}
                          {canManageUsers && !user.isRoot && Object.prototype.hasOwnProperty.call(preferenceDetails, user.id) ? (
                            <UserPreferenceEditor
                              userId={user.id}
                              value={prefs}
                              isGerman={language === "de"}
                              colleagueOptions={users
                                .filter((candidate) => candidate.id !== user.id && !candidate.isRoot && candidate.approved !== false)
                                .map((candidate) => ({ id: candidate.id, name: [candidate.lastName, candidate.firstName].filter(Boolean).join(", ") || candidate.loginName || candidate.email || String(candidate.id) }))}
                              onSaved={() => void reloadPreferences(user.id)}
                            />
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ) : null}
                    </Fragment>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </EnterpriseCard>

        </>
      )}

      <AddUserModal
        open={addUserOpen}
        onClose={() => {
          setAddUserOpen(false);
        }}
        onCreated={loadUsers}
      />
      {vacationUser && <UserVacationDialog key={vacationUser.id} userId={vacationUser.id}
        name={getDisplayName(vacationUser)} canEdit={canManageUsers} onClose={() => setVacationUser(null)} />}

    </EnterprisePageShell>
  );
}
