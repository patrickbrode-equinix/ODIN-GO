import { useEffect, useState } from "react";
import { api } from "../../api/api";
import { SearchableSelect } from "../ui/SearchableSelect";

export interface EmployeeOption {
  id: number;
  name: string;
}

let cachedEmployees: EmployeeOption[] | null = null;
let inflight: Promise<EmployeeOption[]> | null = null;

/** Shared across every Operations screen that needs a list of employees to pick from. */
async function loadEmployees(): Promise<EmployeeOption[]> {
  if (cachedEmployees) return cachedEmployees;
  if (!inflight) {
    inflight = api.get("/admin/users").then((response) => {
      const rows = Array.isArray(response.data) ? response.data : [];
      cachedEmployees = rows
        .map((row: any) => ({ id: Number(row.id), name: [row.firstName, row.lastName].filter(Boolean).join(" ") || row.loginName || `#${row.id}` }))
        .sort((a: EmployeeOption, b: EmployeeOption) => a.name.localeCompare(b.name));
      return cachedEmployees;
    });
  }
  return inflight;
}

/**
 * Multi-select employee picker: a search-to-add dropdown plus a chip list of
 * the current selection. Matches the pattern already used for "Wunschkollegen"
 * (EmployeePreferences.tsx) — no dedicated multi-select primitive exists yet,
 * so this factors that pattern into one reusable component.
 */
export function EmployeePicker({
  selected,
  onChange,
  disabled = false,
  addLabel = "Mitarbeiter hinzufügen …",
  searchPlaceholder = "Mitarbeiter suchen…",
  noResultsLabel = "Keine Treffer",
  emptyLabel = "Noch niemand ausgewählt",
}: {
  selected: number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
  addLabel?: string;
  searchPlaceholder?: string;
  noResultsLabel?: string;
  emptyLabel?: string;
}) {
  const [options, setOptions] = useState<EmployeeOption[]>(cachedEmployees || []);

  useEffect(() => {
    let active = true;
    loadEmployees().then((rows) => {
      if (active) setOptions(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  const nameOf = (id: number) => options.find((option) => option.id === id)?.name || `#${id}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {selected.length === 0 && <span className="text-xs text-muted-foreground">{emptyLabel}</span>}
        {selected.map((id) => (
          <button
            key={id}
            type="button"
            disabled={disabled}
            onClick={() => onChange(selected.filter((entry) => entry !== id))}
            title="Entfernen"
            className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 text-xs text-indigo-100 transition hover:bg-indigo-500/25 disabled:opacity-50"
          >
            {nameOf(id)} <span aria-hidden="true">×</span>
          </button>
        ))}
      </div>
      <SearchableSelect
        value=""
        onChange={(value) => {
          const id = Number.parseInt(value, 10);
          if (Number.isInteger(id) && !selected.includes(id)) onChange([...selected, id]);
        }}
        disabled={disabled}
        emptyLabel={addLabel}
        searchPlaceholder={searchPlaceholder}
        noResultsLabel={noResultsLabel}
        options={options.filter((option) => !selected.includes(option.id)).map((option) => ({ value: String(option.id), label: option.name }))}
      />
    </div>
  );
}
