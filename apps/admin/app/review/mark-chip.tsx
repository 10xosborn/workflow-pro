// A mark on a capture, which holds nothing: a neutral chip with an icon and its words (DESIGN.md:
// colour is never the only signal, and every status has an icon and a word). The icon is Phosphor's
// Info, duotone, as phosphor-react-native 3.0.6 (MIT) ships it and the app's own marks show it: the
// light layer first, then the line, both in the chip's colour.
const info = {
  layer: "M224 128a96 96 0 1 1-96-96 96 96 0 0 1 96 96",
  line: "M144 176a8 8 0 0 1-8 8 16 16 0 0 1-16-16v-40a8 8 0 0 1 0-16 16 16 0 0 1 16 16v40a8 8 0 0 1 8 8m88-48A104 104 0 1 1 128 24a104.11 104.11 0 0 1 104 104m-16 0a88 88 0 1 0-88 88 88.1 88.1 0 0 0 88-88m-92-32a12 12 0 1 0-12-12 12 12 0 0 0 12 12",
};

export function MarkChip({ label }: { label: string }) {
  return (
    <span className="pill pill-mark">
      {/* The words say it all to a screen reader; the icon is for the eye. */}
      <svg viewBox="0 0 256 256" aria-hidden="true" focusable="false">
        <path d={info.layer} fill="currentColor" opacity={0.2} />
        <path d={info.line} fill="currentColor" />
      </svg>
      {label}
    </span>
  );
}

/** A capture's marks, side by side. */
export function Marks({ labels }: { labels: readonly string[] }) {
  return (
    <span className="marks">
      {labels.map((label) => (
        <MarkChip key={label} label={label} />
      ))}
    </span>
  );
}
