/* Sixty frames a second is the target on every screen. A 120 Hz display asks for
 * twice that, which is twice the heat for pixel art that moves no differently, so
 * a loop asks here first and sits out the frames in between. */
export const FRAME = 1000 / 60;
/** True when it is time to draw. `last` is when the loop last did. */
export const due = (now, last) => now - last >= FRAME - 3.2;
