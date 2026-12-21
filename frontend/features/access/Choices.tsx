"use client";

export function Choices({
  label,
  values,
  selected,
  onChange,
}: {
  label: string;
  values: string[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset className="access-choices">
      <legend>{label}</legend>
      {values.length ? (
        <div>
          {values.map((value) => (
            <label key={value}>
              <input
                type="checkbox"
                checked={selected.includes(value)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, value]
                      : selected.filter((item) => item !== value),
                  )
                }
              />
              {value}
            </label>
          ))}
        </div>
      ) : (
        <p className="muted">No options configured yet.</p>
      )}
    </fieldset>
  );
}
