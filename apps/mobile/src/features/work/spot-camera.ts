// The spot camera (PLAN.md, section 14, Camera): the same view every day, lined up with a faint
// reference photo. Photos come only from this camera, never the gallery, and only during an open
// check-in (section 9).

export type SpotCamera = {
  projectName: string;
  spotName: string;
  /** Spots photographed today, and how many there are. */
  done: number;
  total: number;
  /**
   * `starting`: the camera is starting. `framing`: the live view under the overlay. `captured`:
   * the shot, to keep or retake. `camera-off`: the phone's camera permission is off.
   */
  phase: 'starting' | 'framing' | 'captured' | 'camera-off';
  /** What the overlay shows: the approved reference, the worker's last photo since it, or nothing saved. */
  reference: 'approved' | 'last-photo' | 'none';
  storageLow?: boolean;
};
