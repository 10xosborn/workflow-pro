// The spot camera (PLAN.md, section 14, Camera): the same view every day, lined up with a faint
// reference photo. Photos come only from this camera, never the gallery, and only during an open
// check-in (section 9).
import type { CameraBlock } from './spot-camera-flow';

export type SpotCamera = {
  projectName: string;
  spotName: string;
  /** Spots photographed today, and how many there are. */
  done: number;
  total: number;
  /**
   * `starting`: the camera is starting. `framing`: the live view under the overlay. `captured`:
   * the shot, to keep or retake. `camera-off`: the phone's camera permission is off. `blocked`:
   * no photo can be taken now, for the reason in `blocked`. `error`: the spot couldn't load.
   */
  phase: 'starting' | 'framing' | 'captured' | 'camera-off' | 'blocked' | 'error';
  blocked?: CameraBlock;
  /** What the overlay shows: the approved reference, the worker's last photo since it, or nothing saved. */
  reference: 'approved' | 'last-photo' | 'none';
  /** The phone is nearly full: no more photos until there's room, so those waiting are kept. */
  storageLow?: boolean;
  /** Taking the shot, or saving it: the slab's button says it's busy. */
  busy?: boolean;
  /** The optional one-line caption for the shot (design doc B4). */
  caption?: string;
};
