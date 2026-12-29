// Presidential Royale cosmetics: recolours vertex-coloured GLBs without UVs.
// Delivery source: cosmetics.zip (cosmetics.js) by Claude. Ported to TypeScript and extended
// with an optional tie-base colour so the Velvet Rally suit keeps its tie readable (see README).
// applyWeaponSkin(weaponRoot, skin)      skin = one entry of cosmetics.json weaponSkins
// applySuit(operativeRoot, suit, team, data)   applyTie(operativeRoot, pattern, data, baseHex)
import * as THREE from "three";

const COMMON = /* glsl */ `
float prHash(vec3 i){ return fract(sin(dot(i, vec3(127.1,311.7,74.7))) * 43758.5453); }
float prNoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  float a=mix(prHash(i),prHash(i+vec3(1,0,0)),f.x), b=mix(prHash(i+vec3(0,1,0)),prHash(i+vec3(1,1,0)),f.x),
        c=mix(prHash(i+vec3(0,0,1)),prHash(i+vec3(1,0,1)),f.x), d=mix(prHash(i+vec3(0,1,1)),prHash(i+vec3(1,1,1)),f.x);
  return mix(mix(a,b,f.y), mix(c,d,f.y), f.z); }
vec2 prUV(vec3 p, vec3 n){ vec3 a=abs(n); return a.x>=a.y && a.x>=a.z ? p.zy : (a.y>=a.z ? p.zx : p.xy); }
float prStar(vec2 q, float r){ float a=atan(q.x,q.y), s=6.2831853/5.0; float t=abs(mod(a, s)-s*0.5)/(s*0.5);
  return step(length(q), r*mix(0.42,1.0,t)); }
`;

const WEAPON = /* glsl */ `
uniform vec3 uDark, uLight, uC1, uC2, uC3; uniform int uType; uniform float uScale; uniform bool uAll;
vec3 prSkin(vec3 v, vec3 p, vec3 n){
  if (v.r>0.6 && v.g>0.08 && v.g<0.45 && v.b<0.1) return v;            // orange safety tips stay orange
  float l = dot(v, vec3(0.2126,0.7152,0.0722)); float t = smoothstep(0.12,0.30,l);
  vec3 col = mix(uDark,uLight,t); bool on = uAll || t>0.5; if(!on) return col;
  vec2 uv = prUV(p,n)*uScale; vec3 q = p*uScale;
  if(uType==1){ float row=floor(uv.y/0.022), y=fract(uv.y/0.022); float w=prHash(vec3(floor(uv.x/0.035),row,1.0));
    if(y<0.42 && w>0.28) col = mod(row,3.0)==0.0 ? uC1 : uC2; }
  else if(uType==2){ float a=prNoise(q*22.0), b=prNoise(q*31.0+7.3); if(a>0.56) col=uC1; if(b>0.64) col=uC2; if(prNoise(q*18.0+3.1)>0.66) col=uC3; }
  else if(uType==3){ vec3 c=floor(q/0.009); float h=prHash(c); if(h>0.80){ col = h>0.933?uC1:(h>0.866?uC2:uC3); } }
  else if(uType==4){ float w=prNoise(q*14.0)*5.0+prNoise(q*41.0)*1.6; float s=abs(sin((q.y*1.7+q.z+q.x)*30.0+w*2.2));
    col = mix(col, uC1, (1.0-smoothstep(0.02,0.30,s))*0.95); col = mix(col,uC2, smoothstep(0.55,0.8,prNoise(q*9.0+2.0))*0.6); }
  else if(uType==5){ vec2 c=floor(uv/0.045); vec2 f=uv-(c+0.5)*0.045-(vec2(prHash(vec3(c,1.0)),prHash(vec3(c,2.0)))-0.5)*0.012;
    float a=atan(f.x,f.y), r=length(f); if(r<0.011+0.006*abs(cos(a*2.5))) col=uC1; if(r<0.005) col=uC2;
    if(length(f-vec2(0.019,-0.013))<0.006) col=uC3; }
  else if(uType==6){ vec2 c=floor(uv/0.05); vec2 f=uv-(c+0.5)*0.05;
    if(mod(floor(uv.y/0.028),2.0)==0.0 && c.x<0.0) col=uC1;
    if(c.x>=0.0){ col=uC3; if(prStar(f,0.017)>0.5) col=uC2; } }
  else if(uType==7){ vec3 c=floor(q/0.006); float h=prHash(c); if(h>0.90) col=uC1; else if(h>0.82) col=uC2;
    vec2 g=fract(uv/0.04)-0.5; if(abs(g.x)+abs(g.y)<0.12) col=uC1; }
  else if(uType==8){ if(fract(uv.y/0.012)<0.22) col=uC2; float m=abs(uv.y-0.075-0.006*sin(uv.x*60.0));
    if(m<0.0028 && prNoise(q*55.0)>0.25) col=uC1; if(abs(fract(uv.x/0.11)-0.5)<0.015) col=uC1; }
  else if(uType==9){ if(abs(uv.y-0.092)<0.0030 || (abs(fract(uv.x/0.14)-0.5)<0.025 && uv.y<0.092)) col=uC1; }
  else if(uType==10){ float s=fract((uv.x+uv.y)/0.11); if(s<0.035) col=uC1; else if(s>0.5 && s<0.535) col=uC2; }
  return col;
}
`;

const SUIT = /* glsl */ `
uniform vec3 uSrc[6], uDst[6], uLegs, uStripe; uniform float uPin;
vec3 prSuit(vec3 v, vec3 p){
  for(int i=0;i<6;i++){ if(distance(v,uSrc[i])<0.012){ vec3 c=uDst[i];
      if(i<=2 && p.y<0.93) c=uLegs;
      if(uPin>0.5 && i<=2 && fract((p.x+0.3*p.z)/0.028)<0.09) c=uStripe;
      return c; } }
  return v;
}
`;

// TIE_TUNE: optional centre-line base recolour (uBaseTie, uBaseOn) lifts the tie off dark suits
// (Velvet Rally) while the armband outside |x| < 0.085 stays solid team colour.
const TIE = /* glsl */ `
uniform vec3 uMotif; uniform int uTie; uniform vec3 uBaseTie; uniform float uBaseOn;
vec3 prTie(vec3 v, vec3 p){
  if(abs(p.x)>0.085) return v;                                            // armband stays solid
  if(uBaseOn>0.5) v = uBaseTie;
  vec2 uv=p.xy;
  if(uTie==1 && fract((uv.x+uv.y)/0.045)<0.22) return uMotif;
  if(uTie==2){ vec2 c=floor(uv/0.034); if(prStar(uv-(c+0.5)*0.034, 0.0125)>0.5) return uMotif; }
  if(uTie==3){ vec2 c=floor(uv/0.024); if(length(uv-(c+0.5)*0.024)<0.0067) return uMotif; }
  return v;
}
`;

type Uniforms = Record<string, { value: unknown }>;
type MaterialLike = THREE.Material & { name: string };

function patch(
  material: THREE.Material,
  decl: string,
  body: string,
  uniforms: Uniforms,
  key: string,
): THREE.Material {
  const m = material.clone();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    // vPrP is the skinned model-space position: some parts (the team tie/armband mesh) are
    // stored in a different bind frame, so the raw `position` attribute is not on the body.
    s.vertexShader =
      "varying vec3 vPrP; varying vec3 vPrN;\n" +
      s.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPrP = position; vPrN = normal;")
        .replace("#include <skinning_vertex>", "#include <skinning_vertex>\nvPrP = transformed;");
    s.fragmentShader =
      "varying vec3 vPrP; varying vec3 vPrN;\n" +
      COMMON +
      decl +
      s.fragmentShader.replace("#include <color_fragment>", body);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

const col = (h: string): THREE.Color => new THREE.Color(h); // hex sRGB -> linear, matching vertex colours

interface PatchedUserData {
  prOriginal?: THREE.Material;
}
interface PatchedMesh extends THREE.Mesh {
  material: THREE.Material | THREE.Material[];
  userData: PatchedUserData;
}

function each(root: THREE.Object3D, fn: (o: PatchedMesh, m: THREE.Material) => THREE.Material | null): void {
  root.traverse((obj) => {
    const o = obj as PatchedMesh;
    if (!o.isMesh || Array.isArray(o.material)) return;
    const mesh = o;
    const m = (mesh.userData.prOriginal ??= mesh.material as THREE.Material);
    mesh.material = fn(mesh, m) ?? m;
  });
}

export interface SkinPattern {
  type: string;
  typeId: number;
  colors: [string, string, string];
  scale: number;
  on: "all" | "light";
}

export interface SkinMaterialDef {
  dark: string;
  light: string;
  metalness: number;
  roughness: number;
}

export interface WeaponSkinDef {
  id: string;
  name: string;
  rarity: string;
  price: number;
  materials: Record<string, SkinMaterialDef>;
  pattern: SkinPattern;
  teamEmissiveIntensity?: number;
}

export interface SuitDef {
  id: string;
  name: string;
  rarity: string;
  price: number;
  roughness: number;
  metalness: number;
  colors: Record<string, string>;
  pattern: string;
  stripeColor: string | null;
  extras?: string[];
  teamVariants?: Partial<Record<"red" | "blue", Record<string, string>>>;
  /** Centre-line tie base override for contrast on dark suits (cosmetics tune). */
  tieBase?: Partial<Record<"red" | "blue", string>>;
}

export type TiePattern = "stripes" | "stars" | "polka";

export interface TiesDef {
  team: Record<"red" | "blue", string>;
  motif: string;
  patterns: Record<TiePattern, { typeId: number; rule: string }>;
  mask: string;
}

export interface CosmeticsData {
  sourceVertexColors: Record<string, string>;
  weaponSkins: WeaponSkinDef[];
  suits: SuitDef[];
  ties: TiesDef;
}

export function applyWeaponSkin(root: THREE.Object3D, skin: WeaponSkinDef): void {
  each(root, (o, m) => {
    const mesh = o as PatchedMesh;
    const name = (m as MaterialLike).name;
    const d = skin.materials[name];
    if (!d) {
      if (skin.teamEmissiveIntensity && name.startsWith("Team_")) {
        const g = m.clone() as THREE.MeshStandardMaterial;
        g.emissive = col(name === "Team_Red" ? "#ff2b45" : "#1e90ff");
        g.emissiveIntensity = skin.teamEmissiveIntensity;
        return g;
      }
      return null; // Team_*, M_Glow, M_Lens keep their look
    }
    const [c1, c2, c3] = skin.pattern.colors;
    const n = patch(
      m,
      WEAPON,
      "diffuseColor.rgb = prSkin(vColor.rgb, vPrP, vPrN);",
      {
        uDark: { value: col(d.dark) },
        uLight: { value: col(d.light) },
        uC1: { value: col(c1) },
        uC2: { value: col(c2) },
        uC3: { value: col(c3) },
        uType: { value: skin.pattern.typeId },
        uScale: { value: skin.pattern.scale },
        uAll: { value: skin.pattern.on === "all" },
      },
      "pr-weapon",
    ) as THREE.MeshStandardMaterial & { name: string };
    n.metalness = d.metalness;
    n.roughness = d.roughness;
    n.name = name; // keep the material name so a later re-skin finds it
    void mesh;
    return n;
  });
}

export function applySuit(
  operative: THREE.Object3D,
  suit: SuitDef,
  team: "red" | "blue",
  data: CosmeticsData,
): void {
  const colors = { ...suit.colors, ...(suit.teamVariants?.[team] ?? {}) };
  const keys = ["SUIT", "SUIT2", "LAPEL", "SHIRT", "BELT", "SHOE"];
  each(operative, (o, m) => {
    // only the body meshes: hair, head, team accents and the blaster keep their materials
    const parentName = (o.parent as THREE.Object3D | null)?.name ?? "";
    if (!/^Body/.test(o.name) && !/^Body/.test(parentName)) return null;
    if ((m as MaterialLike).name === "M_Skin") return null;
    const n = patch(
      m,
      SUIT,
      "diffuseColor.rgb = prSuit(vColor.rgb, vPrP);",
      {
        uSrc: { value: keys.map((k) => col(data.sourceVertexColors[k])) },
        uDst: { value: keys.map((k) => col(colors[k] ?? suit.colors[k] ?? "#000000")) },
        uLegs: { value: col(colors.LEGS ?? colors.SUIT ?? "#000000") },
        uStripe: { value: col(suit.stripeColor ?? "#ffffff") },
        uPin: { value: suit.pattern === "pinstripe" ? 1 : 0 },
      },
      "pr-suit",
    ) as THREE.MeshStandardMaterial & { name: string };
    n.metalness = suit.metalness;
    if ((m as MaterialLike).name !== "M_Gloss") n.roughness = suit.roughness;
    n.name = (m as MaterialLike).name;
    return n;
  });
}

/**
 * Call after applySuit. `baseHex` (optional) recolours the tie inside the centre line only
 * (|x| < 0.085) so dark suits get a readable tie while the armband stays solid team colour.
 */
export function applyTie(
  operative: THREE.Object3D,
  pattern: TiePattern | null,
  data: CosmeticsData,
  baseHex: string | null = null,
): void {
  operative.traverse((obj) => {
    const o = obj as PatchedMesh;
    if (!o.isMesh || Array.isArray(o.material)) return;
    const mat = o.material as MaterialLike;
    if (!/^Team_/.test(mat.name)) return;
    if (!/^TeamAccent/.test(o.name)) return;
    o.userData.prOriginal ??= mat;
    o.material = patch(
      o.userData.prOriginal,
      TIE,
      "#include <color_fragment>\ndiffuseColor.rgb = prTie(diffuseColor.rgb, vPrP);",
      {
        uMotif: { value: col(data.ties.motif) },
        uTie: { value: pattern ? data.ties.patterns[pattern].typeId : 0 },
        uBaseTie: { value: col(baseHex ?? "#ffffff") },
        uBaseOn: { value: baseHex ? 1 : 0 },
      },
      "pr-tie",
    );
  });
}

export const _glsl = { COMMON, WEAPON, SUIT, TIE };
