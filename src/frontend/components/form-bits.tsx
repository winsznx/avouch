import type { ReactNode } from "react";
import type { PickerOption } from "../../shared/api";
import { copy } from "../content/copy";

export function WeekdayChecks({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: number[];
  onChange: (days: number[]) => void;
}): ReactNode {
  return (
    <fieldset className="checks checks-inline">
      <legend>{legend}</legend>
      {copy.weekdays.map((name, i) => {
        const day = i + 1;
        return (
          <label key={name} className="check">
            <input
              type="checkbox"
              checked={value.includes(day)}
              onChange={() =>
                onChange(
                  value.includes(day) ? value.filter((d) => d !== day) : [...value, day].sort((a, b) => a - b),
                )
              }
            />
            <span>{name}</span>
          </label>
        );
      })}
    </fieldset>
  );
}

const ZONES: string[] = (() => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
})();

export function TimeZoneSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (zone: string) => void;
}): ReactNode {
  const zones = ZONES.includes(value) || value === "" ? ZONES : [value, ...ZONES];
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {zones.map((zone) => (
          <option key={zone} value={zone}>
            {zone}
          </option>
        ))}
      </select>
    </label>
  );
}

export function OptionSelect({
  label,
  value,
  options,
  emptyLabel,
  onChange,
}: {
  label: string;
  value: string | null;
  options: PickerOption[];
  emptyLabel: string;
  onChange: (key: string | null) => void;
}): ReactNode {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}>
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.name} ({option.key})
          </option>
        ))}
      </select>
    </label>
  );
}
