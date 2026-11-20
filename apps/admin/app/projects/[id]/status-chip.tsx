import type { CrewStatus } from "@workflow-pro/shared";

import { crewStatusIcon, type StatusIconName } from "@/lib/crew";
import { messages } from "@/lib/messages";

// DESIGN.md, Iconography: Phosphor Duotone, the app's one icon family. These are its drawings, as
// phosphor-react-native 3.0.6 (MIT) ships them and the app's own status chips show them: the light
// layer first, then the line. Both take the chip's colour; the layer is a fifth as strong, as in the app.
const drawings: Record<StatusIconName, { layer: string; line: string }> = {
  hourglass: {
    layer: "M180.92 88 128 128 74.67 88Z",
    line: "M200 75.64V40a16 16 0 0 0-16-16H72a16 16 0 0 0-16 16v36a16.07 16.07 0 0 0 6.4 12.8l52.27 39.2-52.27 39.2A16.07 16.07 0 0 0 56 180v36a16 16 0 0 0 16 16h112a16 16 0 0 0 16-16v-35.64a16.09 16.09 0 0 0-6.35-12.77L141.27 128l52.38-39.59A16.09 16.09 0 0 0 200 75.64M72 40h112v35.64L178.23 80H77.33L72 76Zm56 78L98.67 96h58.4Zm56 98H72v-36l48-36v24a8 8 0 0 0 16 0v-23.92l48 36.28Z",
  },
  "check-circle": {
    layer: "M224 128a96 96 0 1 1-96-96 96 96 0 0 1 96 96",
    line: "M173.66 98.34a8 8 0 0 1 0 11.32l-56 56a8 8 0 0 1-11.32 0l-24-24a8 8 0 0 1 11.32-11.32L112 148.69l50.34-50.35a8 8 0 0 1 11.32 0M232 128A104 104 0 1 1 128 24a104.11 104.11 0 0 1 104 104m-16 0a88 88 0 1 0-88 88 88.1 88.1 0 0 0 88-88",
  },
  "x-circle": {
    layer: "M224 128a96 96 0 1 1-96-96 96 96 0 0 1 96 96",
    line: "M165.66 101.66 139.31 128l26.35 26.34a8 8 0 0 1-11.32 11.32L128 139.31l-26.34 26.35a8 8 0 0 1-11.32-11.32L116.69 128l-26.35-26.34a8 8 0 0 1 11.32-11.32L128 116.69l26.34-26.35a8 8 0 0 1 11.32 11.32M232 128A104 104 0 1 1 128 24a104.11 104.11 0 0 1 104 104m-16 0a88 88 0 1 0-88 88 88.1 88.1 0 0 0 88-88",
  },
  "warning-circle": {
    layer: "M224 128a96 96 0 1 1-96-96 96 96 0 0 1 96 96",
    line: "M128 24a104 104 0 1 0 104 104A104.11 104.11 0 0 0 128 24m0 192a88 88 0 1 1 88-88 88.1 88.1 0 0 1-88 88m-8-80V80a8 8 0 0 1 16 0v56a8 8 0 0 1-16 0m20 36a12 12 0 1 1-12-12 12 12 0 0 1 12 12",
  },
};

/** A crew record's status chip: the icon beside the word (colour is never the only signal), in the chip's tone. */
export function StatusChip({ status }: { status: CrewStatus }) {
  const drawing = drawings[crewStatusIcon[status]];
  return (
    <span className={`pill pill-${status}`}>
      {/* The word says it all to a screen reader; the icon is for the eye. */}
      <svg viewBox="0 0 256 256" aria-hidden="true" focusable="false">
        <path d={drawing.layer} fill="currentColor" opacity={0.2} />
        <path d={drawing.line} fill="currentColor" />
      </svg>
      {messages.project.crew.status[status]}
    </span>
  );
}
