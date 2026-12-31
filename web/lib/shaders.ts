/** The light is baked, so these only look it up, tint it and add a little sheen. */

const LIGHT = /* glsl */ `
uniform sampler2D houseMap, filmMap, detail;
uniform float houseRange, filmRange, house;
uniform vec3 film;
vec3 undo(vec3 c, float range){ return c * c * range; }
`;

export const hallVertex = /* glsl */ `
attribute vec2 tile; attribute vec2 lightUv; attribute vec4 material;
varying vec2 vTile, vLight; varying vec3 vPos; flat varying int vMat;
void main(){
  vTile = tile; vLight = lightUv; vPos = position; vMat = int(material.x + .5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

/** Material order matches MATERIALS in tools/hall.py. */
export const hallFragment = /* glsl */ `
${LIGHT}
varying vec2 vTile, vLight; varying vec3 vPos; flat varying int vMat;
uniform sampler2D signMap; uniform float signZ;
void main(){
  vec3 light = undo(texture2D(houseMap, vLight).rgb, houseRange) * house + undo(texture2D(filmMap, vLight).rgb, filmRange) * film;
  vec3 c = vec3(.02), glow = vec3(0.);
  if (vMat == 0) c = vec3(.062,.026,.027) * (.35 + 1.3 * texture2D(detail, vTile * 1.9).r);
  else if (vMat == 1) c = vec3(.19,.095,.066) * (.45 + 1.1 * texture2D(detail, vTile * 2.4).g);
  else if (vMat == 2) c = vec3(.1,.038,.036) * (.45 + 1.1 * texture2D(detail, vTile * 2.4).g);
  else if (vMat == 3) c = vec3(.25,.115,.05) * (.25 + 1.5 * texture2D(detail, vTile * vec2(1.3,.6)).b);
  else if (vMat == 5) c = vec3(.16,.135,.12);
  else if (vMat == 6) c = vec3(.3,.018,.026) * (.6 + .8 * texture2D(detail, vTile * 3.).g);
  else if (vMat == 7) c = vec3(.15,.12,.085);
  else if (vMat == 8) glow = vec3(1.,.74,.46) * (.03 + 5. * house);
  else if (vMat == 9) glow = vec3(1.,.72,.4) * .5;
  else if (vMat == 10) {
    vec2 s = vec2((vTile.x - signZ) * sign(vPos.x) / .64 + .5, (vTile.y - 2.515) / .19);
    glow = mix(vec3(.0,.2,.07), vec3(.55,1.,.7), texture2D(signMap, s).r) * .9;
  }
  else if (vMat == 11) glow = vec3(.16,.2,.28);
  gl_FragColor = vec4(c * light + glow, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const seatVertex = /* glsl */ `
attribute vec4 part; attribute vec3 state;
varying vec3 vLight, vHouse, vNormalW, vWorld, vLocal, vState; varying float vPart;
${LIGHT}
void main(){
  vec3 p = position, n = normal;
  // Taken seats tip their cushion up, like a real folding seat.
  if (part.y > .5) {
    float a = state.x * 1.22, s = sin(a), c = cos(a);
    vec2 q = p.yz - vec2(.40, .17);
    p.yz = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(.40, .17);
    n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
  }
  ivec2 at = ivec2(gl_VertexID, gl_InstanceID);
  vHouse = undo(texelFetch(houseMap, at, 0).rgb, houseRange) * house;
  vLight = vHouse + undo(texelFetch(filmMap, at, 0).rgb, filmRange) * film;
  vec4 w = instanceMatrix * vec4(p, 1.);
  vWorld = w.xyz; vLocal = position; vNormalW = n; vState = state; vPart = part.x;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const seatFragment = /* glsl */ `
${LIGHT}
uniform vec3 screenAt;
varying vec3 vLight, vHouse, vNormalW, vWorld, vLocal, vState; varying float vPart;
void main(){
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  vec3 w = abs(n); w /= w.x + w.y + w.z;
  float grain = texture2D(detail, vLocal.zy * 3.1).r * w.x + texture2D(detail, vLocal.xz * 3.1).r * w.y + texture2D(detail, vLocal.xy * 3.1).r * w.z;
  vec3 c = vec3(.03,.026,.026); float gloss = .4;
  if (vPart < .5) {
    c = mix(vec3(.2,.012,.018), vec3(.03,.026,.028), vState.x);
    c = mix(c, vec3(.72,.6,.42), vState.y);
    c = mix(c, c * 1.7 + vec3(.05,.02,.02), vState.z * (1. - vState.y));
    c *= .7 + .6 * grain; gloss = 1.;
  } else if (vPart > 1.5) c = vec3(.2,.095,.05);
  float edge = pow(1. - max(dot(n, v), 0.), 4.);
  vec3 col = c * vLight + vLight * edge * .06 * gloss;
  // Soft highlights from the ceiling and from the picture.
  float up = pow(max(dot(n, normalize(v + vec3(0.,1.,0.))), 0.), 22.);
  float pic = pow(max(dot(n, normalize(v + normalize(screenAt - vWorld))), 0.), 16.);
  // The picture's shine is held back while the house lights are up, so free seats still look red.
  col += (vHouse * up * .1 + (vLight - vHouse) * pic * .3 * (1. - .75 * house)) * gloss * (.6 + .8 * grain);
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
