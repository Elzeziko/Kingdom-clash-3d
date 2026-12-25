import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, PanResponder, Animated, AppState, BackHandler, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GLView } from "expo-gl";
import * as THREE from "three";
import { createAudioPlayer } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { apply, makeLevel } from "./game";

const START_Z = 5, SPEED = 9, MAX_X = 2.2, MAX_TROOPS = 40;
// أرقام 3D على شكل شاشة رقمية: [x, y, عرض, طول, دوران]
const SEG = {
  a: [0, .4, .3, .09], b: [.17, .2, .09, .35], c: [.17, -.2, .09, .35], d: [0, -.4, .3, .09],
  e: [-.17, -.2, .09, .35], f: [-.17, .2, .09, .35], g: [0, 0, .3, .09],
};
const DIGITS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
const SIGNS = {
  "+": [SEG.g, [0, 0, .09, .34]], "-": [SEG.g], "÷": [SEG.g, [0, .2, .1, .1], [0, -.2, .1, .1]],
  "×": [[0, 0, .45, .09, Math.PI / 4], [0, 0, .45, .09, -Math.PI / 4]],
};

// أجواء المراحل: السما، الأرض، الطريق، الشمس
const THEMES = [
  [0x7fd0f5, 0x6fbf4a, 0xd9bf8f, 0xfff4d6], [0xff9e6d, 0x9a8f3c, 0xc9906a, 0xffb36b],
  [0x1b2350, 0x2c5a55, 0x6d6f95, 0x9db4ff], [0xcfe6f5, 0xf1f6fb, 0xaab9c9, 0xffffff],
  [0xf6d79a, 0xe0b66a, 0xc08a55, 0xfff0c0],
];
const SKINS = [[0x2463c9, 1], [0x1f9d62, 3], [0x7b3fc4, 5], [0xe08a1e, 8]]; // [اللون, المرحلة اللي كيتحل فيها]
const X = {
  ar: { how: "كيفاش تلعب", help: "اسحب بصبعك يمين ويسار.\nالبوابة الخضرا كتزيد الجيش والحمرا كتنقصو.\nوصل للقلعة بجيش قد الزعيم أو كثر.", color: "لون الجيش", best: "أحسن جيش", wins: "انتصارات", pause: "توقفنا", resume: "كمل", again: "عاود من الأول", home: "الرئيسية" },
  en: { how: "How to play", help: "Swipe left and right.\nGreen gates grow your army, red gates shrink it.\nReach the castle with at least as many as the boss.", color: "Army colour", best: "Best army", wins: "Wins", pause: "Paused", resume: "Resume", again: "Restart", home: "Home" },
  fr: { how: "Comment jouer", help: "Glissez à gauche et à droite.\nLes portes vertes agrandissent l’armée, les rouges la réduisent.\nArrivez au château au moins aussi nombreux que le chef.", color: "Couleur", best: "Record", wins: "Victoires", pause: "Pause", resume: "Reprendre", again: "Recommencer", home: "Accueil" },
};
const T = {
  ar: { play: "ابدأ ▶", next: "المرحلة التالية ▶", retry: "عاود ↻", load: "كيتحمل...", win: "انتصار!", lose: "خسرتي", level: "المرحلة", army: "جيشك", boss: "الزعيم", tip: "اسحب واختار أحسن بوابة، واهزم الزعيم.", settings: "الإعدادات", sound: "المؤثرات", music: "الموسيقى", lang: "اللغة: العربية", close: "رجوع" },
  en: { play: "Play ▶", next: "Next level ▶", retry: "Retry ↻", load: "Loading...", win: "Victory!", lose: "Defeat", level: "Level", army: "Army", boss: "Boss", tip: "Swipe, pick the best gate and beat the boss.", settings: "Settings", sound: "Sound effects", music: "Music", lang: "Language: English", close: "Back" },
  fr: { play: "Jouer ▶", next: "Niveau suivant ▶", retry: "Rejouer ↻", load: "Chargement...", win: "Victoire !", lose: "Défaite", level: "Niveau", army: "Armée", boss: "Chef", tip: "Glissez, choisissez la meilleure porte et battez le chef.", settings: "Réglages", sound: "Effets sonores", music: "Musique", lang: "Langue : Français", close: "Retour" },
};
const FILES = { good: require("./assets/good.wav"), bad: require("./assets/bad.wav"), win: require("./assets/win.wav"), lose: require("./assets/lose.wav"), music: require("./assets/music.wav") };
const V = {
  ar: { need: (n) => `خاصك ${n} جنود زيادة`, extra: (n) => `+${n} فوق الزعيم` },
  en: { need: (n) => `You needed ${n} more`, extra: (n) => `+${n} over the boss` },
  fr: { need: (n) => `Il manquait ${n} soldats`, extra: (n) => `+${n} de plus que le chef` },
};
const PIECES = ["#ffd54a", "#4fd1ff", "#ff6fae", "#7dff9b", "#ffffff"];
function Confetti({ height, width }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 2600, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, []);
  return Array.from({ length: 36 }, (_, i) => (
    <Animated.View key={i} pointerEvents="none" style={{ position: "absolute", left: (i * 97) % width, top: -40 - ((i * 53) % 220),
      width: 8, height: 14, backgroundColor: PIECES[i % 5],
      transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [0, height + 300] }) },
        { rotate: a.interpolate({ inputRange: [0, 1], outputRange: [`${i * 40}deg`, `${i * 40 + 720}deg`] }) }] }} />
  ));
}
const load = () => {
  const d = { level: 1, best: 0, wins: 0, skin: 0, sound: true, music: true, lang: "ar" };
  try {
    const f = new File(Paths.document, "save.json");
    return f.exists ? { ...d, ...JSON.parse(f.textSync()) } : d;
  } catch { return d; }
};
const store = (v) => {
  try {
    const f = new File(Paths.document, "save.json");
    if (!f.exists) f.create();
    f.write(JSON.stringify(v));
  } catch {} // إلا فشل الحفظ اللعبة كتكمل
};

// كيجمع عدة أشكال ملونة فمجسم واحد باش اللعبة تبقى سريعة
const merge = (parts) => {
  const pos = [], nor = [], col = [];
  for (const [geo, color, x, y, z, rx = 0] of parts) {
    const g = geo.toNonIndexed().rotateX(rx).translate(x, y, z), c = new THREE.Color(color);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  [["position", pos], ["normal", nor], ["color", col]].forEach(([n, a]) => out.setAttribute(n, new THREE.Float32BufferAttribute(a, 3)));
  return out;
};
const C = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 8), B = (x, y, z) => new THREE.BoxGeometry(x, y, z), S = (r) => new THREE.SphereGeometry(r, 10, 8);

export default function App() {
  const { width, height } = useWindowDimensions();
  const [cfg, setCfg] = useState(load);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const audio = useRef({});
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState("main");
  const [pick, setPick] = useState(cfg.level);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const pause = (v) => { pausedRef.current = v; setPaused(v); };
  const [pop, setPop] = useState(null);
  const popAnim = useRef(new Animated.Value(0)).current;
  const panelAnim = useRef(new Animated.Value(0)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const veil = useRef(new Animated.Value(0)).current;
  const game = useRef({ state: "menu", x: 0, target: 0, dist: 0, count: 1, level: cfg.level });
  const raf = useRef(null);
  const world = useRef(null);
  const [ui, setUi] = useState({ state: "menu", count: 1, level: cfg.level, boss: 0, progress: 0 });
  const [error, setError] = useState(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  const sync = () => {
    const g = game.current;
    setUi({ state: g.state, count: g.count, level: g.level, boss: g.data?.boss ?? 0,
      progress: Math.min(100, Math.floor((g.dist / (g.data?.end ?? 1)) * 100)) });
  };

  const play = (name) => {
    const p = audio.current[name];
    if (p && cfgRef.current.sound) p.seekTo(0).then(() => p.play()).catch(() => {});
  };
  const change = (patch) => setCfg((c) => ({ ...c, ...patch }));
  useEffect(() => {
    try { for (const k in FILES) audio.current[k] = createAudioPlayer(FILES[k]); audio.current.music.loop = true; audio.current.music.volume = 0.35; } catch {}
    return () => Object.values(audio.current).forEach((p) => p.remove());
  }, []);
  useEffect(() => {
    store(cfg);
    const m = audio.current.music;
    if (m) cfg.music ? m.play() : m.pause();
  }, [cfg]);
  useEffect(() => {
    if (ui.state === "finish") play(game.current.result === "won" ? "win" : "lose");
    if (ui.state === "play" || ui.state === "finish" || ui.state === "march") return;
    if (ui.state === "won") {
      change({ level: Math.max(cfg.level, ui.level + 1), wins: cfg.wins + 1, best: Math.max(cfg.best, ui.count) });
      setPick(ui.level + 1);
    }
    panelAnim.setValue(0);
    Animated.spring(panelAnim, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [ui.state]);

  const start = (level) => {
    if (!world.current) return;
    Animated.timing(veil, { toValue: 0, duration: 350, useNativeDriver: true }).start();
    pause(false); setPop(null); setScreen("main");
    Object.assign(game.current, { state: "play", x: 0, target: 0, dist: 0, count: 1, level, data: makeLevel(level) });
    world.current.build(game.current.data);
    sync();
  };

  const home = () => {
    veil.stopAnimation(); veil.setValue(0);
    pause(false); setPop(null); setScreen("main");
    Object.assign(game.current, { state: "menu", x: 0, target: 0, dist: 0, count: 1, data: null });
    world.current?.clear();
    sync();
  };
  useEffect(() => {
    const app = AppState.addEventListener("change", (v) => { if (v !== "active" && game.current.state === "play") pause(true); });
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (game.current.state === "play") pause(!pausedRef.current);
      else if (game.current.state !== "menu") home();
      else return false;
      return true;
    });
    return () => { app.remove(); back.remove(); };
  }, []);
  useEffect(() => { world.current?.skin(cfg.skin); }, [cfg.skin, ready]);

  const pan = useRef(null);
  if (!pan.current) {
    let from = 0;
    pan.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => { from = game.current.target; },
      onPanResponderMove: (_, p) => {
        const x = from + (p.dx / widthRef.current) * 8;
        game.current.target = Math.max(-MAX_X, Math.min(MAX_X, x));
      },
    });
  }

  const fail = (e) => { cancelAnimationFrame(raf.current); setError(String(e?.message ?? e)); };

  const create = (gl) => {
    try {
      cancelAnimationFrame(raf.current);
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const canvas = { width: w, height: h, clientWidth: w, clientHeight: h, style: {},
        addEventListener() {}, removeEventListener() {}, getContext: () => gl };
      const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
      renderer.setSize(w, h, false);
      renderer.debug.checkShaderErrors = false;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x91cbe0);
      scene.fog = new THREE.Fog(0x91cbe0, 28, 80);
      const camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 150);
      camera.position.set(0, 9, 15);
      camera.lookAt(0, 0, -5);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x987044, 2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.5);
      sun.position.set(-5, 12, 8);
      scene.add(sun);

      // مجسمات ومواد مشتركة: كتتصنع مرة وحدة (بلا تسريب ذاكرة)
      const box = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, 10, 8),
        tube = new THREE.CylinderGeometry(0.8, 1, 1, 8), cone = new THREE.ConeGeometry(1, 1, 4);
      const mats = {};
      const mat = (color, extra) => (mats[color + (extra ? "t" : "")] ??= new THREE.MeshToonMaterial({ color, ...extra }));
      const mesh = (parent, geo, color, [x, y, z], [sx, sy, sz], extra) => {
        const m = new THREE.Mesh(geo, mat(color, extra));
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        parent.add(m);
        return m;
      };
      const vmat = new THREE.MeshToonMaterial({ vertexColors: true });
      const P = (r, h) => new THREE.CapsuleGeometry(r, h, 3, 8);
      const SKIN = 0xe0a882, STEEL = 0xaeb8c4, GOLD = 0xd9a93a, LEATHER = 0x5a3820;
      const kits = {};
      const kit = (color) => (kits[color] ??= {
        body: merge([
          [C(0.19, 0.14, 0.34), color, 0, 0.8, 0], [C(0.15, 0.2, 0.16), color, 0, 0.56, 0], [C(0.155, 0.155, 0.06), LEATHER, 0, 0.64, 0],
          [B(0.22, 0.22, 0.05), STEEL, 0, 0.83, -0.15], [B(0.05, 0.05, 0.02), GOLD, 0, 0.64, -0.16], [C(0.055, 0.065, 0.08), SKIN, 0, 1.0, 0],
          [S(0.125), SKIN, 0, 1.13, 0], [S(0.085), 0x4a2c1a, 0, 1.07, -0.05], [B(0.03, 0.05, 0.04), SKIN, 0, 1.12, -0.125],
          [S(0.018), 0x1a1410, -0.045, 1.155, -0.113], [S(0.018), 0x1a1410, 0.045, 1.155, -0.113],
          [new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), STEEL, 0, 1.17, 0], [C(0.147, 0.147, 0.035), GOLD, 0, 1.175, 0],
          [B(0.035, 0.09, 0.2), color, 0, 1.33, 0.02], [S(0.095), STEEL, -0.22, 0.93, 0], [S(0.095), STEEL, 0.22, 0.93, 0],
          [B(0.34, 0.6, 0.035), 0x8e1f2c, 0, 0.66, 0.2, -0.16],
        ]),
        left: merge([[P(0.055, 0.16), color, 0, -0.11, 0], [P(0.045, 0.14), SKIN, 0, -0.31, -0.02], [S(0.05), LEATHER, 0, -0.43, -0.03],
          [C(0.19, 0.19, 0.045), color, -0.08, -0.28, -0.05, Math.PI / 2], [S(0.055), GOLD, -0.08, -0.28, -0.085]]),
        right: merge([[P(0.055, 0.16), color, 0, -0.11, 0], [P(0.045, 0.14), SKIN, 0, -0.31, -0.02], [S(0.05), LEATHER, 0, -0.43, -0.03],
          [C(0.022, 0.022, 1.3), 0x7a4a24, 0.05, -0.1, -0.08], [C(0, 0.065, 0.22), 0xe6edf5, 0.05, 0.66, -0.08]]),
      });
      const leg = merge([[P(0.07, 0.16), 0x3b3f4a, 0, -0.14, 0], [P(0.057, 0.14), 0x32363f, 0, -0.35, 0],
        [C(0.075, 0.07, 0.2), LEATHER, 0, -0.44, 0], [B(0.13, 0.08, 0.22), 0x241810, 0, -0.52, -0.04]]);
      const soldier = (color) => {
        const s = new THREE.Group(), k = kit(color);
        const part = (geo, x, y) => {
          const m = new THREE.Mesh(geo, vmat);
          m.position.set(x, y, 0);
          s.add(m);
          return m;
        };
        part(k.body, 0, 0);
        s.userData.arms = [part(k.left, -0.26, 0.93), part(k.right, 0.26, 0.93)];
        s.userData.legs = [part(leg, -0.09, 0.56), part(leg, 0.09, 0.56)];
        return s;
      };

      const ground = mesh(scene, box, 0x6aa84f, [0, -0.4, -42], [40, 0.3, 130]);
      const road = mesh(scene, box, 0xb9a58a, [0, -0.2, -42], [6.4, 0.12, 130]);
      for (const side of [-1, 1]) {
        mesh(scene, box, 0x3fa7d6, [side * 10.5, -0.23, -42], [3, 0.04, 130]);
        mesh(scene, box, 0xd8c48f, [side * 4, -0.23, -42], [0.8, 0.04, 130]);
      }
      const stones = merge(Array.from({ length: 16 }, (_, i) => [B(1.45, 0.04, 0.92), [0xc9b79b, 0xbda98b, 0xd2c2a8][(i * 7) % 3],
        -2.25 + (i % 4) * 1.5 + (Math.floor(i / 4) % 2) * 0.12, -0.13, -Math.floor(i / 4)]));
      const curb = merge([0, 1, 2, 3].map((i) => [B(0.34, 0.34, 0.98), i % 2 ? 0xf4ead5 : 0xb8433d, 0, 0, -i]));
      const pine = merge([[C(0.18, 0.25, 1), 0x6b4426, 0, 0.5, 0], [C(0, 1.1, 1.6), 0x2f6b3a, 0, 1.6, 0], [C(0, 0.85, 1.4), 0x3b8147, 0, 2.4, 0]]);
      const oak = merge([[C(0.16, 0.24, 1.2), 0x6b4426, 0, 0.6, 0], [S(0.9), 0x4f9a43, 0, 1.7, 0], [S(0.6), 0x68b352, 0.4, 2.3, 0]]);
      const bush = merge([[S(0.35), 0x4c9141, 0, 0.1, 0], [S(0.25), 0x63aa4e, 0.3, 0.05, 0.1], [S(0.09), 0xff7aa8, -0.1, 0.45, 0.15], [S(0.09), 0xffe066, 0.25, 0.32, 0.25]]);
      const lamp = merge([[C(0.05, 0.08, 1.7), 0x34384a, 0, 0.85, 0], [B(0.28, 0.32, 0.28), 0xffd978, 0, 1.85, 0], [C(0, 0.26, 0.2), 0x34384a, 0, 2.12, 0]]);
      const scenery = [];
      const put = (geo, x, y, z, k = 1) => {
        const m = new THREE.Mesh(geo, vmat);
        m.position.set(x, y, z);
        m.scale.setScalar(k);
        scene.add(m);
        scenery.push(m);
      };
      for (let i = 0; i < 24; i++) {
        const z = -i * 4;
        if (i % 2) put(stones, 0, -0.01, z);
        for (const side of [-1, 1]) {
          put(curb, side * 3.35, -0.1, z);
          put(i % 2 ? pine : oak, side * (5.6 + (i % 3)), -0.25, z, 0.8 + (i % 4) * 0.12);
          put(bush, side * 4.1, -0.2, z - 2);
          if (i % 3 === 0) put(lamp, side * 3.75, -0.2, z);
        }
      }

      const troops = Array.from({ length: MAX_TROOPS }, () => {
        const s = soldier(0x2463c9);
        scene.add(s);
        return s;
      });
      const disc = new THREE.CircleGeometry(0.24, 10).rotateX(-Math.PI / 2);
      const shade = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false });
      troops.forEach((s) => { const d = new THREE.Mesh(disc, shade); d.position.y = -0.11; s.add(d); });
      const theme = (n) => {
        const [sky, grass, way, light] = THEMES[(n - 1) % THEMES.length];
        scene.background.set(sky);
        scene.fog.color.set(sky);
        ground.material = mat(grass);
        road.material = mat(way);
        sun.color.set(light);
      };
      const bits = Array.from({ length: 30 }, () => mesh(scene, box, 0xffd54a, [0, -5, 0], [0.16, 0.16, 0.16]));
      let burst = 9, burstX = 0, fading = [];

      const label = (parent, text) => [...text].forEach((ch, i) => {
        const parts = SIGNS[ch] ?? [...DIGITS[+ch]].map((k) => SEG[k]);
        const x0 = (i - (text.length - 1) / 2) * 0.55;
        parts.forEach(([x, y, sw, sh, rot = 0]) => {
          mesh(parent, box, 0xffffff, [x0 + x, y, 0.15], [sw, sh, 0.08]).rotation.z = rot;
        });
      });

      let level = new THREE.Group(), objects = [];
      scene.add(level);
      const build = (data) => {
        theme(game.current.level);
        scene.remove(level);
        level = new THREE.Group();
        scene.add(level);
        objects = [];
        data.rows.forEach((row) => {
          const group = new THREE.Group();
          [["left", -1.6], ["right", 1.6]].forEach(([side, x]) => {
            const gate = row[side], color = gate.t === "-" || gate.t === "÷" ? 0xff3d6e : 0x19c3ff;
            const panel = new THREE.Group();
            panel.position.x = x;
            const glass = mesh(panel, box, color, [0, 1.35, 0], [2.7, 2.1, 0.08]);
            glass.material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, transparent: true, opacity: 0.6 });
            const text = new THREE.Group();
            text.position.y = 1.35;
            text.scale.setScalar(1.4);
            label(text, gate.t + gate.v);
            panel.add(text);
            for (const p of [-1.42, 1.42]) {
              mesh(panel, tube, 0xc9b58a, [p, 1.3, 0], [0.14, 2.7, 0.14]);
              mesh(panel, ball, 0xe2b23c, [p, 2.75, 0], [0.2, 0.2, 0.2]);
            }
            mesh(panel, box, 0xe2b23c, [0, 2.55, 0], [2.9, 0.18, 0.2]);
            mesh(panel, box, 0xe2b23c, [0, 0.27, 0], [2.9, 0.12, 0.16]);
            mesh(panel, box, color, [0, 2.85, 0], [1.3, 0.4, 0.14]);
            for (const p of [-0.45, 0, 0.45]) mesh(panel, cone, 0xffd54a, [p, p ? 3.22 : 3.32, 0], [0.18, p ? 0.34 : 0.54, 0.18]);
            for (const p of [-1.42, 1.42]) mesh(panel, box, 0x8c8f9c, [p, 0.12, 0], [0.45, 0.3, 0.45]);
            group.add(panel);
          });
          level.add(group);
          objects.push({ group, at: row.at, row });
        });
        fading = [];
        data.traps.forEach((trap) => {
          const group = new THREE.Group();
          if (trap.kind === "saw") {
            const blade = new THREE.Group();
            blade.position.y = 0.55;
            mesh(blade, tube, 0xc9d3e0, [0, 0, 0], [0.75, 0.16, 0.75]).rotation.x = Math.PI / 2;
            for (let i = 0; i < 8; i++) {
              const a = (i * Math.PI) / 4;
              mesh(blade, cone, 0xff3d6e, [Math.cos(a) * 0.82, Math.sin(a) * 0.82, 0], [0.18, 0.36, 0.12]).rotation.z = a - Math.PI / 2;
            }
            mesh(blade, ball, 0x2a3148, [0, 0, 0], [0.2, 0.2, 0.2]);
            group.add(blade);
            mesh(group, box, 0x2a3148, [0, -0.12, 0], [5.4, 0.05, 0.25]);
          } else {
            for (let i = 0; i < Math.min(6, trap.n); i++) {
              const foe = soldier(0xa5222c);
              foe.rotation.y = Math.PI;
              foe.position.set(trap.x + ((i % 3) - 1) * 0.42, 0, -Math.floor(i / 3) * 0.5);
              group.add(foe);
            }
            const tag = new THREE.Group();
            tag.position.set(trap.x, 2.1, 0);
            label(tag, "-" + trap.n);
            group.add(tag);
          }
          level.add(group);
          objects.push({ group, at: trap.at, trap });
        });
        const line = new THREE.Group();
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 3; j++) mesh(line, box, (i + j) % 2 ? 0x111111 : 0xffffff, [-3 + i * 0.4, -0.11, j * 0.4], [0.4, 0.04, 0.4]);
        mesh(line, box, 0xc22f3d, [0, -0.12, 2.2], [3, 0.03, 2]);
        for (const side of [-1, 1]) {
          mesh(line, box, 0x9aa1b3, [side * 3.5, 1.9, 0], [0.75, 4, 0.75]);
          mesh(line, box, 0xe2b23c, [side * 3.5, 4, 0], [0.95, 0.22, 0.95]);
          mesh(line, cone, 0xc22f3d, [side * 3.5, 4.55, 0], [0.6, 0.9, 0.6]);
          mesh(line, ball, 0xffd54a, [side * 3.5, 5.15, 0], [0.18, 0.18, 0.18]);
        }
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 2; j++) mesh(line, box, (i + j) % 2 ? 0x14182a : 0xffffff, [-3 + i * 0.4, 3.4 + j * 0.4, 0], [0.4, 0.4, 0.16]);
        for (const y of [3.14, 4.06]) mesh(line, box, 0xe2b23c, [0, y, 0], [6.5, 0.12, 0.22]);
        level.add(line);
        objects.push({ group: line, at: data.end - 2 });
        const castle = new THREE.Group();
        for (const side of [-1, 1]) mesh(castle, box, 0xaeb5c2, [side * 2.65, 1.5, -3], [1.7, 3, 1.4]);
        mesh(castle, box, 0xaeb5c2, [0, 2.85, -3], [3.6, 0.5, 1.4]);
        const doors = [-1, 1].map((side) => {
          const pivot = new THREE.Group();
          pivot.position.set(side * 1.8, 0, -2.4);
          mesh(pivot, box, 0x6e4322, [-side * 0.9, 1.25, 0], [1.76, 2.7, 0.14]);
          for (const y of [0.6, 1.9]) mesh(pivot, box, 0x3a3f4b, [-side * 0.9, y, 0.09], [1.76, 0.14, 0.05]);
          mesh(pivot, ball, 0xe2b23c, [-side * 1.55, 1.25, 0.14], [0.1, 0.1, 0.1]);
          castle.add(pivot);
          return pivot;
        });
        for (const side of [-1, 1]) {
          mesh(castle, box, 0x858b9a, [side * 3.2, 2.2, -3], [1.4, 4.4, 1.5]);
          mesh(castle, cone, 0x9e3e38, [side * 3.2, 5.1, -3], [1.1, 1.4, 1.1]).rotation.y = Math.PI / 4;
        }
        const enemy = soldier(0xa5222c);
        enemy.scale.setScalar(2.6);
        enemy.rotation.y = Math.PI;
        castle.add(enemy);
        const num = new THREE.Group();
        num.position.y = 4;
        label(num, String(data.boss));
        castle.add(num);
        level.add(castle);
        objects.push({ group: castle, at: data.end });
        world.current.enemy = enemy;
        world.current.doors = doors;
      };
      const clear = () => { scene.remove(level); objects = []; fading = []; };
      const skin = (i) => {
        const k = kit(SKINS[i][0]);
        troops.forEach((t) => {
          t.children[0].geometry = k.body;
          t.userData.arms[0].geometry = k.left;
          t.userData.arms[1].geometry = k.right;
        });
      };
      world.current = { build, clear, skin, renderer };
      skin(cfgRef.current.skin);
      if (game.current.data) build(game.current.data);

      const finish = (won) => {
        const g = game.current;
        g.state = "finish"; g.result = won ? "won" : "lost"; g.time = 0; g.atGate = g.dist >= g.data.end - 2;
        setPop(null);
        flash.setValue(0);
        Animated.spring(flash, { toValue: 1, friction: 4, useNativeDriver: true }).start();
      };

      let last = Date.now();
      const frame = () => {         const g = game.current, now = Date.now(), dt = pausedRef.current ? 0 : Math.min((now - last) / 1000, 0.05);
        last = now;
        if (g.state === "play" && !pausedRef.current) {
          const before = g.dist;
          const speed = g.data.speed;
          g.dist += speed * dt;
          g.x += (g.target - g.x) * Math.min(1, dt * 12);
          scenery.forEach((s) => { s.position.z += speed * dt; if (s.position.z > 14) s.position.z -= 96; });
          for (const o of objects) {
            const trap = o.trap;
            if (trap && !o.done && before < trap.at && g.dist >= trap.at) {
              const saw = trap.kind === "saw";
              const hitX = saw ? o.group.children[0].position.x : trap.x;
              if (Math.abs(g.x - hitX) < (saw ? 1.1 : 1.3)) {
                const lose = saw ? Math.ceil(g.count * 0.3) : trap.n;
                g.count = Math.max(0, g.count - lose);
                o.done = true;
                if (!saw) o.group.visible = false;
                burst = 0; burstX = g.x;
                play("bad");
                setPop({ text: "-" + lose, good: false });
                popAnim.setValue(0);
                Animated.timing(popAnim, { toValue: 1, duration: 800, useNativeDriver: true }).start();
                sync();
                if (g.count === 0) finish(false);
              }
            }
            if (o.row && before < o.at && g.dist >= o.at) {
              const side = g.x < 0 ? 0 : 1, gate = side ? o.row.right : o.row.left;
              const old = g.count;
              g.count = apply(g.count, gate);
              const good = g.count >= old;
              fading.push({ panel: o.group.children[side], t: 0 });
              burst = 0; burstX = side ? 1.6 : -1.6;
              play(good ? "good" : "bad");
              setPop({ text: gate.t + gate.v, good });
              popAnim.setValue(0);
              Animated.timing(popAnim, { toValue: 1, duration: 800, useNativeDriver: true }).start();
              if (g.count === 0) finish(false);
            }
          }
          if (g.state === "play" && g.dist >= g.data.end - 2) finish(g.count >= g.data.boss);
          if (g.state !== "play" || Math.floor(before) !== Math.floor(g.dist)) sync();
        }
        if (!pausedRef.current) g.time = (g.time ?? 0) + dt;
        const moveScenery = () => scenery.forEach((s) => { s.position.z += SPEED * dt; if (s.position.z > 14) s.position.z -= 96; });
        if (g.state === "finish" && g.time > 2.2) { g.state = g.result; sync(); }
        if (g.state === "march" && g.time > 0.7) {
          g.dist += SPEED * dt;
          moveScenery();
          g.x += (0 - g.x) * Math.min(1, dt * 8);
          if (g.time > 1.9) start(g.level + 1);
        }
        const ended = g.state === "finish" || g.state === "won" || g.state === "lost";
        const won = ended && g.result === "won", lost = ended && g.result === "lost";
        const { enemy, doors } = world.current;
        if (enemy && g.data) {
          const fall = won && g.atGate ? Math.min(1, Math.max(0, g.time - 0.3) * 2) : g.state === "march" ? 1 : 0;
          enemy.rotation.x = fall * 1.5;
          enemy.position.y = lost ? Math.abs(Math.sin(g.time * 6)) * 0.5 : 0;
          enemy.visible = !(g.state === "march" || (won && g.time > 1.3));
          const open = g.state === "march" ? Math.min(1, g.time / 0.7) : 0;
          doors[0].rotation.y = open * 1.8;
          doors[1].rotation.y = -open * 1.8;
        }
        // الكاميرا كتقرب فالنهاية وكتتهز إلا خسرتي
        const k = Math.min(1, dt * 3), shake = lost && g.time < 0.6 ? Math.sin(g.time * 60) * 0.25 * (0.6 - g.time) : 0;
        camera.position.x = shake;
        camera.position.y += ((ended && g.atGate ? 7 : 9) - camera.position.y) * k;
        camera.position.z += ((ended && g.atGate ? 13.5 : 15) - camera.position.z) * k;
        objects.forEach((o) => {
          o.group.position.z = START_Z - (o.at - g.dist);
          if (o.trap?.kind === "saw") {
            const blade = o.group.children[0];
            blade.position.x = Math.sin((now / 1000) * o.trap.speed + o.trap.phase) * 1.9;
            blade.rotation.z -= dt * 9;
          }
        });
        troops.forEach((s, i) => {
          s.visible = i < g.count;
          const r = 0.27 * Math.sqrt(i) * (g.state === "march" ? 0.75 : 1), a = i * 2.4; // تشكيلة دائرية
          const walking = g.state === "play" || (g.state === "march" && g.time > 0.7);
          const step = walking ? Math.sin(now / 90 + i) : 0;
          const cheer = won ? Math.abs(Math.sin(g.time * 7 + i)) : 0;
          s.userData.arms[0].rotation.x = won ? 2.6 : -step * 0.6;
          s.userData.arms[1].rotation.x = won ? 2.4 + cheer * 0.4 : step * 0.25;
          s.rotation.x = lost ? Math.min(1.5, Math.max(0, g.time - 0.3 - (i % 8) * 0.06) * 4) : 0;
          s.userData.legs[0].rotation.x = step * 0.7;
          s.userData.legs[1].rotation.x = -step * 0.7;
          s.position.set(g.x + Math.cos(a) * r, won ? cheer * 0.35 : Math.abs(step) * 0.07,
            START_Z + Math.sin(a) * r);
        });
        fading.forEach((f) => {
          f.t += dt * 3;
          f.panel.scale.setScalar(Math.max(0.001, 1 + f.t * 0.6 - f.t * f.t * 1.6));
          f.panel.position.y = f.t * 2;
          if (f.t >= 1) f.panel.visible = false;
        });
        fading = fading.filter((f) => f.t < 1);
        burst += dt;
        bits.forEach((b, i) => {
          const a = i * 2.4, v = 2 + (i % 5);
          const n = i % 3, p = won ? (g.time + n * 0.3) % 0.9 : burst;
          b.visible = won || burst < 0.8;
          b.position.set((won ? (n - 1) * 2.4 : burstX) + Math.cos(a) * v * p,
            (won ? 3.5 + (n % 2) : 1.3) + Math.sin(a) * v * p - 6 * p * p, won ? 2 : START_Z);
          b.rotation.set(burst * 8, a, 0);
        });
        renderer.render(scene, camera);
        gl.endFrameEXP();
      };
      const render = () => {
        raf.current = requestAnimationFrame(render);
        try { frame(); } catch (e) { fail(e); }
      };
      render();
      setReady(true);
    } catch (e) {
      fail(e);
    }
  };

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    world.current?.renderer.dispose();
  }, []);

  const next = () => {
    if (game.current.state !== "won") return;
    Object.assign(game.current, { state: "march", time: 0 });
    Animated.sequence([Animated.delay(1550), Animated.timing(veil, { toValue: 1, duration: 300, useNativeDriver: true })]).start();
    sync();
  };

  const { state, count, level, boss, progress } = ui;
  const t = T[cfg.lang];
  const x = X[cfg.lang];
  const button = (label, onPress, color = "#22a05f", big) => (
    <Pressable key={label} onPress={onPress} style={({ pressed }) => [s.button, { backgroundColor: color }, big && s.big, pressed && s.pressed]}>
      <Text style={[s.text, big && { fontSize: 24 }]}>{label}</Text>
    </Pressable>
  );
  const toggles = (
    <View style={s.row}>
      {button(cfg.sound ? "🔊" : "🔇", () => change({ sound: !cfg.sound }), "#3a5a94")}
      {button(cfg.music ? "🎵" : "🔕", () => change({ music: !cfg.music }), "#3a5a94")}
    </View>
  );
  const stars = count >= boss * 1.5 ? 3 : count >= boss * 1.2 ? 2 : 1;
  return (
    <View style={s.root}>
      <StatusBar hidden />
      <GLView style={StyleSheet.absoluteFill} onContextCreate={create} />
      <View style={StyleSheet.absoluteFill} {...pan.current.panHandlers} />
      {state === "play" && (
        <View style={s.hud} pointerEvents="box-none">
          <Text style={s.pill}>⚔ {count}</Text>
          <View style={s.levelBox}>
            <Text style={s.text}>{t.level} {level}</Text>
            <View style={s.track}><View style={[s.fill, { width: `${progress}%` }]} /></View>
          </View>
          <Text style={[s.pill, { borderColor: "#ff6b6b" }]}>👑 {boss}</Text>
          <Pressable style={s.pill} onPress={() => pause(true)} hitSlop={10}><Text style={s.text}>⏸</Text></Pressable>
        </View>
      )}
      {pop && state === "play" && (
        <Animated.Text pointerEvents="none" style={[s.pop, { color: pop.good ? "#7dff9b" : "#ff6b6b",
          opacity: popAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateY: popAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -90] }) }] }]}>
          {pop.text}
        </Animated.Text>
      )}
      {paused && state === "play" && (
        <View style={s.shade}>
          <View style={[s.card, { borderColor: "#3a5a94" }]}>
            <View style={[s.head, { backgroundColor: "#3a5a94" }]}><Text style={s.title}>{x.pause}</Text></View>
            <View style={s.body}>
              {button(`▶ ${x.resume}`, () => pause(false))}
              {button(`↻ ${x.again}`, () => start(level), "#c98a12")}
              {button(`🏠 ${x.home}`, home, "#3a5a94")}
              {toggles}
            </View>
          </View>
        </View>
      )}
      {state === "finish" && (
        <View style={[StyleSheet.absoluteFill, s.center]} pointerEvents="none">
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: game.current.result === "won" ? "#ffd54a" : "#c73642",
            opacity: flash.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.45, 0.12], extrapolate: "clamp" }) }]} />
          <Animated.Text style={[s.stamp, { color: game.current.result === "won" ? "#ffe680" : "#ff8a8a", transform: [{ scale: flash }] }]}>
            {game.current.result === "won" ? t.win : t.lose}
          </Animated.Text>
        </View>
      )}
      {(state === "won" || state === "lost") && (
        <View style={s.shade}>
          {state === "won" && <Confetti width={width} height={height} />}
          <Animated.View style={[s.card, { borderColor: state === "won" ? "#ffcf4a" : "#e04b58", opacity: panelAnim,
            transform: [{ translateY: panelAnim.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }] }]}>
            <View style={[s.head, { backgroundColor: state === "won" ? "#e2a82c" : "#c73642" }]}>
              <Text style={s.icon}>{state === "won" ? "🏆" : "💔"}</Text>
              <Text style={s.stamp2}>{state === "won" ? t.win : t.lose}</Text>
              <Text style={s.text}>{t.level} {level}</Text>
            </View>
            <View style={s.body}>
              {state === "won" && (
                <View style={s.row}>
                  {[1, 2, 3].map((n) => (
                    <Animated.Text key={n} style={[s.stars, n === 2 && { fontSize: 62 }, n > stars && { color: "#ffffff30" },
                      { transform: [{ scale: panelAnim.interpolate({ inputRange: [0, 0.3 * n, 1], outputRange: [0, 0.2, 1] }) }] }]}>★</Animated.Text>
                  ))}
                </View>
              )}
              <View style={s.versus}>
                <View style={s.stat}><Text style={s.text}>⚔ {t.army}</Text><Text style={s.num}>{count}</Text></View>
                <Text style={s.title}>VS</Text>
                <View style={s.stat}><Text style={s.text}>👑 {t.boss}</Text><Text style={s.num}>{boss}</Text></View>
              </View>
              <View style={[s.track, { alignSelf: "stretch" }]}>
                <View style={[s.fill, { width: `${Math.min(100, (count / Math.max(1, boss)) * 100)}%`, backgroundColor: state === "won" ? "#3ddc84" : "#ff6b6b" }]} />
              </View>
              <Text style={s.text}>{state === "won" ? V[cfg.lang].extra(count - boss) : V[cfg.lang].need(Math.max(1, boss - count))}</Text>
              {state === "won" ? button(t.next, next, "#22a05f", true) : button(t.retry, () => start(level), "#22a05f", true)}
              {button(`🏠 ${x.home}`, home, "#3a5a94")}
            </View>
          </Animated.View>
        </View>
      )}
      {state === "menu" && screen === "main" && (
        <View style={s.menu}>
          <View style={{ alignItems: "center" }}>
            <Text style={s.icon}>👑</Text>
            <Text style={s.logo}>KINGDOM{"\n"}CLASH</Text>
          </View>
          <View style={s.dock}>
            <View style={s.row}>
              <Text style={s.pill}>🏅 {x.best}: {cfg.best}</Text>
              <Text style={s.pill}>🏆 {x.wins}: {cfg.wins}</Text>
            </View>
            <View style={s.row}>
              {button("◀", () => setPick(Math.max(1, pick - 1)), "#3a5a94")}
              <Text style={s.title}>{t.level} {pick}</Text>
              {button("▶", () => setPick(Math.min(cfg.level, pick + 1)), "#3a5a94")}
            </View>
            <Text style={s.text}>{x.color}</Text>
            <View style={s.row}>
              {SKINS.map(([c, need], i) => (
                <Pressable key={c} onPress={() => cfg.level >= need && change({ skin: i })}
                  style={[s.swatch, { backgroundColor: "#" + c.toString(16).padStart(6, "0") }, cfg.skin === i && s.chosen]}>
                  <Text style={s.text}>{cfg.level >= need ? "" : `🔒${need}`}</Text>
                </Pressable>
              ))}
            </View>
            {button(ready ? t.play : t.load, () => start(pick), "#22a05f", true)}
            <View style={s.row}>
              {button(`❓ ${x.how}`, () => setScreen("how"), "#3a5a94")}
              {button(`⚙ ${t.settings}`, () => setScreen("settings"), "#3a5a94")}
            </View>
          </View>
        </View>
      )}
      {state === "menu" && screen !== "main" && (
        <View style={s.shade}>
          <View style={[s.card, { borderColor: "#3a5a94" }]}>
            <View style={[s.head, { backgroundColor: "#3a5a94" }]}><Text style={s.title}>{screen === "how" ? x.how : t.settings}</Text></View>
            <View style={s.body}>
              {screen === "how" ? <Text style={s.text}>{x.help}</Text> : <>
                {toggles}
                {button(t.lang, () => change({ lang: { ar: "en", en: "fr", fr: "ar" }[cfg.lang] }), "#3a5a94")}
              </>}
              {button(t.close, () => setScreen("main"))}
            </View>
          </View>
        </View>
      )}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#081020", opacity: veil }]} />
      {error && <Text style={s.error}>{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#91cbe0" },
  hud: { position: "absolute", top: 36, left: 10, right: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { color: "white", fontSize: 15, fontWeight: "900", backgroundColor: "#101a33cc", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: "#ffffff40", overflow: "hidden" },
  levelBox: { flex: 1, backgroundColor: "#182a4aee", borderRadius: 16, padding: 8, gap: 5 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#ffffff33", overflow: "hidden" },
  fill: { height: 8, backgroundColor: "#ffd54a" },
  pop: { position: "absolute", top: "55%", alignSelf: "center", fontSize: 52, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 8 },
  shade: { ...StyleSheet.absoluteFillObject, backgroundColor: "#08102099", justifyContent: "center", padding: 28 },
  card: { borderRadius: 32, borderWidth: 2, backgroundColor: "#111a33f5", elevation: 16, overflow: "hidden" },
  head: { paddingVertical: 14, alignItems: "center" },
  body: { padding: 20, gap: 12, alignItems: "center" },
  menu: { ...StyleSheet.absoluteFillObject, justifyContent: "space-between", paddingTop: 40 },
  logo: { color: "#ffdf65", fontSize: 46, lineHeight: 50, fontWeight: "900", textAlign: "center", textShadowColor: "#182a4a", textShadowRadius: 10, textShadowOffset: { width: 0, height: 4 } },
  dock: { backgroundColor: "#111a33e6", borderTopLeftRadius: 36, borderTopRightRadius: 36, borderTopWidth: 1, borderColor: "#ffffff30", padding: 16, gap: 10, alignItems: "center" },
  row: { flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", flexWrap: "wrap" },
  swatch: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "#ffffff55", alignItems: "center", justifyContent: "center" },
  chosen: { borderWidth: 4, borderColor: "#ffd54a" },
  icon: { fontSize: 50 },
  stars: { color: "#ffd54a", fontSize: 46 },
  title: { color: "white", fontSize: 24, fontWeight: "900", textAlign: "center" },
  text: { color: "white", fontSize: 15, fontWeight: "bold", textAlign: "center" },
  button: { paddingVertical: 12, paddingHorizontal: 22, borderRadius: 30, elevation: 4, borderBottomWidth: 4, borderColor: "#00000055", alignItems: "center" },
  big: { alignSelf: "stretch", paddingVertical: 15 },
  pressed: { transform: [{ scale: 0.96 }] },
  center: { alignItems: "center", justifyContent: "center" },
  stamp: { fontSize: 58, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 12 },
  stamp2: { color: "white", fontSize: 34, fontWeight: "900" },
  versus: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", gap: 10 },
  stat: { flex: 1, alignItems: "center", backgroundColor: "#ffffff14", borderRadius: 16, padding: 10 },
  num: { color: "#ffd54a", fontSize: 30, fontWeight: "900" },
  error: { position: "absolute", bottom: 30, left: 16, right: 16, color: "white", backgroundColor: "#a52d35", padding: 10 },
});
