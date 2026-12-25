import { BindingSelect, NumberField } from "./SettingControls";
import { metricLabel, withLimit, type LimitMeta, type Limits } from "./limits";

/** Minimum and maximum per month and quarter. Used for the general limits and for single employees. */
export function LimitGrid({ limits, meta, onChange, isGerman, disabled, maxElsewhere = {} }: { limits: Limits; meta: LimitMeta; onChange: (next: Limits) => void; isGerman: boolean; disabled?: boolean; /** Maximum that already has its own setting: key -> where it is. An existing value stays editable. */ maxElsewhere?: Record<string, string> }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {meta.limitPeriods.map((period) => {
        const periodName = period === "month" ? (isGerman ? "Pro Monat" : "Per month") : (isGerman ? "Pro Quartal" : "Per quarter");
        return (
          <div key={period} className="min-w-0 rounded-lg border border-border bg-background/60 p-3">
            <h3 className="mb-2 text-sm font-semibold text-foreground">{periodName}</h3>
            <div className="space-y-3">
              {Object.keys(meta.limitMetrics).map((metric) => {
                const key = `${metric}.${period}`;
                const limit = limits[key];
                const name = metricLabel(metric, meta, isGerman);
                return (
                  <div key={key} className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 basis-40 text-sm text-foreground">{name}</span>
                    <NumberField label={`${name} ${periodName} Minimum`} placeholder="min." max={meta.limitMetrics[metric].max} value={limit?.min ?? null} disabled={disabled} onChange={(min) => onChange(withLimit(limits, key, { min }))} />
                    {maxElsewhere[key] && (limit?.max ?? null) === null ? <span className="w-24 text-xs leading-4 text-muted-foreground">{maxElsewhere[key]}</span> : <NumberField label={`${name} ${periodName} Maximum`} placeholder="max." max={meta.limitMetrics[metric].max} value={limit?.max ?? null} disabled={disabled} onChange={(max) => onChange(withLimit(limits, key, { max }))} />}
                    <BindingSelect label={`${name} ${periodName}`} isGerman={isGerman} disabled={disabled || !limit} value={limit?.binding === true} onChange={(binding) => onChange(withLimit(limits, key, { binding }))} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
