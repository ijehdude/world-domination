/** Shared GLSL. Convention: +Y north pole, +Z lon 0, +X lon 90E; planet radius = 1. */
export const COMMON = /* glsl */ `
#define PI 3.14159265359
float sat(float x) { return clamp(x, 0.0, 1.0); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 dirToUv(vec3 d) { return vec2(atan(d.x, d.z) / (2.0 * PI) + 0.5, 0.5 - asin(clamp(d.y, -1.0, 1.0)) / PI); }
vec3 uvToDir(vec2 uv) { float lo = (uv.x - 0.5) * 2.0 * PI, la = (0.5 - uv.y) * PI, c = cos(la); return vec3(c * sin(lo), sin(la), c * cos(lo)); }
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

/** Single scattering with an analytic sun path. The shell is thicker than reality because it looks better. */
export const ATMOSPHERE = /* glsl */ `
const float ATM_R = 1.085, ATM_H = 0.0165;
const vec3 ATM_B = vec3(4.0, 10.8, 26.0) * 1.05;
vec2 sphereHit(vec3 ro, vec3 rd, float r) { float b = dot(ro, rd), c = dot(ro, ro) - r * r, d = b * b - c; if (d < 0.0) return vec2(1e9, -1e9); d = sqrt(d); return vec2(-b - d, -b + d); }
float airmass(float mu) { float m = max(mu, 0.0); return 1.0 / (m + 0.15 * pow(max(93.885 - degrees(acos(min(m, 1.0))), 0.6), -1.253)); }
vec3 scatter(vec3 ro, vec3 rd, float t0, float t1, vec3 L, int steps, out vec3 T) {
  float dt = max(t1 - t0, 0.0) / float(steps), od = 0.0; vec3 acc = vec3(0.0), accM = vec3(0.0);
  for (int i = 0; i < 16; i++) { if (i >= steps) break;
    vec3 p = ro + rd * (t0 + (float(i) + 0.5) * dt); float r = length(p), h = max(r - 1.0, 0.0) / ATM_H, d = exp(-h) * dt; od += d * 0.5;
    float mu = dot(p / r, L), lit = smoothstep(-0.24, 0.12, mu); float so = exp(-h) * ATM_H * min(airmass(mu + 0.06), 26.0);
    vec3 a = exp(-ATM_B * (od + so)) * lit * d; acc += a; accM += a * exp(-h * 1.5); od += d * 0.5; }
  float c = dot(rd, L), g = 0.78; float ray = 0.75 * (1.0 + c * c), mie = 1.5 * ((1.0 - g * g) / (2.0 + g * g)) * (1.0 + c * c) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5);
  T = exp(-ATM_B * od); return acc * ATM_B * ray * 1.15 + accM * vec3(5.0, 4.6, 4.2) * mie * 0.35;
}
`;

export const GLOBE_VERT = /* glsl */ `
${COMMON}
uniform sampler2D uHeight; uniform float uDisp;
varying vec2 vUv; varying vec3 vWorld; varying vec3 vDir;
void main() {
  vUv = uv; vDir = uvToDir(uv);
  float h = textureLod(uHeight, uv, 1.5).r * 255.0, e = max(h - 128.5, 0.0) / 126.5;
  vWorld = vDir * (1.0 + e * e * uDisp);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const GLOBE_FRAG = /* glsl */ `
precision highp float; precision highp sampler3D;
${COMMON}
${ATMOSPHERE}
uniform sampler2D uIds, uCoast, uBorders, uSealanes, uHeight, uAlbedo, uSlopeX, uSlopeY, uNight, uClouds, uField, uScar; uniform highp sampler2D uRegion; uniform sampler3D uNoise;
uniform vec3 uSun, uGold, uTint; uniform vec2 uIdSize, uCloudShift; uniform float uTime, uZoom, uCloudAmt, uWinter, uNaval, uPolitical, uNightBoost; uniform int uAtmSteps;
uniform vec4 uShock[6]; uniform vec4 uShockP[6];
varying vec2 vUv; varying vec3 vWorld; varying vec3 vDir;
vec4 region(float id, int row) { return texelFetch(uRegion, ivec2(int(id), row), 0); }
float n3(vec3 p) { return texture(uNoise, p).r; }
float slope(sampler2D t, vec2 uv) { float s = clamp(texture2D(t, uv).r * 2.0 - 1.0, -0.97, 0.97); return 0.5 * log((1.0 + s) / (1.0 - s)); }
void main() {
  vec3 up = normalize(vDir), V = normalize(cameraPosition - vWorld), L = uSun; vec2 uv = vUv;
  float km = max(sqrt(0.5 * (dot(dFdx(vWorld), dFdx(vWorld)) + dot(dFdy(vWorld), dFdy(vWorld)))) * 6371.0, 0.05); // kilometres per pixel
  float grazing = sat(dot(up, V)); vec3 east = normalize(vec3(up.z, 0.0, -up.x) + vec3(1e-5, 0.0, 0.0)), north = cross(up, east);
  // ---- where are we ----
  float cs = (texture2D(uCoast, uv).r * 255.0 - 127.5) / 127.5 * 40.0, land = smoothstep(-0.65, 0.65, cs / km);
  float id = floor(texture2D(uIds, uv).r * 255.0 + 0.5); bool isLand = (id > 0.5 && id < 99.5) || id > 240.0;
  if ((cs > 0.0) != isLand) { vec2 e = 1.0 / uIdSize; vec2 g = vec2(texture2D(uCoast, uv + vec2(e.x, 0.0)).r - texture2D(uCoast, uv - vec2(e.x, 0.0)).r, texture2D(uCoast, uv + vec2(0.0, e.y)).r - texture2D(uCoast, uv - vec2(0.0, e.y)).r); g = normalize(g + 1e-6) * (cs > 0.0 ? 1.0 : -1.0);
    for (int i = 1; i <= 3; i++) { float j = floor(texture2D(uIds, uv + g * e * float(i)).r * 255.0 + 0.5); bool l = (j > 0.5 && j < 99.5) || j > 240.0; if (l == (cs > 0.0)) { id = j; break; } } }
  vec4 own = region(id, 0), flag = region(id, 1), cond = region(id, 2);
  float bd = texture2D(uBorders, uv).r * 120.0;
  if (km < 5.5 && bd < 9.0 && cs > 0.0) { vec2 g = uv * uIdSize - 0.5, f = fract(g), c = (floor(g) + 0.5) / uIdSize, e = 1.0 / uIdSize; vec4 q = floor(vec4(texture2D(uIds, c).r, texture2D(uIds, c + vec2(e.x, 0.0)).r, texture2D(uIds, c + vec2(0.0, e.y)).r, texture2D(uIds, c + e).r) * 255.0 + 0.5), w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    float wa = 0.0, wb = 0.0, other = id; for (int i = 0; i < 4; i++) { if (q[i] == id) wa += w[i]; else if (q[i] < 99.5 && q[i] > 0.5 && w[i] > wb) { wb = w[i]; other = q[i]; } }
    if (other != id) { float k = clamp(km / 9.0, 0.03, 0.45), s = smoothstep(0.5 - k, 0.5 + k, wa); own = mix(region(other, 0), own, s); flag = vec4(mix(region(other, 1).rg, flag.rg, s), flag.ba); cond = mix(region(other, 2), cond, s); } }
  float hgt = texture2D(uHeight, uv).r * 255.0, close = smoothstep(9.0, 1.2, km), far = smoothstep(6.0, 16.0, km);
  float field = texture2D(uField, uv).r * 500.0;
  float sunUp = dot(up, L), day = smoothstep(-0.13, 0.24, sunUp), dusk = exp(-pow((sunUp - 0.02) * 7.5, 2.0));
  float cloud = texture2D(uClouds, uv + uCloudShift + vec2(dot(L, east), -dot(L, north)) * 0.0035).r * uCloudAmt; float shadow = 1.0 - 0.42 * smoothstep(0.1, 0.9, cloud);
  vec3 sunC = mix(vec3(1.0, 0.52, 0.26), vec3(1.0, 0.965, 0.90), smoothstep(0.0, 0.42, sunUp)) * 1.62, skyC = vec3(0.30, 0.44, 0.72);
  float emberT = uTime * 0.05; vec3 col = vec3(0.0), glow = vec3(0.0);

  // ---- land ----
  if (land > 0.001) {
    vec3 alb = texture2D(uAlbedo, uv).rgb; float l0 = luma(alb);
    alb = pow(alb, vec3(0.90)) * vec3(1.02, 1.00, 0.90) * 0.92; alb = mix(vec3(luma(alb)), alb, 1.22);
    float sx = slope(uSlopeX, uv), sy = slope(uSlopeY, uv), rel = mix(1.05, 0.72, far);
    float d1 = n3(up * 9.0), d2 = n3(up * 31.0), d3 = n3(up * 97.0); float detail = (d1 - 0.5) * 0.35 + (d2 - 0.5) * 0.5 * smoothstep(12.0, 4.0, km) + (d3 - 0.5) * 0.9 * smoothstep(5.0, 1.6, km);
    alb *= 1.0 + detail * 0.30 * (1.0 - smoothstep(0.62, 0.95, l0));
    float urban = texture2D(uNight, uv).r; alb = mix(alb, vec3(0.062, 0.062, 0.064) * (0.8 + 0.5 * d3), smoothstep(0.45, 0.95, urban) * 0.55 * close);
    vec3 N = normalize(up - east * sx * rel - north * sy * rel);
    if (km < 6.0) { vec3 q = up * 97.0; float e = 0.05; vec3 gn = vec3(n3(q + vec3(e, 0, 0)), n3(q + vec3(0, e, 0)), n3(q + vec3(0, 0, e))) - d3; N = normalize(N - (gn - up * dot(gn, up)) * 0.62 * smoothstep(5.0, 1.4, km) * (0.25 + min(length(vec2(sx, sy)), 1.0))); }
    float nl = dot(N, L), lamb = max(nl, 0.0), flat_ = max(sunUp, 0.0); float shade = mix(lamb, lamb * lamb * 0.35 + lamb * 0.75, 0.5);
    float ao = 1.0 - 0.32 * sat(length(vec2(sx, sy)) * 0.55);
    vec3 amb = skyC * (0.135 * day + 0.020) * ao + vec3(0.010, 0.016, 0.034) * uNightBoost;
    // political layer: strongest along the frontier, easing off inland so the terrain stays readable
    float owned = own.a, frontier = exp(-field / mix(62.0, 120.0, far)); vec3 fc = own.rgb * own.rgb;
    float a = owned * uPolitical * mix(mix(0.36, 0.60, far), mix(0.86, 0.94, far), frontier); float la = luma(alb);
    vec3 pol = fc * (0.16 + 1.30 * la); vec3 base = mix(alb, pol, a); base = mix(base, base * vec3(0.78, 0.76, 0.74), (1.0 - owned) * 0.55 * uPolitical * step(id, 99.0));
    // devastation and fallout
    float burn = sat(texture2D(uScar, uv).r * 1.25 * (0.55 + 0.9 * n3(up * 40.0)) + cond.g * 0.55 * smoothstep(0.42, 0.72, n3(up * 24.0) * 0.6 + d2 * 0.4)); base = mix(base, vec3(0.022, 0.018, 0.016), burn * 0.86);
    vec3 lit = base * (shade * sunC * day * shadow + amb);
    // night side
    float dark = 1.0 - smoothstep(-0.05, 0.26, sunUp); float city = texture2D(uNight, uv).r; city = city * city * 1.9 + city * 0.35; float alive = 1.0 - sat(cond.g * 1.25 + cond.r * 0.6);
    lit += base * vec3(0.10, 0.15, 0.30) * dark * 0.42 * uNightBoost * (0.5 + 0.7 * max(dot(N, normalize(L * -0.3 + V)), 0.0));
    glow += city * vec3(1.0, 0.66, 0.30) * (dark * 2.3 + 0.03) * alive;
    glow += fc * owned * frontier * frontier * dark * 0.34 * uPolitical;
    // fallout: smouldering, sickly
    float rad = cond.r; if (rad > 0.004) { float e1 = n3(up * 18.0 + vec3(0.0, emberT, 0.0)), e2 = n3(up * 47.0 - vec3(emberT, 0.0, emberT)); float veins = smoothstep(0.50, 0.78, e1 * 0.55 + e2 * 0.5); lit = mix(lit, lit * vec3(0.62, 0.70, 0.30), rad * 0.62); glow += (vec3(0.42, 0.72, 0.06) * veins * 0.55 + vec3(1.0, 0.30, 0.04) * pow(veins, 3.0) * 0.6) * rad; }
    if (cond.b > 0.35) { float riot = smoothstep(0.66, 0.9, n3(up * 60.0 + vec3(floor(uTime * 1.2) * 0.13))); glow += vec3(1.0, 0.28, 0.06) * riot * (cond.b - 0.35) * 0.9 * close; }
    // borders
    float px = bd / km, fr = 0.0;
    if (px < 4.5) { float me = floor(region(id, 3).r * 255.0 + 0.5); vec2 reach = (bd + max(7.0, km)) / vec2(40075.0 * max(0.15, cos((0.5 - uv.y) * PI)), 20037.0); for (int i = 0; i < 6; i++) { float an = float(i) * 1.0472 + 0.26; float j = floor(texture2D(uIds, uv + vec2(cos(an), sin(an)) * reach).r * 255.0 + 0.5); if (j > 0.5 && j < 99.5 && floor(region(j, 3).r * 255.0 + 0.5) != me) fr = 1.0; } } float wR = mix(0.55, 0.95, close), wF = mix(1.15, 2.1, close);
    float lineR = (1.0 - smoothstep(wR - 0.5, wR + 0.65, px)) * smoothstep(17.0, 7.0, km), lineF = 1.0 - smoothstep(wF - 0.6, wF + 0.8, px);
    lit = mix(lit, lit * 0.30, lineR * (1.0 - fr) * 0.80); vec3 edge = mix(vec3(0.012), fc * 1.25 + 0.02, max(owned, 0.0)); lit = mix(lit, edge * (0.55 + 0.6 * day), lineF * fr * 0.92 * max(uPolitical, 0.4)); glow += fc * owned * lineF * fr * 0.22;
    // interaction: hover, selection, order targets
    float rim = exp(-bd / (km * 4.2 + 1.2)) + exp(-max(cs, 0.0) / (km * 4.2 + 1.2)) * step(cs, 39.0), pulse = 0.5 + 0.5 * sin(uTime * 3.4);
    lit += (base * 0.9 + 0.028) * flag.r * 0.55; glow += uGold * flag.r * min(rim, 1.0) * 0.16;
    if (flag.g > 0.01) { glow += uGold * flag.g * (min(rim, 1.0) * (0.36 + 0.16 * pulse) + 0.006); lit *= 1.0 + 0.16 * flag.g; }
    if (flag.b > 0.01) { float kind = floor(flag.b * 255.0 / 50.0 + 0.5); vec3 tc = kind < 1.5 ? vec3(0.05, 0.55, 0.85) : kind < 2.5 ? vec3(1.0, 0.085, 0.03) : kind < 3.5 ? vec3(1.0, 0.50, 0.04) : vec3(0.15, 0.85, 0.22);
      float fq = exp2(floor(log2(clamp(52.0 / km, 3.0, 40.0)))) * 5.0; float st = fract((uv.x * 2.0 * cos((0.5 - uv.y) * PI) + uv.y) * fq - uTime * 0.35); st = smoothstep(0.42, 0.5, st) - smoothstep(0.92, 1.0, st);
      glow += tc * (st * 0.085 + 0.02 + min(rim, 1.0) * (0.34 + 0.18 * pulse)); lit *= 0.80; }
    if (id > 240.0) lit *= 0.96;
    col = lit;
  }

  // ---- water ----
  if (land < 0.999) {
    float dm = pow(max(127.0 - hgt, 0.0) / 127.0, 2.0) * 8000.0; bool lake = id > 199.0 && id < 201.0; if (lake) dm = 60.0;
    float coastal = exp(min(cs, 0.0) / 26.0); vec3 deep = vec3(0.0030, 0.0120, 0.0330), mid = vec3(0.0045, 0.0260, 0.0600), shelf = vec3(0.012, 0.088, 0.118);
    vec3 w = mix(deep, mid, exp(-dm / 3300.0)); w = mix(w, shelf, exp(-dm / 190.0) * 0.72 + coastal * 0.10);
    float bx = slope(uSlopeX, uv), by = slope(uSlopeY, uv); w *= 1.0 + clamp((-bx + by) * 0.95, -0.45, 0.6) * mix(0.75, 0.45, far); w += vec3(0.0, 0.004, 0.007) * (n3(up * 5.0) - 0.4);
    vec3 q1 = up * 19.0 + vec3(uTime * 0.006, 0.0, uTime * 0.005), q2 = vec3(0.80 * up.x + 0.60 * up.z, up.y, 0.80 * up.z - 0.60 * up.x) * 47.0 - vec3(uTime * 0.012, uTime * 0.009, 0.0), q3 = vec3(up.x, 0.71 * up.y - 0.71 * up.z, 0.71 * up.y + 0.71 * up.z) * 113.0 + vec3(0.0, uTime * 0.03, uTime * 0.02); float amp = smoothstep(14.0, 2.0, km), fine = smoothstep(4.0, 0.8, km);
    vec3 wn = (vec3(n3(q1), n3(q1.yzx + 0.31), n3(q1.zxy + 0.67)) - 0.5) * 0.30 + (vec3(n3(q2), n3(q2.yzx + 0.13), n3(q2.zxy + 0.51)) - 0.5) * 0.34 * amp + (vec3(n3(q3), n3(q3.yzx + 0.43), n3(q3.zxy + 0.21)) - 0.5) * 0.22 * fine; vec3 N = normalize(up + (wn - up * dot(wn, up)) * mix(0.10, 0.42, amp));
    vec3 Hh = normalize(L + V); float ndh = max(dot(N, Hh), 0.0), fres = 0.025 + 0.975 * pow(1.0 - max(dot(N, V), 0.0), 5.0); float rough = 0.7 + 0.6 * n3(up * 3.0 + 0.2);
    float calmSea = max(dot(normalize(mix(up, N, 0.22)), Hh), 0.0); float spec = mix(pow(ndh, 420.0) * 0.4 + pow(ndh, 60.0 * rough) * 0.07, pow(calmSea, 90.0 * rough) * 0.045, uPolitical); vec3 water = w * (sunC * (0.30 + 0.85 * max(sunUp, 0.0)) * day * shadow + vec3(0.12, 0.18, 0.34) * (1.0 - day) * uNightBoost * 0.8);
    water += sunC * spec * day * shadow * (0.35 + fres * 2.0) * mix(vec3(1.0), vec3(1.0, 0.72, 0.45), dusk); water += skyC * fres * 0.20 * day;
    float foam = coastal * smoothstep(0.55, 0.9, sin(cs * 0.75 + uTime * 0.7 + n3(up * 60.0) * 9.0) * 0.5 + 0.5) * smoothstep(-16.0, -1.0, cs) * smoothstep(6.0, 1.8, km); water += vec3(0.6, 0.75, 0.8) * foam * 0.11 * (day * 0.9 + 0.1);
    water += vec3(0.12, 0.34, 0.42) * exp(min(cs, 0.0) / (km * 1.3 + 0.8)) * 0.16 * (day + 0.12);
    // chart furniture: graticule, sea-zone lanes, naval orders
    vec2 ll = vec2((uv.x - 0.5) * 360.0, (0.5 - uv.y) * 180.0), gr = abs(fract(ll / 15.0 + 0.5) - 0.5) * 15.0 * 111.2; gr.x *= cos(ll.y * PI / 180.0); float grid = (1.0 - smoothstep(0.35, 1.2, min(gr.x, gr.y) / km)) * step(abs(ll.y), 82.0); water += vec3(0.16, 0.42, 0.62) * grid * 0.030 * (0.35 + 0.65 * day);
    if (!lake) { float sl = texture2D(uSealanes, uv).r * 120.0, dash = step(0.45, fract((ll.x * cos(ll.y * 0.01745) + ll.y) * exp2(floor(log2(14.0 / km))) * 0.9)); float lane = (1.0 - smoothstep(0.7, 1.7, sl / km)) * dash; water += vec3(0.25, 0.62, 0.85) * lane * mix(0.045, 0.40, uNaval) * smoothstep(20.0, 9.0, km);
      float srim = exp(-sl / (km * 12.0 + 8.0)), pulse = 0.5 + 0.5 * sin(uTime * 3.4); water += vec3(0.10, 0.34, 0.5) * flag.r * (0.10 + srim * 0.5) + uGold * flag.g * (0.03 + srim * 0.55); if (own.a > 0.01) water += own.rgb * own.rgb * own.a * (0.030 + srim * 0.20);
      if (flag.b > 0.01) { float kind = floor(flag.b * 255.0 / 50.0 + 0.5); vec3 tc = kind < 1.5 ? vec3(0.10, 0.75, 0.95) : vec3(1.0, 0.16, 0.06); water += tc * (0.045 + srim * (0.34 + 0.2 * pulse)); } }
    if (own.a > 0.01 && lake) water += own.rgb * 0.01;
    // territorial glow washes over the shallows
    col = mix(water, col, land);
  }

  // ---- global events ----
  for (int i = 0; i < 6; i++) { vec4 s = uShock[i], p = uShockP[i]; if (p.x <= 0.001) continue; float d = acos(clamp(dot(up, s.xyz), -1.0, 1.0)); float ring = exp(-pow((d - s.w) / p.y, 2.0)); glow += vec3(1.0, 0.62, 0.30) * ring * p.x * 0.55; col *= 1.0 + ring * p.x * 1.4; float fl = exp(-d * d / (p.z * p.z)); glow += vec3(1.0, 0.78, 0.52) * fl * p.w; col += col * fl * p.w * 5.0; }
  float g = luma(col); col = mix(col, vec3(g) * vec3(0.92, 0.95, 1.02), uWinter * 0.62) * (1.0 - 0.20 * uWinter); col = mix(col, uTint, 0.0);
  col += glow;
  vec3 ro = cameraPosition, rd = -V; vec2 a = sphereHit(ro, rd, ATM_R); vec3 T; vec3 air = scatter(ro, rd, max(a.x, 0.0), length(vWorld - ro), L, uAtmSteps, T); float haze = mix(0.10, 0.92, pow(1.0 - grazing, 2.4)) * mix(0.62, 1.0, smoothstep(0.35, 1.7, uZoom));
  air = mix(air, vec3(luma(air)) * vec3(1.05, 0.98, 0.9), uWinter * 0.7); col = col * mix(vec3(1.0), T, 0.8 * haze) + air * haze;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

export const SHELL_VERT = /* glsl */ `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Air beyond the limb. Drawn on the far side of a shell, additively over space. */
export const ATMOSPHERE_FRAG = /* glsl */ `
precision highp float; ${COMMON} ${ATMOSPHERE}
uniform vec3 uSun; uniform float uWinter; varying vec3 vWorld;
void main() { vec3 ro = cameraPosition, rd = normalize(vWorld - ro); vec2 a = sphereHit(ro, rd, ATM_R), g = sphereHit(ro, rd, 0.9985); if (a.y < 0.0 || (g.x > 0.0 && g.x < 1e8)) discard; vec3 T; vec3 c = scatter(ro, rd, max(a.x, 0.0), a.y, uSun, 14, T); c = mix(c, vec3(luma(c)) * vec3(1.05, 0.95, 0.85), uWinter * 0.6); gl_FragColor = vec4(c, 1.0 - luma(T)); }`;

export const CLOUD_FRAG = /* glsl */ `
precision highp float; precision highp sampler3D; ${COMMON} ${ATMOSPHERE}
uniform sampler2D uClouds; uniform sampler3D uNoise; uniform vec3 uSun; uniform vec2 uCloudShift; uniform float uTime, uCloudAmt, uWinter; uniform vec4 uShock[6]; uniform vec4 uShockP[6]; varying vec3 vWorld;
void main() {
  vec3 up = normalize(vWorld), V = normalize(cameraPosition - vWorld); vec2 uv = dirToUv(up) + uCloudShift; vec2 dx = dFdx(uv), dy = dFdy(uv); if (abs(dx.x) > 0.5) dx.x -= sign(dx.x); if (abs(dy.x) > 0.5) dy.x -= sign(dy.x);
  float c = textureGrad(uClouds, uv, dx, dy).r, n = texture(uNoise, up * 22.0 + uTime * 0.002).r * 0.6 + texture(uNoise, up * 71.0 - uTime * 0.003).r * 0.4;
  c = sat(c * 1.12 - (1.0 - c) * (n - 0.30) * 0.95); c = max(c, uWinter * smoothstep(0.30, 0.75, n + uWinter * 0.35) * 0.85);
  for (int i = 0; i < 6; i++) { if (uShockP[i].x <= 0.001 && uShockP[i].w <= 0.001) continue; float d = acos(clamp(dot(up, uShock[i].xyz), -1.0, 1.0)); c *= smoothstep(uShock[i].w * 0.72, uShock[i].w * 1.02, d); c = min(1.0, c + exp(-pow((d - uShock[i].w) / (uShockP[i].y * 0.8), 2.0)) * uShockP[i].x * 0.35); }
  vec3 east = normalize(vec3(up.z, 0.0, -up.x) + vec3(1e-5, 0.0, 0.0)), north = cross(up, east); vec2 off = vec2(dot(uSun, east), -dot(uSun, north)) * 0.0022; float s = textureGrad(uClouds, uv + off, dx, dy).r;
  float sunUp = dot(up, uSun), day = smoothstep(-0.14, 0.22, sunUp), self = 1.0 - 0.52 * sat(s * 0.9 - c * 0.2); vec3 sunC = mix(vec3(1.0, 0.46, 0.22), vec3(1.0, 0.97, 0.93), smoothstep(-0.02, 0.36, sunUp)) * 1.18;
  vec3 col = sunC * day * self * (0.42 + 0.66 * max(sunUp, 0.0)) + vec3(0.16, 0.24, 0.42) * 0.30 * day + vec3(0.012, 0.018, 0.036); col = mix(col, col * vec3(0.44, 0.41, 0.39), uWinter * 0.85);
  float rim = smoothstep(0.03, 0.30, dot(up, V)); gl_FragColor = vec4(col, sat(c) * uCloudAmt * rim * 0.93);
}`;

/** Deep-space backdrop: baked once into a cube map. */
export const STARS_FRAG = /* glsl */ `
precision highp float; precision highp sampler3D; ${COMMON}
uniform sampler3D uNoise; varying vec3 vWorld;
float n3(vec3 p) { return texture(uNoise, p).r; }
vec3 stars(vec3 d, float scale, float dens) { vec3 p = d * scale, c = floor(p), f = fract(p) - 0.5; float h = hash12(c.xy + c.z * 37.13), h2 = hash12(c.yz + c.x * 17.7), h3 = hash12(c.zx + c.y * 71.3); if (h > dens) return vec3(0.0); vec3 o = (vec3(h2, h3, fract(h2 * 7.3 + h3 * 3.1)) - 0.5) * 0.6; float r = length(f - o); float m = pow(fract(h * 91.7), 9.0) * 5.0 + 0.16; return mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.70), fract(h2 * 13.1)) * m * exp(-r * r * 900.0); }
void main() { vec3 d = normalize(vWorld); vec3 pole = normalize(vec3(0.42, 0.60, -0.68)); float b = dot(d, pole), band = exp(-b * b * 11.0); float n = n3(d * 0.8) * 0.5 + n3(d * 2.1 + 0.3) * 0.3 + n3(d * 5.3 + 0.7) * 0.2, dust = smoothstep(0.44, 0.66, n3(d * 1.35 + 0.17) * 0.6 + n3(d * 4.1) * 0.4) * exp(-b * b * 40.0);
  vec3 c = stars(d, 95.0, 0.10) + stars(d.zxy, 170.0, 0.13) * 0.55 + stars(d.yzx, 60.0, 0.028) * 1.5; c += stars(d.xzy, 260.0, 0.35 * band) * 0.5; vec3 milky = mix(vec3(0.055, 0.070, 0.125), vec3(0.14, 0.105, 0.085), sat(d.x * 0.5 + 0.5)) * band * smoothstep(0.34, 0.74, n) * 0.22; c += milky * (1.0 - dust * 0.85); c += vec3(0.0007, 0.0010, 0.0022); gl_FragColor = vec4(c, 1.0); }`;
