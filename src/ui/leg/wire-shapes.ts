// What can be seen inside a cable: slits, strands and mesh, as a part of the program for each pixel. It needs
// `band` and `inside` from shaders.ts, and what that one knows about the pixel.

export const WIRES = `
const float TURN = 6.2831853;
/**
 * How a strong cable opens, all in half widths of the resting cable. From the first of these widths to the second the
 * wire in its middle becomes finer, and the ink that this frees becomes the two slits. So the cable is never a thick
 * bar with hairlines in it. From there on slits, wire and walls grow together.
 */
const vec2 OPENS = vec2(1.04, 1.2);
const float WIRE = 0.6, FINE_WIRE = 0.38, SLIT = 0.36, SLIT_GROWS = 0.42, WIRE_GROWS = 0.11;
/**
 * Over so many times half its width a cable goes back to its rest, so that it ends closed: at the thigh in a long
 * point, as everybody sees that end, and elsewhere sooner.
 */
const float POINTED = 28.0, CLOSES = 12.0;

/** How far a cable may be open so far from its end, from 0 to 1, if it closes over that way. It has no corner there. */
float opened(float away, float over) {
  float u = clamp(away / over, 0.0, 1.0);
  return u * u * u * (u * (6.0 * u - 15.0) + 10.0);
}
/** Two slits beside a wire. */
float strong(float across, float wide, float rest) {
  float begun = smoothstep(OPENS.x, OPENS.y, wide / rest), grown = max(0.0, wide / rest - OPENS.y);
  float slit = rest * (SLIT * begun + SLIT_GROWS * grown);
  float middle = rest * (mix(WIRE, FINE_WIRE, begun) + WIRE_GROWS * grown) + 0.5 * slit;
  return 1.0 - band(across - middle, 0.5 * slit) - band(across + middle, 0.5 * slit);
}
/** A rope as wide as this against its rest has come apart as far as it can. */
const float APART = 1.35;
/** Half the thickness of one strand of a rope. It becomes finer while they come apart, so that the eye sees through. */
float strandOf(float wide, float rest) {
  float apart = clamp((wide / rest - 1.0) / (APART - 1.0), 0.0, 1.0);
  return min(wide, rest) * mix(0.54, 0.36, apart);
}
/**
 * Two strands around each other. In a wider rope they swing further apart. It looks best with a turn for every 5 to 7
 * times half its width. \`ends\` is how far away its ends are.
 */
float rope(float across, float wide, float rest, vec2 ends) {
  float thick = strandOf(wide, rest), swing = max(0.01, wide - thick);
  float gap = clamp(0.2 * rest, 0.45, 0.9);
  float turns = max(more.x, 1e-4), wave = TURN * turns / place.w;
  // Of each strand: how far away it is, how near to us, how far its middle line is and on which
  // side, and how far its end is.
  vec4 strands[2];
  for (int k = 0; k < 2; k++) {
    float angle = TURN * (place.x * turns + look.w + 0.5 * float(k));
    // Looks for the nearest place on its middle line. It begins where the strand passes in front,
    // if that is close, and goes nearer in a few steps.
    float front = asin(clamp(across / swing, -1.0, 1.0));
    float x = (fract((front - angle) / TURN + 0.5) - 0.5) * TURN / wave;
    if (abs(x) > 1.5 * thick) x = 0.0;
    for (int i = 0; i < 4; i++) {
      float y = swing * sin(angle + wave * x), slope = swing * wave * cos(angle + wave * x);
      float bend = 1.0 + slope * slope - (y - across) * wave * wave * y;
      x = clamp(x - (x + (y - across) * slope) / max(0.6, bend), ends.x, ends.y);
    }
    float off = across - swing * sin(angle + wave * x), far = length(vec2(x, off));
    float side = off < 0.0 ? -far : far;
    strands[k] = vec4(far - thick, cos(angle + wave * x), side, min(x - ends.x, ends.y - x));
  }
  // There are as many lines as a strand has room for at rest. In a finer strand they lie closer, until they are gone.
  float pitch = max(0.95, 2.0 / density), full = 0.54 * rest;
  float lines = clamp(floor((2.0 * full - 1.3) / pitch + 0.4), 0.0, 4.0);
  float shown = smoothstep(0.76, 0.95, thick / full);
  // One line stays on an open strand, as long as it is wide enough.
  float one = (1.0 - shown) * smoothstep(0.75, 1.0, thick);
  pitch *= thick / full;
  float blue = 0.0;
  for (int k = 0; k < 2; k++) {
    vec4 it = strands[k], other = strands[1 - k];
    // Side by side they share the gap. Then the one in front takes over, along a soft curve.
    float hidden = max(other.x - gap, 0.5 * (other.x - it.x - gap - thick * (other.y - it.y)));
    float strand = inside(it.x) * (1.0 - inside(hidden));
    // Fine lines run along it where it is in front, as in an engraving.
    float fine = 0.21 * smoothstep(0.1, 0.6, it.y) * smoothstep(0.0, 2.0 * thick, it.w);
    for (float n = 0.0; n < lines; n++)
      strand *= 1.0 - band(it.z - (n - 0.5 * (lines - 1.0)) * pitch, fine * shown);
    strand *= 1.0 - band(it.z, fine * one);
    blue = max(blue, strand);
  }
  return blue;
}
/**
 * Fine wires that wind around a sleeve in both ways. A small one has fewer, and none is much finer than a real
 * pixel, or they would blur.
 */
float braid(float across, float edge, float wide, float rest) {
  float wires = rest * min(density, 2.0) > 6.0 ? 6.0 : 4.0;
  float fine = max(clamp(0.075 * rest, 0.22, 0.4), 0.46 / density), s = clamp(across / wide, -0.99, 0.99);
  float along = wires * (place.x * more.x + look.w), around = wires * asin(s) / TURN;
  float steep = length(vec2(wires * more.x / place.w, wires / (TURN * wide * sqrt(1.0 - s * s))));
  vec2 far = abs(fract(vec2(along + around, along - around)) - 0.5) / steep;
  float net = max(band(far.x, fine), band(far.y, fine)), rim = 1.0 - inside(edge + 2.4 * fine);
  return inside(edge) * max(net, rim);
}`;
