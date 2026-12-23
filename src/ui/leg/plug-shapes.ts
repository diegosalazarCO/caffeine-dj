// The shapes of plugs, clips and beads, as a part of the program for each pixel. It needs `box` from shaders.ts.
import { PARTS } from './scene.ts';

/** Plugs point to the right. Their shapes are in heights, from where the cable comes in. */
export const PLUGS = `
/** Pixels for one height, along the plug and across it. It looks shorter when it points at us. */
vec2 height;
/** From x on, so long and so high. */
float block(vec2 p, float x, vec2 size, float corner) {
  return box(p - vec2(x + 0.5 * size.x, 0.0) * height, 0.5 * size * height, corner * height.y);
}
/** Two of them, above and below the middle. */
float pair(vec2 p, float x, float y, vec2 size) {
  return box(vec2(p.x, abs(p.y)) - (vec2(x, y) + 0.5 * size) * height, 0.5 * size * height, 0.0);
}
/** The soft sleeve where the cable comes out. */
float boot(vec2 p, float from, float thin, float thick) {
  float share = clamp(1.0 - p.x / (from * height.x), 0.0, 1.0);
  float edge = 0.5 * height.y * mix(thin, thick, share);
  return max(max(from * height.x - p.x, p.x - 0.1 * height.x), abs(p.y) - edge);
}
/** The end of a jack: a short neck, a shoulder, and a cone with a blunt end. */
float nose(vec2 p, float from, float to, float high) {
  float u = clamp((p.x / height.x - from) / (to - from), 0.0, 1.0), v = max(0.0, u - 0.35) / 0.65;
  float edge = mix(0.42, 0.62, smoothstep(0.08, 0.35, u)) - 0.5 * pow(v, 1.6);
  float slope = 1.23 * pow(v, 0.6) * high * height.y / ((to - from) * height.x);
  float beside = (abs(p.y) - edge * high * height.y) / length(vec2(1.0, slope));
  return max(max(from * height.x - p.x, p.x - to * height.x), beside);
}
/** How far this pixel is from the ink of a plug, and from all that hides what is behind it. */
vec2 plug(int kind, vec2 p) {
  float ink, body;
  if (kind == ${PARTS.jack}) {
    ink = min(boot(p, -0.8, 0.26, 0.55), block(p, 0.0, vec2(1.5, 1.0), 0.16));
    ink = min(ink, block(p, 1.42, vec2(0.34, 0.68), 0.0));
    ink = min(ink, min(block(p, 1.7, vec2(0.72, 0.42), 0.0), block(p, 2.56, vec2(0.2, 0.42), 0.0)));
    ink = min(ink, nose(p, 2.88, 3.5, 0.42));
    body = min(ink, block(p, 1.7, vec2(1.6, 0.42), 0.0));
  } else if (kind == ${PARTS.usb}) {
    float shell = block(p, 1.3, vec2(0.95, 0.76), 0.03);
    float line = clamp(0.055 * height.y, 0.45, 1.2);
    ink = min(boot(p, -0.6, 0.24, 0.5), block(p, 0.0, vec2(1.35, 1.0), 0.16));
    ink = min(ink, min(max(shell, -shell - line), pair(p, 1.6, 0.06, vec2(0.2, 0.16))));
    body = min(ink, shell);
  } else if (kind == ${PARTS.pins}) {
    ink = min(boot(p, -0.6, 0.24, 0.5), block(p, 0.0, vec2(1.15, 1.0), 0.28));
    ink = min(ink, pair(p, 1.1, 0.17, vec2(0.75, 0.17)));
    body = min(ink, block(p, 1.1, vec2(0.75, 0.68), 0.0));
  } else if (kind == ${PARTS.bead}) {
    ink = body = min(block(p, -1.3, vec2(2.6, 0.68), 0.1), block(p, -1.1, vec2(2.2, 1.0), 0.16));
  } else if (kind == ${PARTS.ring}) {
    ink = body = block(p, -0.27, vec2(0.54, 1.0), 0.1);
  } else if (kind == ${PARTS.socket}) {
    // Its mouth is open to the plug, and a fine ring goes around it.
    body = min(block(p, 0.0, vec2(1.2, 1.0), 0.18), block(p, 1.15, vec2(0.45, 0.5), 0.08));
    ink = max(body, -min(block(p, -0.3, vec2(0.75, 0.36), 0.08), block(p, 0.7, vec2(0.09, 1.2), 0.0)));
  } else if (kind == ${PARTS.grip}) {
    // No sleeve: several cables go into it, and its corners would show between them.
    ink = body = min(block(p, 0.0, vec2(1.42, 1.0), 0.17), block(p, 1.38, vec2(0.2, 0.66), 0.0));
  } else {
    // It begins deep in the grip, so that it can slide out.
    ink = min(block(p, 0.2, vec2(1.96, 0.36), 0.0), block(p, 2.24, vec2(0.18, 0.36), 0.0));
    ink = min(ink, nose(p, 2.5, 3.2, 0.38));
    body = min(ink, block(p, 0.2, vec2(2.7, 0.36), 0.0));
  }
  return vec2(ink, body);
}
/** How much page shows beside a plug at x: none where a cable goes in, or it would be cut off. */
float pageBeside(int kind, float x) {
  if (kind == ${PARTS.ring} || kind == ${PARTS.metal}) return 1.0;
  if (kind == ${PARTS.socket}) return 1.0 - smoothstep(1.1, 1.5, x);
  if (kind == ${PARTS.bead}) return 1.0 - smoothstep(0.9, 1.2, abs(x));
  return kind == ${PARTS.grip} ? smoothstep(0.0, 0.2, x) : smoothstep(-0.6, -0.1, x);
}`;
