// VIC3 SANAT YÖNÜ (?gfx=vic3) — Victoria 3 / Imperator / HOI4 haritası.
//
// Fikir: uzakta temiz bir siyasi "kâğıt" harita, yaklaştıkça gerçek ışık
// alan arazi. İki ucu tek bir zoom solgunu (uzak 0.45 → yakın 1.6) bağlar:
//   - Uzakta: ülke rengi düz, kenarlar keskin; arazi yalnız dağın ortalamayı
//     koruyan hafif gölgesi. Klasik görünümün koyu bulut lekeleri (pigment
//     fBm + hex başına kabartma platoları) YOK — kaynakları burada çağrılmaz.
//   - Yakında (arazi/coğrafya kipi): biyom alt katmanı (temel pişirmenin
//     sürekli ağırlıkları; hex mozaiği yok) + çalışma anında üretilen ayrıntı
//     dokuları (taç, tarla, kaya katmanı, kumul...) iki ölçekte, en güçlü iki
//     biyom yükseklikle karışır; tepe gölgesi + doku eğimi Ldir ile (deniz ile
//     aynı güneş).
//
// Siyasi kipte ülke rengi bir PARLAKLIK tülüdür: ton ve doygunluk ülkenin,
// parlaklık araziden ve sınırlı (Kerem: "suluboya" yok — ülke rengi arazi
// rengine doğru karıştırılmaz; komşu ülkeler her zoomda ayrılır). Orada
// ayrıntı dokusu YOKTUR (2026-11-16): parlaklığı gerçek yükseklikten gölgeli
// rölyef + biyom tonu + sırt/vadi verir, ülke sınırının içinde ülke renginde
// keskin bir baskı şeridi durur. Arazi ve coğrafya kiplerinde alt katman
// siyasetsiz, iklim renkleriyle çizilir.
//
// Deniz bu stile kapalıdır (seaColor ortaktır, three.js denizi #map-water'ı
// kırar). Veri kiplerinde (L.damp 0.28) yalnız hafif gölge: seçim yüzeyi.

import { registerGfxStyle } from './registry.js';
import { buildVicTextures, VIC_LAYERS, GRAD_SCALE } from './vic3Textures.js';
import { devHexKey } from './devData.js';
import { DEVELOPMENT_MAX } from '../../game/econ/defs.js';
import { BAND_REACH, GL_MAX_PER_TILE } from '../borderMesh.js';

const GLSL = `
#define GFX_CUSTOM_BAND 1
uniform highp sampler2DArray uVicTex;   // birim 14 — ayrıntı dokuları (vic3Textures.js)
uniform vec4 uVicFringe;     // ülke sınırı şeridi: x genişlik (CSS px), y güç, z doygunluk, w kıyıdaki payı
const float VIC_REACH = ${BAND_REACH.toFixed(1)};
uniform float uVicMode;      // 0 siyasi/kültür, 1 arazi/coğrafya, 2 veri/seçim
uniform vec4 uVicMeanA;      // katman albedo ortalamaları 0-3
uniform vec4 uVicMeanB;      // 4-7
uniform vec4 uVicMeanC;      // 8-11
uniform vec2 uVicTiles;      // ince / kaba döşemenin dünya enine sığma sayısı (tam sayı)
uniform vec4 uVicLight;      // x yakın kabartma, y uzak kabartma, z alt, w üst (siyasi)
uniform vec4 uVicLightT;     // arazi kipi: x kazanç, y uzak kazanç, z alt, w üst
uniform vec4 uVicDetail;     // x (boş), y doku payı arazi, z doku eğimi, w erozyon
uniform vec3 uVicWash;       // x biyom parlaklık payı (siyasi), y çarpan alt, z çarpan üst
uniform vec4 uVicSnow;       // x eşik, y yumuşaklık, z sırt payı, w eğim payı
uniform vec4 uVicRock;       // x eğim başı, y eğim sonu, z kaya payı, w -
uniform vec4 uVicFarm;       // x tarla payı, y yama eşiği, z kasaba yarıçapı (hex), w kasaba büyümesi
uniform vec4 uVicZoom;       // x solgun başı, y solgun sonu, z yakın başı, w yakın sonu
uniform vec2 uVicFar;        // siyasi uzak zoomun ışık alt/üst sınırı (yakına solgunla açılır)
uniform float uVicDebug;     // 0 kapalı; 1 kar örtüsü, 2 kaya, 3 tarla, 4 kasaba (gri zemin üstünde)
uniform vec4 uVicDepth;      // x ortam kapanması, y yükseklik tonu, z biyom rengi payı (siyasi), w ışık/gölge sıcaklığı
uniform vec4 uVicPeak;       // siyasi: x kaya örtüsü, y kar örtüsü, z kayanın doygunluk kaybı, w kar parlaklığı
uniform vec4 uVicCoast;      // x kumsal eni (hex), y kumsal payı, z yalı yarı eni (hex), w yarın ışık payı
uniform vec4 uVicRelief;     // x sırt genliği, y tepe payı, z ova payı, w oluk genliği
uniform vec4 uVicRelief2;    // x sırt hücresi (hex), y eğim karartması, z bükülme (hex), w kâğıt dokusu
uniform vec2 uVicTone;       // x açık taban inişi, y parlaklık omzunun başı

const float VIC_TEX = 512.0;
const float VIC_GS = ${GRAD_SCALE.toFixed(1)};
const int VK_FOREST = 0;
const int VK_JUNGLE = 1;
const int VK_GRASS = 2;
const int VK_STEPPE = 3;
const int VK_DESERT = 4;
const int VK_TUNDRA = 5;
const int VK_SNOW = 6;
const int VK_ROCK = 7;
const int VK_MARSH = 8;
const int VK_BEACH = 9;
const int VK_FIELDS = 10;
const int VK_URBAN = 11;

// İklim paleti (gama uzayı). Klasik arazi renklerinin (terrain.js) parlaklık
// ailesinde kalır: coğrafya kipi kararmaz, yalnız doğallaşır.
const vec3 VIC_PAL[12] = vec3[12](
  vec3(0.26, 0.42, 0.25),
  vec3(0.19, 0.41, 0.26),
  vec3(0.50, 0.60, 0.34),
  vec3(0.67, 0.65, 0.42),
  vec3(0.85, 0.72, 0.48),
  vec3(0.56, 0.57, 0.45),
  vec3(0.82, 0.84, 0.88),
  vec3(0.55, 0.52, 0.48),
  vec3(0.37, 0.45, 0.31),
  vec3(0.86, 0.78, 0.58),
  vec3(0.58, 0.58, 0.35),
  vec3(0.56, 0.50, 0.44)
);

float vicMean(int k) {
  vec4 m = k < 4 ? uVicMeanA : (k < 8 ? uVicMeanB : uVicMeanC);
  int c = k & 3;
  return c == 0 ? m.x : (c == 1 ? m.y : (c == 2 ? m.z : m.w));
}

struct VicS { float a; float h; vec2 g; };

/**
 * İki ölçekli örnek. İnce döşeme dünyaya düz, kaba döşeme 90° döndürülmüş
 * (o.yx): iki ölçeğin tekrar ızgarası hizalanmaz. İkisi de dünya enini tam
 * sayı kez böler, sarmalda dikiş yok. LOD analitik (landColor dallı akışta,
 * türev yok). Yakın zoomda kaba ölçek bulanık okunur (macroBias): dev taçlar
 * değil, ormanın seyreklik/yoğunluk dalgası olarak kalır.
 */
VicS vicSample(int layer, vec2 o, float px, float macroBias, float coarseW) {
  float tf = uFieldSpan.x / uVicTiles.x;
  float tc = uFieldSpan.x / uVicTiles.y;
  float lf = max(0.0, log2(px * VIC_TEX / tf));
  float lc = max(macroBias, log2(px * VIC_TEX / tc));
  vec4 f = textureLod(uVicTex, vec3(o / tf, float(layer)), lf);
  vec4 c = textureLod(uVicTex, vec3(o.yx / tc, float(layer)), lc);
  float m = vicMean(layer);
  // Düzenli desenlerin (tarla, kasaba, kumul) kaba kopyası yakında bulanık dev
  // dikdörtgen olarak okunuyordu: onlarda kaba ölçek yakında tamamen söner.
  // Tarla ve kasabada HİÇ yoktur: orta zoomda 13 hexlik döşemenin parselleri
  // iki hex boyunda bloklu yorgan çiziyordu.
  if (layer >= VK_FIELDS) coarseW = 0.0;
  else if (layer == VK_DESERT) coarseW *= 1.0 - smoothstep(0.0, 0.5, macroBias);
  VicS s;
  s.a = m + (f.r - m) * 0.70 + (c.r - m) * 0.60 * coarseW;
  s.h = mix(f.g, f.g * 0.6 + c.g * 0.4, coarseW);
  s.g = (f.ba - 0.5) / VIC_GS + (c.ab - 0.5) / VIC_GS * 0.45 * coarseW;
  return s;
}

/**
 * Tarla parseli albedosundan ürün rengi: çit, sürülmüş, mera, ekin, buğday.
 * Uzakta parsel karşıtlığı kısılır: orta zoomda tarla yorgan gibi alacalı
 * okunuyordu; yaklaştıkça tam renk.
 */
vec3 vicFieldColor(float a) {
  vec3 c = mix(vec3(0.20, 0.28, 0.15), vec3(0.43, 0.34, 0.25), smoothstep(0.22, 0.30, a));
  c = mix(c, vec3(0.40, 0.51, 0.25), smoothstep(0.32, 0.46, a));
  c = mix(c, vec3(0.60, 0.61, 0.31), smoothstep(0.48, 0.62, a));
  c = mix(c, vec3(0.81, 0.71, 0.43), smoothstep(0.64, 0.78, a));
  return mix(VIC_PAL[VK_FIELDS], c, mix(0.30, 1.0, smoothstep(0.9, 2.2, uZoom)));
}
/**
 * Kasaba: zemin çevrenin rengini alır (çölde kum avlu, ovada bahçe; avlu
 * koyu, sokak açık), çatı kiremit ya da arduvaz (kısık tonlar).
 */
vec3 vicUrbanColor(float a, float h, vec3 surround) {
  vec3 ground = surround * mix(0.82, 1.10, smoothstep(0.38, 0.46, a));
  vec3 roof = mix(vec3(0.48, 0.46, 0.43), vec3(0.62, 0.45, 0.34), smoothstep(0.48, 0.60, a));
  return mix(ground, roof * (0.86 + a * 0.30), smoothstep(0.08, 0.30, h));
}

vec3 vicLayerColor(int k, VicS s, float texAmp, vec3 surround) {
  if (k == VK_FIELDS) return vicFieldColor(s.a);
  if (k == VK_URBAN) return vicUrbanColor(s.a, s.h, surround);
  float r = s.a / vicMean(k);
  return VIC_PAL[k] * (1.0 + (r - 1.0) * texAmp);
}

/**
 * Stil hex verisinin yumuşak okuması: hexBlend'in komşu kuralı (merkezde 1,
 * komşu merkezde 0). Province basamağı (nüfus, tarla) hex kenarında değil bir
 * hex boyunca erir — hex kimliğine bağlı desen ızgarayı yeniden çizerdi.
 * Kasaba izi de buradan: komşulardan biri province merkeziyse uzaklık.
 */
vec4 vicDev(GfxLand L, out float town) {
  town = 0.0;
  if (uGfxHexOn < 0.5) return vec4(0.0);
  float odd = mod(L.raw.y, 2.0);
  float stepX = SQ3 * uHexSize;
  vec2 p = L.world - vec2((L.raw.x + 0.5 * odd) * stepX, L.raw.y * 1.5 * uHexSize);
  vec4 acc = vec4(0.0);
  float ws = 0.0;
  // Kasaba kenarı düz daire olmasın: yön ve konuma bağlı periyodik bozulma.
  float wob = (gfxNoise(L.world, 9.0, 211.0) - 0.5) * 0.55 + (gfxNoise(L.world, 3.5, 213.0) - 0.5) * 0.25;
  for (int k = 0; k < 7; k++) {
    vec2 dc = vec2(0.0);
    vec2 off = vec2(0.0);
    if (k == 1) { dc = vec2(1.0, 0.0); off = vec2(stepX, 0.0); }
    else if (k == 2) { dc = vec2(-1.0, 0.0); off = vec2(-stepX, 0.0); }
    else if (k >= 3) {
      float dy = k < 5 ? -1.0 : 1.0;
      bool right = k == 3 || k == 5;
      dc = vec2(right ? odd : odd - 1.0, dy);
      off = vec2(right ? stepX * 0.5 : -stepX * 0.5, dy * 1.5 * uHexSize);
    }
    vec2 nc = L.cell + dc;
    if (nc.y < 0.0 || nc.y > uGrid.y - 1.0) continue;
    nc.x = mod(nc.x, uGrid.x);
    vec4 v = gfxHexData(nc);
    float d = length(p - off);
    float x = clamp(1.0 - d / stepX, 0.0, 1.0);
    float w = x * x * (3.0 - 2.0 * x);
    if (texelFetch(uHex, ivec2(nc), 0).r < 0.5) {
      acc += v * w;
      ws += w;
    }
    // B = yerleşim boyu (yalnız merkez hexte dolu).
    if (v.b > 0.004) {
      float R = (uVicFarm.z + uVicFarm.w * v.b) * stepX;
      float dd = d / R * (1.0 + wob);
      // Çekirdek + seyrek dış mahalle: dış halkada pay düşük, yükseklikle
      // karışımda yalnız evler (yüksek) kazanır, sokak/avlu çayıra döner.
      town = max(town, max(1.0 - smoothstep(0.55, 1.0, dd), 0.42 * (1.0 - smoothstep(1.0, 1.8, dd))));
    }
  }
  return ws > 1e-4 ? acc / ws : vec4(0.0);
}

/**
 * Işığın rengi: güneşe dönük yamaç bir tık sıcak, gölge yamacı bir tık
 * soğuk (gölgeyi gök aydınlatır). Yalnız parlaklığı değişen gölge gri ve
 * plastik okunuyordu; Imhof'un kabartma haritalarındaki derinliğin yarısı bu
 * renk ayrımıdır. hill: yönlü gölgenin kendisi (düzde 1), çarpan döner.
 */
vec3 vicLightTint(float hill, float amt) {
  float t = clamp((hill - 1.0) * 2.2, -1.0, 1.0) * amt;
  return t >= 0.0 ? vec3(1.0 + 0.040 * t, 1.0 + 0.012 * t, 1.0 - 0.045 * t)
                  : vec3(1.0 + 0.030 * t, 1.0 + 0.006 * t, 1.0 - 0.040 * t);
}

/**
 * KIYI: kumsal ve yalı yarı. Kıyı uzaklığı (T.a, hex eni) ve onun eğiminden.
 *   x: kumsal payı (alçak, düz, kayalık olmayan kıyıda ince açık şerit),
 *   y: yarın ışığı (kıyı kenarı ışığa bakıyorsa +, sırtını dönüyorsa −).
 * Kara denizden bir basamak yukarıda okunur: dalgalı kıyı çizgisi boyunca
 * bir yan aydınlık, öbür yan gölgeli bir dudak. Deniz pikseline dokunmaz.
 * Ekranda bir pikselin altına inen şerit söner (uzakta titreşim olmasın).
 */
vec2 vicCoast(GfxLand L, vec4 T, float slope) {
  float hexW = uHexSize * 1.7320508;
  float cd = T.a;
  float reach = max(uVicCoast.x, uVicCoast.z);
  if (cd > reach * 1.2) return vec2(0.0);
  float px = 1.0 / uZoom;
  // Kumsal: alçak ve düz kıyı ovası; yar ve dağ kıyısında kumsal yok.
  float bw = uVicCoast.x * hexW;
  float lowFlat = (1.0 - smoothstep(0.10, 0.32, T.g)) * (1.0 - smoothstep(0.18, 0.45, slope));
  float beach = (1.0 - smoothstep(bw * 0.45, bw, cd * hexW)) * lowFlat
    * smoothstep(1.0, 2.5, bw / px);
  // Yar: kıyı eğiminin tersi denize bakar; ışığın yatay yönüyle iç çarpım.
  vec2 gc = gfxCoastGrad(L.world, max(uTerrTexel.x, px * 1.5));
  float gl = length(gc);
  float face = gl > 1e-6 ? dot(-gc / gl, normalize(L.Ldir.xy)) : 0.0;
  float yw = uVicCoast.z * hexW;
  float lip = (1.0 - smoothstep(yw * 0.25, yw, cd * hexW)) * smoothstep(0.8, 2.0, yw / px);
  return vec2(beach, face * lip);
}

/**
 * Periyodik gradyan gürültüsü, analitik türevle: (değer ~±0.7, d/dx, d/dy
 * dünya birimi başına). Değer gürültüsü sırt katlamasında kafes eksenine
 * hizalı basamak bırakıyordu; gradyan gürültüsünün sıfır kümesi kıvrımlıdır.
 * Kafes gfxNoise gibi dünya enini tam böler: sarmal dikişinde sırt kopmaz.
 */
vec3 vicNoiseD(vec2 world, float cellWorld, float salt) {
  float nc = max(1.0, floor(uFieldSpan.x / cellWorld + 0.5));
  float cw = uFieldSpan.x / nc;
  vec2 p = (gfxWrap(world) - uFieldOrigin) / cw;
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float x0 = mod(i.x, nc);
  float x1 = mod(i.x + 1.0, nc);
  uint s = uint(salt);
  float y0 = i.y + 4096.0;
  float ha = float(gfxHashU(uvec3(uint(x0), uint(y0), s)) & 1023u) * (6.2831853 / 1024.0);
  float hb = float(gfxHashU(uvec3(uint(x1), uint(y0), s)) & 1023u) * (6.2831853 / 1024.0);
  float hc = float(gfxHashU(uvec3(uint(x0), uint(y0 + 1.0), s)) & 1023u) * (6.2831853 / 1024.0);
  float hd = float(gfxHashU(uvec3(uint(x1), uint(y0 + 1.0), s)) & 1023u) * (6.2831853 / 1024.0);
  vec2 ga = vec2(cos(ha), sin(ha));
  vec2 gb = vec2(cos(hb), sin(hb));
  vec2 gc = vec2(cos(hc), sin(hc));
  vec2 gd = vec2(cos(hd), sin(hd));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  float k4 = va - vb - vc + vd;
  float v = va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k4;
  vec2 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
         + du * (u.yx * k4 + vec2(vb - va, vc - va));
  return vec3(v, d / cw);
}

/**
 * DAĞ AYRINTISI (2026-11-29, Kerem: konseptin "aşırı gerçekçi" haritası).
 * Pişmiş yükseklik hex başına 8 teksel ve Gauss süzmeli: dağ yakında ışıkta
 * yumuşak bulut lekesi gibi okunuyordu. Gerçek gölgeli kabartmayı (Imhof,
 * SRTM) okutan şey keskin sırt çizgisi ve aralarındaki vadi dizisidir; burada
 * piksel başına sırt katlamalı (ridged multifractal) gradyan gürültüsü kurulur
 * ve yalnız EĞİME eklenir (yükseklik dokusu, kar/kaya kapsaması değişmez).
 *   - Alan iki düşük frekanslı gürültüyle bükülür: sırtlar düz kafes değil,
 *     kıvrılan dağ omurgası gibi akar.
 *   - Her oktav bir öncekinin sırtında güçlü, vadisinde zayıftır: ayrıntı
 *     tepeye toplanır, vadi tabanı düz kalır.
 *   - Katlama |n| yumuşatılmış mutlak değerle (bir piksellik eğim payı):
 *     sırt keskin ama ekran pikselinden ince değil.
 *   - Oktav ekranda 2-6 pikselin altına inince söner (uzakta karıncalanma
 *     yerine ton). Uzak zoomda yalnız en kaba oktav kalır.
 * Dönüş: yükseklik birimi / dünya birimi; çağıran kapıyla çarpar.
 */
vec2 vicRidgeGrad(vec2 world, float px) {
  float hexW = uHexSize * 1.7320508;
  float cw = hexW * uVicRelief2.x;
  float wr = hexW * uVicRelief2.z;
  // Bükülme: iki kaba gürültü; değer x/y ayrı tuzla (ikisi aynı olsa kayma çapraz bir çizgiye düşer).
  vec2 wq = world + (vec2(gfxNoise(world, hexW * 2.6, 401.0), gfxNoise(world, hexW * 2.6, 402.0)) - 0.5) * wr
                  + (vec2(gfxNoise(world, hexW * 0.9, 403.0), gfxNoise(world, hexW * 0.9, 404.0)) - 0.5) * wr * 0.35;
  vec2 g = vec2(0.0);
  float a = 1.0;
  float wgt = 1.0;
  for (int o = 0; o < 4; o++) {
    float fade = gfxScreenFade(cw);
    if (fade <= 0.0) break;
    vec3 n = vicNoiseD(wq, cw, 411.0 + float(o) * 19.0);
    float e = max(0.06, length(n.yz) * px * 1.2);
    float an = sqrt(n.x * n.x + e * e);
    float r = 1.0 - an;                       // sırtta ~1, vadide ~0.3
    vec2 dr = -(n.x / an) * n.yz;
    // Kare: sırt sivri, yamaç içbükey (aşınmış dağın profili).
    g += 2.0 * r * dr * a * fade * wgt;
    wgt = clamp(r * r * 1.5, 0.15, 1.0);
    cw *= 0.5;
    a *= 0.45;
  }
  return g * uVicRelief.x;
}

/**
 * AŞINMA OLUKLARI: sırt ayrıntısının üstüne, YEREL eğime (taban + sırt)
 * hizalı fazör olukları (gfxGully). Yön sırtın kendi yamacından geldiği için
 * oluk mahmuzun iki yanından ayrı ayrı iner: dendritik vadi ağı. Yalnız
 * sırtlı gürültü izotropik "buruşuk kâğıt" okunuyordu; gerçek dağın yamacı
 * aşağı akan çizgilerden oluşur. Oluk eğimsiz zeminde açılmaz.
 */
vec2 vicGullyGrad(vec2 world, vec2 base, float amp) {
  float hexW = uHexSize * 1.7320508;
  vec2 acc = base;
  vec2 g = vec2(0.0);
  float wave = hexW * 0.62;
  float a = amp;
  float px = gfxPx();
  for (int o = 0; o < 3; o++) {
    float fade = gfxScreenFade(wave * 0.5);
    if (fade <= 0.0) break;
    float bl = length(acc);
    vec2 dir = acc / max(bl, 1e-6);
    vec3 gg = gfxGully(world, dir, wave * 1.1, wave, 571.0 + float(o) * 13.0);
    float e = max(0.10, length(gg.yz) * px * 1.5);
    float s = gg.x * inversesqrt(gg.x * gg.x + e * e);
    vec2 d = -s * gg.yz * a * fade * smoothstep(0.0004, 0.003, bl);
    g += d;
    acc += d;
    wave *= 0.5;
    a *= 0.5;
  }
  return g;
}

/** Yumuşak omuz: k0'a dek doğrusal, üstü tanh ile 1'e yaklaşır (eğim süreklidir). */
float vicShoulder(float x, float k0) {
  if (x <= k0) return x;
  float r = 1.0 - k0;
  return k0 + r * tanh((x - k0) / r);
}

/** Arazi kapısından ayrıntı payı: dağ 1, tepe y, ova z (yayla kapısı T.b'den sürekli). */
float vicReliefGate(vec4 T) {
  float hill = smoothstep(0.12, 0.50, T.b);
  float mount = smoothstep(0.55, 0.92, T.b);
  float gate = uVicRelief.z + (uVicRelief.y - uVicRelief.z) * hill + (1.0 - uVicRelief.y) * mount;
  // Kıyıya doğru kara denize iner: kıyı rampasında sırt yok.
  return gate * smoothstep(0.0, 0.6, T.a);
}

/**
 * KÂĞIT DOKUSU: çok hafif kanvas greni. Dünyaya çivili (kaydırınca kaymaz)
 * ama ekranda hep aynı incelikte: iki komşu zoom kademesinin deseni log2
 * zoomun kesiriyle karışır, kademe dönüşünde aynı tuzla buluşur (sıçrama yok).
 */
float vicPaper(vec2 world) {
  float lz = log2(max(uZoom, 1e-3));
  float lv = floor(lz);
  float t = lz - lv;
  float c0 = 3.2 / exp2(lv);
  float c1 = c0 * 0.5;
  float s0 = 600.0 + (lv + 20.0) * 3.0;
  float a = gfxNoise(world, c0, s0) * 0.6 + gfxNoise(world, c0 * 3.1, s0 + 1.0) * 0.4;
  float b = gfxNoise(world, c1, s0 + 3.0) * 0.6 + gfxNoise(world, c1 * 3.1, s0 + 4.0) * 0.4;
  return mix(a, b, t) - 0.5;
}

vec3 gfxLand(GfxLand L) {
  vec4 T = gfxTerrain(L.world);
  float emerge = smoothstep(uVicZoom.x, uVicZoom.y, uZoom);
  float near = smoothstep(uVicZoom.z, uVicZoom.w, uZoom);
  float hexW = uHexSize * 1.7320508;
  bool pol = uVicMode < 0.5;

  vec2 g = gfxHeightGradMS(L.world, L.px);
  float slope = length(g) * hexW;           // yükseklik birimi / hex
  // Siyasi kipte oluk kısık (ülke rengi üstünde çizik gibi baskın kalıyordu)
  // ve zoom solgununa bağlı; arazi kipinde orta zoomda da açık.
  float texT = uVicMode > 0.5 && uVicMode < 1.5 ? smoothstep(0.25, 0.80, uZoom) : emerge;
  g += gfxErosionGrad(L.world, g, T.b, uVicDetail.w * (pol ? emerge * 0.65 : texT));
  // Oluklu eğim: kar oluk duvarından dökülür, kaya orada çıkar (yakında
  // sırt-vadi dalı okunur; uzakta oluk sönük, taban eğimine eşit).
  float slopeE = length(g) * hexW;
  // Sırt ayrıntısı yalnız IŞIĞA girer: kar/kaya kapsaması pişmiş eğimden
  // kalır (ayrıntının her yamacı kayaya dönseydi dağ baştan sona gri olurdu).
  float rGate = vicReliefGate(T) * L.damp * (uVicMode > 1.5 ? 0.0 : 1.0);
  vec2 gR = vec2(0.0);
  if (rGate > 0.002 && uVicRelief.x > 0.0) {
    gR = vicRidgeGrad(L.world, L.px) * rGate;
    // Uzak zoomda oluk birkaç pikselin altında: ışığa katkısı yok, maliyeti
    // (oktav başına dokuz hücre) uzak karenin bütçesini yiyordu.
    if (uZoom > 0.42 && uVicRelief.w > 0.0) gR += vicGullyGrad(L.world, g + gR, uVicRelief.w) * rGate * smoothstep(0.42, 0.6, uZoom);
  }
  gfxReliefDetail = gR;
  vec3 NR = normalize(vec3(-gR * uHeightScale, 1.0));
  // Eğim karartması: ışığa yan duran dik yamaç da bir tık koyu (Lambert'in
  // kosinüsü). Doğrusal tepe gölgesi ışığa dik sırtı düz gösteriyordu.
  float steepD = 1.0 - uVicRelief2.y * (1.0 - NR.z);

  // ---- biyom ağırlıkları ----
  GfxBiome b = gfxBiomeAt(L.world);
  float w[12];
  w[0] = b.forest; w[1] = b.jungle; w[2] = b.grass; w[3] = b.steppe;
  w[4] = b.desert; w[5] = b.tundra; w[6] = 0.0; w[7] = b.rock;
  w[8] = b.marsh; w[9] = b.beach; w[10] = 0.0; w[11] = 0.0;

  // Kar: dağ karı sırtı tutar, dik yamaçtan dökülür; kutup buzu düz örtü.
  // Eşik biyomun kar ağırlığı üzerinden: SNOW_PEAK hexi 0.82, soğuk dağ en
  // çok 0.30 taşır — örtü zirve hexlerinin payına oturur (~%4.8 kara).
  float alpine = b.snow * T.b;
  float polar = b.snow * (1.0 - T.b);
  float ridge = T.r - T.g;
  // Güneşe bakan yüz karı erken bırakır: oluk duvarlarının biri karlı biri
  // kayalı kalır, kar sınırı oluk boyunca parmaklanır (düz kenarlı "diş macunu" yok).
  float facing = clamp(dot(-g * uHeightScale, L.Ldir.xy) / L.Ldir.z, -1.5, 1.5);
  float sn = alpine + ridge * uVicSnow.z - slopeE * uVicSnow.w - facing * 0.16
    + (gfxFbm(L.world, 26.0, 3, 17.0) - 0.5) * 0.30;
  float snowCov = smoothstep(uVicSnow.x - uVicSnow.y, uVicSnow.x + uVicSnow.y, sn);
  // Kutup buzu düz örtü ama kenarı yumuşak bir elips olmasın: gürültüyle kırılır.
  float polarN = polar + (gfxFbm(L.world, 60.0, 4, 29.0) - 0.5) * 0.45;
  snowCov = max(snowCov, smoothstep(0.34, 0.52, polarN));
  // Kaya: dik yamaçta bitki tutunmaz (yalnız yaylada; ova kıyı rampası değil).
  float steep = smoothstep(uVicRock.x, uVicRock.y, slopeE) * smoothstep(0.1, 0.5, T.b);
  float rockAdd = steep * uVicRock.z;

  float sum = 0.0;
  for (int k = 0; k < 12; k++) sum += w[k];
  float inv = 1.0 / max(sum, 1e-4);
  for (int k = 0; k < 12; k++) w[k] *= inv * (1.0 - snowCov) * (1.0 - rockAdd);
  w[VK_ROCK] += rockAdd * (1.0 - snowCov);
  w[VK_SNOW] = snowCov;

  // Tarla ve kasaba YALNIZ arazi kipinde, ekilebilir ovada, nüfuslu
  // province'te. Siyasi ve veri kipinde parsel ve sokak deseni ülke renginin
  // üstünde bloklu yorgan ve waffle ızgara gibi okunuyordu (2026-11-16,
  // Kerem'e gösterilen kusur 1-2): bir hex onlarca kilometre, tarla ölçeği
  // orada sahte ayrıntıdır. O kiplerde harita temiz gölgeli rölyeftir.
  bool terr = uVicMode > 0.5 && uVicMode < 1.5;
  vec3 surround = vec3(0.0);
  if (terr) {
    float town;
    vec4 dev = vicDev(L, town);
    float flatG = 1.0 - smoothstep(0.10, 0.26, slope);
    float arable = w[VK_GRASS] + w[VK_STEPPE] * 0.8 + w[VK_FOREST] * 0.30 + w[VK_JUNGLE] * 0.12 + w[VK_MARSH] * 0.2;
    float patchN = gfxFbm(L.world, 75.0, 3, 23.0);
    float farm = smoothstep(uVicFarm.y - 0.12, uVicFarm.y + 0.12, patchN * 0.55 + dev.r * 0.75) * flatG;
    farm = clamp(farm * uVicFarm.x, 0.0, 1.0);
    float fieldW = arable * farm;
    float k1 = 1.0 - farm;
    w[VK_GRASS] *= k1; w[VK_STEPPE] *= 1.0 - farm * 0.8; w[VK_FOREST] *= 1.0 - farm * 0.30;
    w[VK_JUNGLE] *= 1.0 - farm * 0.12; w[VK_MARSH] *= 1.0 - farm * 0.2;
    w[VK_FIELDS] = fieldW;
    // Kasaba yalnız yakında: uzakta province merkezleri benek benek okunuyordu.
    town *= (1.0 - snowCov) * flatG * smoothstep(1.2, 1.9, uZoom);
    // Kasabanın zemini için çevre rengi, kasaba payı binmeden ÖNCE: merkezde
    // diğer ağırlıklar sıfıra iner ve sonradan çıkarmak sıfıra bölüyordu (siyah iz).
    float sw = 0.0;
    for (int k = 0; k < 11; k++) { surround += VIC_PAL[k] * w[k]; sw += w[k]; }
    surround /= max(sw, 1e-3);
    for (int k = 0; k < 11; k++) w[k] *= 1.0 - town;
    w[VK_URBAN] = town;
  }

  if (uVicDebug > 0.5 && uVicDebug < 4.5) {
    float v = uVicDebug < 1.5 ? snowCov : (uVicDebug < 2.5 ? w[VK_ROCK] : (uVicDebug < 3.5 ? w[VK_FIELDS] : w[VK_URBAN]));
    return mix(vec3(0.25), vec3(1.0, 0.95, 0.2), step(0.5, v)) * (0.8 + 0.2 * v);
  }

  // ---- en güçlü iki biyom ----
  int i1 = 0;
  int i2 = 1;
  float w1 = -1.0;
  float w2 = -1.0;
  float w3 = 0.0;
  vec3 palSmooth = vec3(0.0);
  float wt = 0.0;
  for (int k = 0; k < 12; k++) {
    float v = w[k];
    palSmooth += VIC_PAL[k] * v;
    wt += v;
    if (v > w1) { w3 = max(w2, 0.0); w2 = w1; i2 = i1; w1 = v; i1 = k; }
    else if (v > w2) { w3 = max(w2, 0.0); w2 = v; i2 = k; }
    else if (v > w3) w3 = v;
  }
  palSmooth /= max(wt, 1e-4);
  // Üçüncünün payı düşülür: sıralama yer değiştirdiğinde sıçrama olmasın.
  float a1 = max(w1 - w3, 0.0);
  float a2 = max(w2 - w3, 0.0);

  if (!terr) {
    // Siyasi ve veri kipinde doku örneklenmez: ayrıntı dokusunun eğimi ülke
    // renginde sürtme izi ve küf beneği bırakıyordu. Işık yalnız gerçek
    // yükseklikten (+ yakında oluk): gölgeli rölyef haritası.
    vec3 N = normalize(vec3(-(g + gR) * uHeightScale, 1.0));
    if (uVicMode > 1.5) {
      // Veri kipi: seçim yüzeyi; yalnız kısık kabartma.
      float hd = gfxHillshade(N, L.Ldir, uVicLight.y, 0.92, 1.08);
      return L.base * mix(1.0, hd, L.damp);
    }
    // SİYASİ: ton ve doygunluk ülkenin, parlaklık arazinin (sınırlı).
    float k = mix(uVicLight.y, uVicLight.x, emerge);
    float hill = gfxHillshade(N, L.Ldir, k, mix(uVicFar.x, uVicLight.z, emerge), mix(uVicFar.y, uVicLight.w, emerge));
    float subL = gfxLuma(palSmooth);
    // Biyom parlaklığı TERRAIN_SHADE × 0.22'nin sürekli karşılığı (orman bir tık
    // koyu, çöl bir tık açık).
    float bl = 1.0 + (subL / 0.54 - 1.0) * uVicWash.x * mix(0.6, 1.0, emerge);
    // Sırt bir tık açık, vadi bir tık koyu (pişmiş ayrıntı − taban): dağ
    // hamur gibi değil oyulmuş kaya gibi okunur. Yalnız yaylada.
    float cav = clamp(ridge * 0.9, -0.06, 0.06) * smoothstep(0.05, 0.5, T.b) * emerge;
    // Vadide ve dağ eteğinde gök kapanır; kıyıdaki kara çevresinden yüksek
    // okunur (bkz. gfxOcclusion). Ovada etkisizdir: orada uydurma leke yok.
    // Dağ eteğindeki ova yalnız üçte bir payla: geniş halka dağı görür ve
    // eteğin bir hex boyu ovasını kirli bir kuşakla koyultuyordu.
    float occ = gfxOcclusion(L.world, T.r, L.px) * mix(0.35, 1.0, smoothstep(0.05, 0.4, T.b));
    float ao = clamp(1.0 - occ * uVicDepth.x, 0.70, 1.10);
    // Yükseklik tonu: kıyı ovası bir tık koyu, yayla bir tık açık. Dümdüz bir
    // ülke dolgusu kıtanın biçimini taşımıyordu; bu, gerçek yükseklikten gelen
    // en geniş ölçekli ipucu (uzak zoomda da okunur).
    float hyp = 1.0 + (T.g - 0.25) * uVicDepth.y;
    vec2 coast = vicCoast(L, T, slope);
    if (uVicDebug > 4.5) return vec3(coast.x, 0.5 + coast.y * 0.5, clamp(T.a, 0.0, 1.0));
    float lipL = 1.0 + coast.y * uVicCoast.w;
    float m = clamp(hill * steepD * bl * (1.0 + cav) * ao * hyp * lipL, uVicWash.y, uVicWash.z);
    // Biyom rengi ülke renginin ÇARPANI olarak (doygunluğu normalize): orman
    // ülke rengini bir tık yeşile ve koyuya, çöl sıcağa ve açığa, bozkır
    // sarıya çeker. Ton ülkenin kalır, komşular ayrılır; ova artık tek kova
    // dolgusu değil, iklimin kendisini taşır (gürültü değil, biyom verisi).
    // Doygunluk korunur, yalnız ton döner: soluk bir ülke (açık mavi) çölde
    // çarpanla griye düşüp kimliğini yitiriyordu.
    vec3 tint = palSmooth / max(subL, 1e-3);
    vec3 nat = L.base * mix(vec3(1.0), tint, uVicDepth.z * mix(0.6, 1.0, emerge) * L.damp);
    vec3 c0 = L.base - vec3(gfxLuma(L.base));
    vec3 c1 = nat - vec3(gfxLuma(nat));
    nat = vec3(gfxLuma(nat)) + c1 * clamp(length(c0) / max(length(c1), 1e-4), 0.85, 1.35);
    // Açık ülke rengi (soluk yeşil, buz mavisi) ışığa pay bırakmalı: parlaklık
    // 0.8'de ışık yamacı tavana çarpıp düz beyaz plato oluyor, kabartmayı
    // yalnız gölge lekeleri anlatıyordu. Açık taban bir tık iner ve çıkış
    // yumuşak omuzla tavana yaklaşır (sırt parlar ama patlamaz).
    float lb = gfxLuma(L.base);
    lb -= uVicTone.x * smoothstep(0.45, 0.95, lb) * (lb - 0.45);
    float lum = vicShoulder(lb * mix(1.0, m, L.damp), uVicTone.y);
    vec3 col = gfxWithLuma(nat, lum);
    // Kaya: dağın taşı ülke renginin altından görünür. Doygunluk düşer, ton
    // sıcak griye kayar; ülke rengi tül gibi kalır (Vic3: dağ yine dağdır).
    float rockW = clamp(w[VK_ROCK], 0.0, 1.0) * uVicPeak.x * L.damp;
    vec3 rockC = mix(vec3(lum), col, 1.0 - uVicPeak.z) * vec3(1.035, 1.0, 0.95);
    col = mix(col, gfxWithLuma(rockC, lum * 1.06), rockW);
    // Kalıcı kar (zirve ve kutup buzu): beyaza yakın, ülke tonu hafifçe
    // duyulur; biçimini kendi gölgesi anlatır (karda aralık dar, gölge soğuk).
    float snowW = snowCov * uVicPeak.y * L.damp;
    if (snowW > 0.0) {
      // Karda ayrıntının yarısı: beyazın tavanı alçak, sırt ayrıntısı tam
      // payla karı koyu kıymık beneğine çeviriyordu.
      vec3 Ns = normalize(vec3(-(g + gR * 0.45) * uHeightScale, 1.0));
      float sh = gfxHillshade(Ns, L.Ldir, k * 0.6, 0.68, 1.10) * clamp(ao, 0.8, 1.05);
      vec3 sc = vec3(uVicPeak.w * sh) * vec3(0.97, 0.99, 1.03);
      sc = mix(sc, gfxWithLuma(L.base, gfxLuma(sc)), 0.20);
      col = mix(col, sc, snowW);
    }
    // Kumsal: ülke tonunda açık, sıcak bir şerit (kıyı çizgisinin hemen içi).
    vec3 sand = gfxWithLuma(mix(vec3(0.86, 0.78, 0.58), L.base, 0.35), max(lum * 1.30, 0.34));
    col = mix(col, sand, coast.x * uVicCoast.y * L.damp);
    return col * mix(vec3(1.0), vicLightTint(hill * lipL, uVicDepth.w), L.damp);
  }

  // ---- ARAZİ / COĞRAFYA: siyasetsiz alt katman, iklim renkleriyle ----
  vec2 o = L.wp - uFieldOrigin;
  float macro = near * 2.5;
  float coarseW = mix(1.0, 0.3, near);
  VicS s1 = vicSample(i1, o, L.px, macro, coarseW);
  VicS s2 = vicSample(i2, o, L.px, macro, coarseW);
  float tLin = a2 / max(a1 + a2, 1e-5);
  // Yükseklikle karışım: ağaç tacı çayırın üstünden, kaya karın altından.
  float hk = 0.55;
  float e1 = a1 + s1.h * hk;
  float e2 = a2 + s2.h * hk;
  float mm = max(e1, e2) - 0.10;
  float b1 = max(e1 - mm, 0.0);
  float b2 = max(e2 - mm, 0.0);
  float tHb = b2 / max(b1 + b2, 1e-5);
  // Arazi kipinde doku daha erken açılır (siyasetsiz yüzeyde kâğıt düzlüğü
  // aranmaz; mip ortalaması uzakta zaten tona iner).
  float t = mix(tLin, tHb, texT);
  vec2 gd = mix(s1.g, s2.g, t);

  // ---- ışık: arazi normali + doku eğimi, ortalamayı koruyan gölge ----
  vec2 S = (g + gR) * uHeightScale + gd * uVicDetail.z * texT;
  vec3 N = normalize(vec3(-S, 1.0));
  float kT = mix(uVicLightT.y, uVicLightT.x, texT);
  // Kar zaten beyaza yakın: ışık tarafı tavana çarpıp plastik parlıyordu.
  // Karda üst sınır alçak, gölge tarafı derin (beyaz kalır, biçimi gölge anlatır).
  float hiT = mix(mix(1.16, uVicLightT.w, texT), 1.06, snowCov);
  float loT = mix(mix(0.86, uVicLightT.z, texT), 0.66, snowCov);
  float hT = gfxHillshade(N, L.Ldir, kT, loT, hiT);
  vec3 c1 = vicLayerColor(i1, s1, uVicDetail.y, surround);
  vec3 c2 = vicLayerColor(i2, s2, uVicDetail.y, surround);
  vec3 sub = mix(palSmooth, mix(c1, c2, t), texT);
  // Sırt/vadi tonu: pişmiş ayrıntı yüksekliği (h − taban) ortalaması ~0 bir
  // alan; sırt bir tık açık, vadi bir tık koyu. Çarpan değil sınırlı toplam
  // bir pay: orta zoomda kabartma yumuşak hamur gibi okunmasın.
  float cav = clamp(ridge * 0.9, -0.07, 0.07) * smoothstep(0.05, 0.5, T.b);
  float ao = clamp(1.0 - gfxOcclusion(L.world, T.r, L.px) * mix(0.35, 1.0, smoothstep(0.05, 0.4, T.b))
    * uVicDepth.x, 0.70, 1.10);
  vec2 coast = vicCoast(L, T, slope);
  float lipL = 1.0 + coast.y * uVicCoast.w;
  // Arazi kipinde kumsal biyomdan gelir (kumsal hexi); kıyı şeridi yalnız ışık.
  vec3 col = sub * mix(1.0, hT * steepD * (1.0 + cav) * ao * lipL, L.damp);
  col *= mix(vec3(1.0), vicLightTint(hT * lipL, uVicDepth.w), L.damp);
  // Karın gölgesi soğuk: düz gri gölge karı plastik gösteriyordu.
  float shadeAmt = clamp((1.0 - hT) * 2.5, 0.0, 1.0);
  return mix(col, col * vec3(0.90, 0.96, 1.08), snowCov * shadeAmt);
}

/**
 * Pikselin en yakın ÜLKE sınırına (x) ve kıyıya (y) uzaklığı, dünya birimi.
 * Hücrenin yumuşak sınır parçaları (fillCells'in tablosu) taranır; iki yanı
 * aynı renkte olan parça province sınırıdır, sayılmaz.
 */
vec2 vicBorderDist(GfxLand L) {
  vec2 dd = vec2(1e9);
  if (uSegOn < 0.5) return dd;
  vec4 head = texelFetch(uSegHead, ivec2(L.cell), 0);
  int n = int(head.y + 0.5);
  int start = int(head.x + 0.5);
  vec2 center = vec2((L.raw.x + 0.5 * mod(L.raw.y, 2.0)) * SQ3 * uHexSize, L.raw.y * 1.5 * uHexSize);
  vec2 p = L.world - center;
  for (int i = 0; i < ${GL_MAX_PER_TILE}; i++) {
    if (i >= n) break;
    int k = (start + i) * 2;
    vec4 inf = texelFetch(uSegData, ivec2((k + 1) % uSegW, (k + 1) / uSegW), 0);
    vec2 ca = cellOf(inf.x);
    vec2 cb = cellOf(inf.y);
    bool seaA = texelFetch(uHex, ivec2(ca), 0).r >= 0.5;
    bool seaB = texelFetch(uHex, ivec2(cb), 0).r >= 0.5;
    bool coast = seaA != seaB;
    if (!coast && (seaA || distance(texelFetch(uOwner, ivec2(ca), 0).rgb, texelFetch(uOwner, ivec2(cb), 0).rgb) < 0.004)) continue;
    vec4 seg = texelFetch(uSegData, ivec2(k % uSegW, k / uSegW), 0);
    vec2 e = seg.zw - seg.xy;
    vec2 ap = p - seg.xy;
    float d = length(ap - e * clamp(dot(ap, e) / max(dot(e, e), 1e-6), 0.0, 1.0));
    if (coast) dd.y = min(dd.y, d);
    else dd.x = min(dd.x, d);
  }
  return dd;
}

/** Şerit payı: sınırda tam, içe doğru hafif sönüm, W pikselde keskin kenar (yarım piksel AA). */
float vicStrip(float dpx, float W) {
  return (1.0 - smoothstep(W - 0.6, W + 0.6, dpx)) * mix(1.0, 0.65, clamp(dpx / W, 0.0, 1.0));
}

/**
 * Ülke kenarı: önce klasik kenar gölgesi (kesilmiş kâğıt koyuluğu), sonra
 * sınırın hemen içinde ülkenin DOYGUN renginde birkaç piksellik baskı şeridi.
 * Düz dolgu ile sınır çizgisi arasında geçiş yoktu; harita "kova dolgusu"
 * gibi duruyordu. Şeridin parlaklığı yerin ışığından gelir: dağdan geçerken
 * rölyef kesilmez. Ekran pikselinde sabit, kenarı keskin (Kerem geniş yumuşak
 * sınır bandını reddetti). Kıyıda payı düşük: şerit ülkeler arası sınırın imzası.
 */
vec3 gfxBand(GfxLand L, vec3 col, float bd) {
  col = mix(col, col * 0.52, 0.24 * clamp(1.0 - bd, 0.0, 1.0));
  if (uVicMode > 0.5 || uVicFringe.y <= 0.0) return col;
  float W = uVicFringe.x;
  float dF = bd * VIC_REACH;
  // Alan (önyargısı yukarı, ~yarım teksel) şeridin çok dışındaysa döngü yok.
  if (dF * uZoom > W + 1.0 + 8.0 * uZoom) return col;
  vec2 dd = vicBorderDist(L);
  // Tablodan kaçan parça (uzak zoomda şerit hex payını aşınca): alanın
  // gördüğü çizgi bulunan kıyı da değilse kaçan ülke sınırıdır.
  float coastW = gfxCoastDist(L.world) * uHexSize * 1.7320508;
  float dB = dd.x;
  if (dd.y > dF + 3.0 && coastW > dF + max(5.0, 3.0 / uZoom)) dB = min(dB, dF);
  float f = max(vicStrip(dB * uZoom, W), vicStrip(dd.y * uZoom, W) * uVicFringe.w);
  if (f <= 0.0) return col;
  float l = gfxLuma(L.base);
  vec3 sat = clamp(vec3(l) + (L.base - vec3(l)) * uVicFringe.z, 0.0, 1.0);
  vec3 fc = gfxWithLuma(sat, gfxLuma(col) * 0.86);
  return mix(col, fc, f * uVicFringe.y);
}

// Veri kiplerinde klasik derece korunur: seçim yüzeyi bugünkü gibi okunsun
// (parlaklığı klasikle aynı kalır). Diğer kiplerde eğri yok: S eğrisi koyu
// siyasi paleti bir kez daha karartıyordu.
vec3 gfxPost(GfxLand L, vec3 col) {
  if (uVicMode > 1.5) return gfxClassicGrade(col);
  return uVicRelief2.w > 0.0 ? col * (1.0 + vicPaper(L.world) * uVicRelief2.w) : col;
}
`;

const TUNE = {
  // Dünya enine sığan döşeme sayısı (tam sayı: sarmal dikişsiz). 40 → ince
  // döşeme 4 hex; 12 → kaba 13 hex.
  tilesFine: 40,
  tilesCoarse: 12,
  // Siyasi ışık: yakın kazanç, uzak kazanç, alt/üst sınır.
  // 2026-10-14 (Kerem: "paintten çizilmiş gibi"): ülke rengi düz kova dolgusu
  // gibi okunuyordu; kabartma ve aralık açıldı (0.75 / 0.82..1.20 →
  // 1.5 / 0.64..1.42). Ton ve doygunluk yine ülkenin: komşular ayrışır,
  // suluboya yok — yalnız parlaklık araziden.
  // 2026-11-16: siyasi kipte doku kalktı; ışığı yalnız yükseklik taşır.
  // Kazanç bir tık indi, aralık açıldı ve uzak kazanç yükseldi (1.3 / 1.0 /
  // 0.56..1.46): sırt ve vadi gölgeli rölyef haritası gibi keskin okunur.
  reliefNear: 1.3,
  reliefFar: 1.0,
  lightLo: 0.56,
  lightHi: 1.46,
  // Arazi kipi ışığı.
  reliefT: 1.15,
  reliefTFar: 0.7,
  lightTLo: 0.72,
  lightTHi: 1.30,
  // Arazi kipinde doku payı ve doku eğimi; yakın zoom oluk genliği (her kip).
  texTerr: 0.85,
  bump: 3.0,
  erosion: 0.03,
  // Siyasi tül: biyom parlaklık payı, toplam çarpan sınırları. (Karın yalnız
  // parlaklık açması 2026-11-23'te kar örtüsüne döndü: snowWash/snowLum.)
  biomeLum: 0.42,
  modLo: 0.55,
  modHi: 1.50,
  // Kar eşiği/yumuşaklığı, sırt payı, eğim payı.
  snowAt: 0.48,
  snowSoft: 0.07,
  snowRidge: 4.5,
  snowSlope: 0.45,
  // Kaya: eğim başı/sonu (yükseklik / hex), azami pay.
  rockS0: 0.28,
  rockS1: 0.62,
  rockAmt: 0.55,
  // Tarla payı, yama eşiği; kasaba yarıçapı (hex) ve büyüklükle büyüme.
  farm: 1.0,
  farmAt: 0.76,
  townR: 0.12,
  townGrow: 0.42,
  // Zoom solgunu: arazi 0.3 → 1.0 belirir (eskiden 0.45 → 1.6: orta zoomda
  // arazi hiç görünmüyordu), yakın ayrıntı 1.4 → 3.0.
  // Uzak zoomun (z0 altı) siyasi ışık sınırları; yakına zoom solgunuyla
  // lightLo/lightHi'ye açılır. 0.93..1.10 uzak haritayı dümdüz bırakıyordu
  // (sıradağ seçilmiyordu); 0.80..1.18 + uzak kazanç 1.0 rölyefi okutur,
  // 2x büyütmede benek yok (2026-11-18 ölçümü, sheet-farz).
  // 2026-11-23: oyunun en çok oynandığı 0.4 zoomda solgun ancak %6 açıktı,
  // orada harita uzak zoomun düz ışığında kalıyordu; solgun 0.2'de başlar ve
  // uzak aralık bir tık açıldı (2x büyütmede yine benek yok).
  farLo: 0.76,
  farHi: 1.22,
  z0: 0.2,
  z1: 0.9,
  zn0: 1.4,
  zn1: 3.0,
  // Ülke sınırı baskı şeridi: genişlik (CSS px), güç, doygunluk, kıyıdaki payı.
  fringePx: 4.5,
  fringe: 0.9,
  fringeSat: 1.9,
  fringeCoast: 0.35,
  // DERİNLİK (2026-11-23, Kerem: "haritamız fazla düz ve paint gibi"). Siyasi
  // dolgu gölgeli rölyefe rağmen kova dolgusu okunuyordu: ova tek renk, dağ
  // yalnız bir tık koyu ülke rengi, kıyı düz kesik. Hepsi gerçek veriden:
  // ortam kapanması (yükseklik − çevresi; birim başına parlaklık), yükseklik
  // tonu (taban yüksekliği başına), biyom renginin ülke rengine çarpan payı,
  // ışık/gölge sıcaklığı.
  ao: 2.0,
  hypso: 0.32,
  // 0.32'de açık mavi bir ülke ormanda camgöbeğine dönüyor, yeşil komşusuna
  // yaklaşıyordu: ton yalnız bir tık döner, kimlik ülkenin kalır.
  biomeTint: 0.20,
  lightWarm: 1.3,
  // Siyasi dağ: kaya örtüsü, kar örtüsü, kayada doygunluk kaybı, kar parlaklığı.
  // Dağ uzak zoomda da seçilir (And kıyısı, Alpler); ülke rengi tül olarak kalır.
  rockWash: 0.85,
  snowWash: 0.70,
  rockDesat: 0.65,
  snowLum: 0.84,
  // Kıyı: kumsal eni (hex) ve payı (siyasi), yalı yarı eni (hex) ve ışık payı.
  beachW: 0.075,
  beach: 0.50,
  lipW: 0.22,
  lip: 0.18,
  // GERÇEK KABARTMA (2026-11-29, Kerem: konseptin haritası "aşırı gerçekçi"):
  // piksel başına sırt katlamalı ayrıntı (vicRidgeGrad). Genlik yükseklik
  // birimi; dağ tam, tepe ridgeHill, ova ridgePlain payıyla. Hücre en kaba
  // oktavın boyu (hex), bükülme sırtların kıvrımı (hex). Eğim karartması
  // ayrıntının dik yamacını bir tık koyultur; kâğıt grenin ± payı.
  ridge: 0.065,  // 0.052 yumuşak kaldı, 0.10 kamuflaj lekesine dönüyordu (2026-11-29)
  ridgeHill: 0.45,
  ridgePlain: 0.05,
  gully: 0.012,
  ridgeCell: 1.6,
  ridgeWarp: 0.9,
  slopeDark: 0.12,
  paper: 0.035,
  // Açık ülke tabanının inişi ve parlaklık omzu (ışık yamacı patlamasın).
  lightDrop: 0.35,
  shoulder: 0.70,
  // Province sınırı: 1 düz ince mürekkep (konsept), 0 eski kesik kalem.
  provinceInk: 1,
  // Hata ayıklama görünümü: 1 kar, 2 kaya, 3 tarla, 4 kasaba, 5 kıyı
  // (siyasi kip; R kumsal, G yalı yarının ışığı, B kıyı uzaklığı).
  debug: 0,
};

let hostRenderer = null;
let means = new Float32Array(VIC_LAYERS.length).fill(0.5);

const MODE_POLITICAL = new Set(['political', 'cultures']);
const MODE_TERRAIN = new Set(['terrain', 'geography']);

function vicMode() {
  const m = hostRenderer?.mapMode;
  if (MODE_POLITICAL.has(m)) return 0;
  if (MODE_TERRAIN.has(m)) return 1;
  return 2;
}

/** Arazi gölgesi taşımayan sahte arazi: ownerTint'in TERRAIN_SHADE'i 1 olur. */
const FLAT = { id: 'VIC3_FLAT' };

function ownerIndex(tile, world) {
  if (tile.owner >= 0) return tile.owner;
  if (tile.fringeOf >= 0) return world.provinces?.[tile.fringeOf]?.owner ?? -1;
  return -1;
}

/**
 * Yerleşim boyu: province nüfusunun logaritması (dünya medyanına göre) +
 * şehir payı. Yalnız merkez hexe yazılır; shader komşudan uzaklıkla açar.
 */
function vicHexData(world) {
  const cols = world.cols;
  const rows = world.rows;
  const out = new Uint8Array(cols * rows * 4);
  const provinces = world.provinces ?? [];
  const per = [];
  const pops = [];
  for (const p of provinces) {
    const n = p.tileIdx?.length ?? 0;
    if (n && p.econ) {
      per.push(p.econ.population / n);
      pops.push(p.econ.population);
    }
  }
  per.sort((a, b) => a - b);
  pops.sort((a, b) => a - b);
  const median = per.length ? Math.max(1, per[per.length >> 1]) : 1;
  const popMed = pops.length ? Math.max(1, pops[pops.length >> 1]) : 1;
  const cityAt = new Map();
  for (const c of world.cities ?? []) {
    const t = c.tile;
    if (t) cityAt.set(t.row * cols + t.col, c);
  }
  for (const p of provinces) {
    const e = p.econ;
    const idx = p.tileIdx;
    if (!e || !idx?.length) continue;
    const dens = Math.log2(Math.max(1, e.population / idx.length) / median);
    // Tarla yoğunluğu: nüfus yoğunluğu (oktav), verim × kalkınma (tarla
    // binası 2026-10-15'te kalktı) ve kalkınma.
    const dev = Math.min(1, (e.development ?? 0) / DEVELOPMENT_MAX);
    const farmLv = Math.max(0, Math.min(1, (p.fertility ?? 1) * (e.development ?? 1) / 9));
    const farm = Math.max(0, Math.min(1, 0.42 + dens * 0.22 + farmLv * 0.35 + dev * 0.15));
    const g = Math.round(Math.max(0, Math.min(1, 0.5 + dens * 0.25)) * 255);
    const centre = p.center ? p.center.row * cols + p.center.col : -1;
    let size = 0;
    if (centre >= 0) {
      const city = cityAt.get(centre);
      const popOct = Math.log2(Math.max(1, e.population) / popMed);
      size = Math.max(0.15, Math.min(1, 0.35 + popOct * 0.18 + dev * 0.25 + (city ? 0.25 + (city.level ?? 1) * 0.05 : 0)));
    }
    for (const i of idx) {
      const o = i * 4;
      out[o] = Math.round(farm * 255);
      out[o + 1] = g;
      out[o + 2] = i === centre ? Math.round(size * 255) : 0;
      out[o + 3] = ((e.development ?? 1) >= 5 ? 64 : 0) + (i === centre ? 128 : 0);
    }
  }
  return out;
}

const VIC3 = registerGfxStyle({
  name: 'vic3',
  label: 'Victoria',
  id: 3,
  glsl: GLSL,
  tune: TUNE,
  textures: {
    uVicTex: {
      unit: 14,
      // TEXTURE_2D_ARRAY (WebGL2 sabiti; gl nesnesi burada yok).
      target: 0x8C1A,
      create(gl) {
        // Süre ölçülür (getGfxStyle('vic3').texBuildMs): üretim stil seçilince
        // bir kez, ortalama okuması GPU'yu bekler; takılma bütçesi görünür olsun.
        const t0 = performance.now();
        const r = buildVicTextures(gl, 14);
        means = r.means;
        VIC3.texBuildMs = +(performance.now() - t0).toFixed(1);
        return r.tex;
      },
    },
  },
  uniforms(t) {
    return {
      uVicMode: vicMode(),
      uVicMeanA: [means[0], means[1], means[2], means[3]],
      uVicMeanB: [means[4], means[5], means[6], means[7]],
      uVicMeanC: [means[8], means[9], means[10], means[11]],
      uVicTiles: [t.tilesFine, t.tilesCoarse],
      uVicLight: [t.reliefNear, t.reliefFar, t.lightLo, t.lightHi],
      uVicLightT: [t.reliefT, t.reliefTFar, t.lightTLo, t.lightTHi],
      uVicDetail: [0, t.texTerr, t.bump, t.erosion],
      uVicWash: [t.biomeLum, t.modLo, t.modHi],
      uVicSnow: [t.snowAt, t.snowSoft, t.snowRidge, t.snowSlope],
      uVicRock: [t.rockS0, t.rockS1, t.rockAmt, 0],
      uVicFarm: [t.farm, t.farmAt, t.townR, t.townGrow],
      uVicZoom: [t.z0, t.z1, t.zn0, t.zn1],
      uVicFar: [t.farLo, t.farHi],
      uVicFringe: [t.fringePx, t.fringe, t.fringeSat, t.fringeCoast],
      uVicDebug: t.debug,
      uVicDepth: [t.ao, t.hypso, t.biomeTint, t.lightWarm],
      uVicPeak: [t.rockWash, t.snowWash, t.rockDesat, t.snowLum],
      uVicCoast: [t.beachW, t.beach, t.lipW, t.lip],
      uVicRelief: [t.ridge, t.ridgeHill, t.ridgePlain, t.gully],
      uVicRelief2: [t.ridgeCell, t.slopeDark, t.ridgeWarp, t.paper],
      uVicTone: [t.lightDrop, t.shoulder],
    };
  },
  /**
   * Province sınırı düz ince mürekkep (konsept): kesik çizgi gölgeli
   * kabartmanın ince sırtlarıyla karışıp tırtıl gibi okunuyordu; düz ve ince
   * bir hat araziyi kesmeden ayırır. Altında çok soluk bir omuz: çizgi kâğıda
   * sinmiş durur. Ülke sınırı klasik kalemde kalır (tek baskın hat).
   */
  lines(mode, scale, far) {
    if (!TUNE.provinceInk) return null;
    const z = far ? 0 : Math.max(0, Math.min(1, (scale - 0.45) / 1.6));
    const w = far ? 0.95 : 0.9 + 0.4 * z;
    const a = far ? 0.46 : 0.5 + 0.12 * z;
    return {
      province: [
        { w: w + 1.6, color: 'rgba(14, 16, 14, 0.07)' },
        { w, color: `rgba(24, 24, 19, ${a.toFixed(3)})` },
      ],
    };
  },
  hexData: (world) => vicHexData(world),
  hexDataKey: (world) => `${devHexKey(world)}:${world.cities?.length ?? 0}`,
  /**
   * Siyasi/kültür kipinde arazi gölgesiz ülke rengi: arazi artık shader'da
   * sürekli alandan gelir; hexe pişmiş TERRAIN_SHADE onu ikinci kez, hex
   * basamağıyla verirdi. Province kademesi de yok (Vic3: ülke tek renk;
   * province'i çizgi ayırır). Diğer kipler oyunun rengi.
   */
  tileColor(tile, world, renderer) {
    const mode = renderer.mapMode;
    if (mode === 'political') {
      const o = ownerIndex(tile, world);
      if (o < 0) return 'hsl(80 8% 44%)';
      return renderer.ownerTint(world.nations[o], FLAT, null, world);
    }
    if (mode === 'cultures') {
      if (tile.culture < 0) return 'hsl(80 8% 44%)';
      return renderer.ownerTint(world.cultures[tile.culture], FLAT, null, world);
    }
    return null;
  },
  // Kip bilgisi uniforms()'a gelmez; renderer burada tutulur. uOwner'ın stile
  // bağlı rengi için ayrı tazeleme gerekmez: setGfxStyle invalidateCache ister.
  attach(renderer) {
    hostRenderer = renderer;
  },
  detach() {
    hostRenderer = null;
  },
});
