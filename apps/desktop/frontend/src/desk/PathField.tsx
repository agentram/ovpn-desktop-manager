import { useState } from "react";

/** A path that can be typed or chosen in a window of the system. */
export function PathField({
  label,
  hint,
  choose,
  unavailable,
  value,
  onChange,
  onChoose,
}: {
  label: string;
  hint: string;
  choose: string;
  /** Shown when the window of the system does not open. */
  unavailable: string;
  value: string;
  onChange: (value: string) => void;
  onChoose: () => Promise<string>;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="desk-path">
      <label>
        {label}
        <input
          type="text"
          value={value}
          required
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="button"
        aria-label={`${choose} ${label}`}
        onClick={() => {
          setFailed(false);
          onChoose().then((path) => path && onChange(path)).catch(() => setFailed(true));
        }}
      >
        {choose}
      </button>
      <small>{failed ? unavailable : hint}</small>
    </div>
  );
}
