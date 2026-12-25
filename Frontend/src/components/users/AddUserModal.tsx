/* ------------------------------------------------ */
/* ADD USER MODAL – CREATE USER                     */
/* ------------------------------------------------ */

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { api } from "../../api/api";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { FieldHelp } from "../ui/FieldHelp";
import { useLanguage } from "../../context/LanguageContext";

/* ------------------------------------------------ */
/* TYPES                                            */
/* ------------------------------------------------ */

type AddUserModalProps = {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
};

const EMPTY_FORM = {
  firstName: "",
  lastName: "",
};

function normalizeEmailPart(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\u00df/g, "ss")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function generateSsoEmail(firstName: string, lastName: string) {
  const first = normalizeEmailPart(firstName.split(/\s+/).filter(Boolean)[0] || "");
  const last = normalizeEmailPart(lastName.split(/\s+/).filter(Boolean).at(-1) || "");
  return first && last ? `${first}.${last}@eu.equinix.com` : "";
}

/* ------------------------------------------------ */
/* COMPONENT                                        */
/* ------------------------------------------------ */

export function AddUserModal({ open, onClose, onCreated }: AddUserModalProps) {
  const { t, language } = useLanguage();
  const isGerman = language === "de";
  const copy = {
    createFailed: t("addUser.createFailed"),
    title: t("addUser.title"),
    subtitle: t("addUser.subtitle"),
    note: t("addUser.note"),
    firstName: t("addUser.firstName"),
    lastName: t("addUser.lastName"),
    email: t("addUser.email"),
    cancel: t("common.cancel"),
    saving: t("common.saving"),
    submit: t("addUser.submit"),
  };
  /* ------------------------------------------------ */
  /* STATE                                           */
  /* ------------------------------------------------ */

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState(EMPTY_FORM);
  const generatedEmail = useMemo(
    () => generateSsoEmail(form.firstName, form.lastName),
    [form.firstName, form.lastName]
  );

  const canSubmit = useMemo(() => {
    return Boolean(
      form.firstName.trim() &&
      form.lastName.trim() &&
      generatedEmail
    );
  }, [form.firstName, form.lastName, generatedEmail]);

  useEffect(() => {
    if (open) {
      setError("");
      setLoading(false);
      return;
    }

    setError("");
    setLoading(false);
    setForm(EMPTY_FORM);
  }, [open]);

  /* ------------------------------------------------ */
  /* SUBMIT                                          */
  /* ------------------------------------------------ */

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    setLoading(true);

    try {
      await api.post("/admin/users", {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
      });

      onClose();
      onCreated?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          copy.createFailed
      );
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------------------------ */
  /* RENDER                                          */
  /* ------------------------------------------------ */

  if (!open) return null;

  // Outside of the page area, so that the window also covers the top bar.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={copy.title} onKeyDown={(event) => { if (event.key === "Escape" && !loading) onClose(); }} className="fixed inset-0 z-[180] flex items-center justify-center overflow-y-auto bg-black/60 px-4 py-6">
      <Card className="w-full max-w-lg border border-border bg-card shadow-2xl">
        <CardHeader className="space-y-2">
          <CardTitle className="text-2xl font-bold">
            {copy.title}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {copy.subtitle}
          </p>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* NAME */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Label>{copy.firstName}</Label>
                  <FieldHelp text={isGerman ? "Vorname der Person, so wie er im Personalsystem steht. Aus Vor- und Nachname wird die Nutzerkennung gebildet." : "First name of the person, as it appears in the personnel system. The user ID is built from first and last name."} />
                </div>
                <Input
                  value={form.firstName}
                  autoFocus
                  onChange={(e) =>
                    setForm({ ...form, firstName: e.target.value })
                  }
                  disabled={loading}
                  autoComplete="given-name"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <Label>{copy.lastName}</Label>
                  <FieldHelp text={isGerman ? "Nachname der Person. Pflichtfeld: Ohne Nachnamen kann keine Nutzerkennung erzeugt werden." : "Last name of the person. Required: without a last name no user ID can be created."} />
                </div>
                <Input
                  value={form.lastName}
                  onChange={(e) =>
                    setForm({ ...form, lastName: e.target.value })
                  }
                  disabled={loading}
                  autoComplete="family-name"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Label>{isGerman ? "Kennung für die Anmeldung" : "Identity for signing in"}</Label>
                <FieldHelp text={isGerman ? "Die Nutzerkennung wird automatisch aus Vor- und Nachname gebildet und für die Anmeldung über Jarvis SSO verwendet. Sie kann nicht von Hand geändert werden." : "The user ID is created automatically from first and last name and used to sign in via Jarvis SSO. It cannot be edited by hand."} />
              </div>
              <Input
                value={generatedEmail}
                readOnly
                placeholder={isGerman ? "entsteht aus Vor- und Nachname" : "built from first and last name"}
                className="bg-muted/40"
              />
            </div>

            {error && (
              <p className="text-sm text-red-500">{error}</p>
            )}

            <div className="flex justify-end gap-3 pt-4">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={onClose}
                  disabled={loading}
                >
                  {copy.cancel}
                </Button>
                <FieldHelp text={isGerman ? "Schließt das Fenster, ohne einen Benutzer anzulegen. Bereits eingegebene Namen gehen verloren." : "Closes the window without creating a user. Names already typed in are lost."} />
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  type="submit"
                  disabled={loading || !canSubmit}
                >
                  {loading ? copy.saving : copy.submit}
                </Button>
                <FieldHelp text={isGerman ? "Legt den neuen Benutzer an. Der Knopf ist erst aktiv, wenn Vor- und Nachname ausgefüllt sind." : "Creates the new user. The button is only active once first and last name are filled in."} />
              </div>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>,
    document.body,
  );
}
