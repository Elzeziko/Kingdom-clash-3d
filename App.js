import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, PanResponder, Animated, useWindowDimensions } from "react-native";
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
  "+": [SEG.g, [0, 0, .09, .34]], "-": [SEG.g],
  "×": [[0, 0, .45, .09, Math.PI / 4], [0, 0, .45, .09, -Math.PI / 4]],
};

const T = {
  ar: { play: "ابدأ ▶", next: "المرحلة التالية ▶", retry: "عاود ↻", load: "كيتحمل...", win: "انتصار!", lose: "خسرتي", level: "المرحلة", army: "جيشك", boss: "الزعيم", tip: "اسحب واختار أحسن بوابة، واهزم الزعيم.", settings: "الإعدادات", sound: "المؤثرات", music: "الموسيقى", lang: "اللغة: العربية", close: "رجوع" },
  en: { play: "Play ▶", next: "Next level ▶", retry: "Retry ↻", load: "Loading...", win: "Victory!", lose: "Defeat", level: "Level", army: "Army", boss: "Boss", tip: "Swipe, pick the best gate and beat the boss.", settings: "Settings", sound: "Sound effects", music: "Music", lang: "Language: English", close: "Back" },
  fr: { play: "Jouer ▶", next: "Niveau suivant ▶", retry: "Rejouer ↻", load: "Chargement...", win: "Victoire !", lose: "Défaite", level: "Niveau", army: "Armée", boss: "Chef", tip: "Glissez, choisissez la meilleure porte et battez le chef.", settings: "Réglages", sound: "Effets sonores", music: "Musique", lang: "Langue : Français", close: "Retour" },
};
const FILES = { good: require("./assets/good.wav"), bad: require("./assets/bad.wav"), win: require("./assets/win.wav"), lose: require("./assets/lose.wav"), music: require("./assets/music.wav") };
const load = () => {
  const d = { level: 1, sound: true, music: true, lang: "ar" };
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
  const { width } = useWindowDimensions();
  const [cfg, setCfg] = useState(load);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const audio = useRef({});
  const [ready, setReady] = useState(false);
  const [options, setOptions] = useState(false);
  const [pop, setPop] = useState(null);
  const popAnim = useRef(new Animated.Value(0)).current;
  const panelAnim = useRef(new Animated.Value(0)).current;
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
    if (ui.state === "play") return;
    if (ui.state !== "menu") play(ui.state === "won" ? "win" : "lose");
    if (ui.state === "won") change({ level: ui.level + 1 });
    panelAnim.setValue(0);
    Animated.spring(panelAnim, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [ui.state]);

  const start = (level) => {
    if (!world.current) return;
    Object.assign(game.current, { state: "play", x: 0, target: 0, dist: 0, count: 1, level, data: makeLevel(level) });
    world.current.build(game.current.data);
    sync();
  };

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
      const mat = (color, extra) => (mats[color + (extra ? "t" : "")] ??= new THREE.MeshLambertMaterial({ color, ...extra }));
      const mesh = (parent, geo, color, [x, y, z], [sx, sy, sz], extra) => {
        const m = new THREE.Mesh(geo, mat(color, extra));
        m.position.set(x, y, z);
        m.scale.set(sx, sy, sz);
        parent.add(m);
        return m;
      };
      const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.15 });
      const body = (color) => merge([
        [C(0.2, 0.17, 0.46), color, 0, 0.68, 0], [C(0.18, 0.18, 0.08), 0x4a2f1b, 0, 0.47, 0],
        [S(0.14), 0xe8b48a, 0, 1.04, 0], [C(0.07, 0.17, 0.16), 0xc9d1d9, 0, 1.17, 0], [B(0.05, 0.1, 0.2), color, 0, 1.28, 0],
        [B(0.09, 0.42, 0.1), color, -0.26, 0.66, 0], [B(0.09, 0.42, 0.1), color, 0.26, 0.66, 0],
        [C(0.21, 0.21, 0.06), 0xb9c2cc, -0.32, 0.66, -0.08, Math.PI / 2], [S(0.06), 0xe2b23c, -0.32, 0.66, -0.13],
        [C(0.025, 0.025, 1.3), 0x7a4a24, 0.33, 0.85, -0.05], [C(0, 0.07, 0.22), 0xdfe6ee, 0.33, 1.6, -0.05],
      ]);
      const leg = merge([[B(0.11, 0.4, 0.12), 0x3b3f4a, 0, -0.2, 0], [B(0.13, 0.1, 0.2), 0x241810, 0, -0.4, -0.03]]);
      const blue = body(0x2463c9), red = body(0xa5222c);
      const soldier = (geo) => {
        const s = new THREE.Group();
        s.add(new THREE.Mesh(geo, vmat));
        s.userData.legs = [-0.09, 0.09].map((x) => {
          const l = new THREE.Mesh(leg, vmat);
          l.position.set(x, 0.45, 0);
          s.add(l);
          return l;
        });
        return s;
      };

      mesh(scene, box, 0x6f9a4a, [0, -0.4, -42], [40, 0.3, 130]);
      mesh(scene, box, 0x8d8a84, [0, -0.2, -42], [6.4, 0.12, 130]);
      for (const side of [-1, 1]) mesh(scene, box, 0xd9d2c0, [side * 3.35, -0.1, -42], [0.3, 0.3, 130]);
      const pine = merge([[C(0.18, 0.25, 1), 0x6b4426, 0, 0.5, 0], [C(0, 1.1, 1.6), 0x2f6b3a, 0, 1.6, 0], [C(0, 0.85, 1.4), 0x3b8147, 0, 2.4, 0]]);
      const rock = merge([[new THREE.DodecahedronGeometry(0.7), 0x8b8f94, 0, 0.1, 0]]);
      const scenery = [];
      for (let i = 0; i < 24; i++) {
        for (const side of [-1, 1]) {
          const tree = new THREE.Mesh((i + side) % 4 ? pine : rock, vmat);
          tree.position.set(side * (5 + (i % 3)), -0.25, -i * 4);
          tree.scale.setScalar(0.8 + (i % 4) * 0.15);
          scene.add(tree);
          scenery.push(tree);
        }
        scenery.push(mesh(scene, box, 0xf2ead6, [0, -0.12, -i * 4], [0.12, 0.03, 1.6]));
      }

      const troops = Array.from({ length: MAX_TROOPS }, () => {
        const s = soldier(blue);
        scene.add(s);
        return s;
      });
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
        scene.remove(level);
        level = new THREE.Group();
        scene.add(level);
        objects = [];
        data.rows.forEach((row) => {
          const group = new THREE.Group();
          [["left", -1.6], ["right", 1.6]].forEach(([side, x]) => {
            const gate = row[side], color = gate.t === "-" ? 0xd63c45 : 0x1f9d62;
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
            group.add(panel);
          });
          level.add(group);
          objects.push({ group, at: row.at, row });
        });
        fading = [];
        const line = new THREE.Group();
        for (let i = 0; i < 16; i++)
          for (let j = 0; j < 3; j++) mesh(line, box, (i + j) % 2 ? 0x111111 : 0xffffff, [-3 + i * 0.4, -0.11, j * 0.4], [0.4, 0.04, 0.4]);
        for (const side of [-1, 1]) {
          mesh(line, tube, 0xdddddd, [side * 3.4, 1.8, 0], [0.14, 3.8, 0.14]);
          mesh(line, box, 0xd63c45, [side * 2.9, 3.3, 0], [0.9, 0.55, 0.05]);
        }
        mesh(line, box, 0xe2b23c, [0, 3.75, 0], [6.8, 0.2, 0.2]);
        level.add(line);
        objects.push({ group: line, at: data.end - 2 });
        const castle = new THREE.Group();
        mesh(castle, box, 0xaeb5c2, [0, 1.5, -3], [7, 3, 1.4]);
        for (const side of [-1, 1]) {
          mesh(castle, box, 0x858b9a, [side * 3.2, 2.2, -3], [1.4, 4.4, 1.5]);
          mesh(castle, cone, 0x9e3e38, [side * 3.2, 5.1, -3], [1.1, 1.4, 1.1]).rotation.y = Math.PI / 4;
        }
        const enemy = soldier(red);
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
      };
      world.current = { build, renderer };
      if (game.current.data) build(game.current.data);

      let last = Date.now();
      const frame = () => {         const g = game.current, now = Date.now(), dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        if (g.state === "play") {
          const before = g.dist;
          g.dist += SPEED * dt;
          g.x += (g.target - g.x) * Math.min(1, dt * 12);
          scenery.forEach((s) => { s.position.z += SPEED * dt; if (s.position.z > 14) s.position.z -= 96; });
          for (const o of objects) {
            if (o.row && before < o.at && g.dist >= o.at) {
              const side = g.x < 0 ? 0 : 1, gate = side ? o.row.right : o.row.left;
              const old = g.count;
              g.count = apply(g.count, gate);
              const good = g.count >= old;
              fading.push({ panel: o.group.children[side], t: 0 });
              o.group.children[1 - side].visible = false;
              burst = 0; burstX = side ? 1.6 : -1.6;
              play(good ? "good" : "bad");
              setPop({ text: gate.t + gate.v, good });
              popAnim.setValue(0);
              Animated.timing(popAnim, { toValue: 1, duration: 800, useNativeDriver: true }).start();
              if (g.count === 0) g.state = "lost";
            }
          }
          if (g.state === "play" && g.dist >= g.data.end - 2) {
            g.state = g.count >= g.data.boss ? "won" : "lost";
            if (g.state === "won") world.current.enemy.visible = false;
          }
          if (g.state !== "play" || Math.floor(before) !== Math.floor(g.dist)) sync();
        }
        objects.forEach((o) => { o.group.position.z = START_Z - (o.at - g.dist); });
        troops.forEach((s, i) => {
          s.visible = i < g.count;
          const r = 0.27 * Math.sqrt(i), a = i * 2.4; // تشكيلة دائرية
          const step = g.state === "play" ? Math.sin(now / 90 + i) : 0;
          s.userData.legs[0].rotation.x = step * 0.7;
          s.userData.legs[1].rotation.x = -step * 0.7;
          s.position.set(g.x + Math.cos(a) * r, g.state === "play" ? Math.abs(Math.sin(now / 90 + i)) * 0.07 : 0,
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
          b.visible = burst < 0.8;
          b.position.set(burstX + Math.cos(a) * v * burst, 1.3 + Math.sin(a) * v * burst - 6 * burst * burst, START_Z);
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

  const { state, count, level, boss, progress } = ui;
  const t = T[cfg.lang];
  const button = (label, onPress, color = "#1d8b55") => (
    <Pressable style={[s.button, { backgroundColor: color }]} onPress={onPress}>
      <Text style={s.text}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={s.root}>
      <StatusBar hidden />
      <GLView style={StyleSheet.absoluteFill} onContextCreate={create} />
      <View style={StyleSheet.absoluteFill} {...pan.current.panHandlers} />
      <View style={s.hud} pointerEvents="none">
        <Text style={s.stat}>⚔ {count}</Text>
        <Text style={s.stat}>{t.level} {state === "menu" ? cfg.level : level} · {progress}%</Text>
        <Text style={s.stat}>👑 {boss}</Text>
      </View>
      {pop && state === "play" && (
        <Animated.Text pointerEvents="none" style={[s.pop, { color: pop.good ? "#7dff9b" : "#ff6b6b",
          opacity: popAnim.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
          transform: [{ translateY: popAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -90] }) }] }]}>
          {pop.text}
        </Animated.Text>
      )}
      {error && <Text style={s.error}>{error}</Text>}
      {state !== "play" && (
        <Animated.View style={[s.panel, state === "won" && s.won, state === "lost" && s.lost, { transform: [{ scale: panelAnim }] }]}>
          {options ? (
            <>
              <Text style={s.title}>{t.settings}</Text>
              {button(`${t.sound} ${cfg.sound ? "🔊" : "🔇"}`, () => change({ sound: !cfg.sound }), "#31507d")}
              {button(`${t.music} ${cfg.music ? "🎵" : "🔇"}`, () => change({ music: !cfg.music }), "#31507d")}
              {button(t.lang, () => change({ lang: { ar: "en", en: "fr", fr: "ar" }[cfg.lang] }), "#31507d")}
              {button(t.close, () => setOptions(false))}
            </>
          ) : (
            <>
              <Text style={s.icon}>{state === "won" ? "🏆" : state === "lost" ? "💀" : "🏰"}</Text>
              <Text style={s.title}>{state === "menu" ? "KINGDOM CLASH" : state === "won" ? t.win : t.lose}</Text>
              {state === "won" && <Text style={s.title}>{count >= boss * 1.5 ? "⭐⭐⭐" : count >= boss * 1.2 ? "⭐⭐" : "⭐"}</Text>}
              <Text style={s.text}>{state === "menu" ? t.tip : `${t.army}: ${count}   ⚔   ${t.boss}: ${boss}`}</Text>
              {button(!ready ? t.load : state === "menu" ? t.play : state === "won" ? t.next : t.retry,
                () => start(state === "menu" ? cfg.level : state === "won" ? level + 1 : level))}
              {button(`⚙ ${t.settings}`, () => setOptions(true), "#31507d")}
            </>
          )}
        </Animated.View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#91cbe0" },
  hud: { position: "absolute", top: 40, left: 14, right: 14, flexDirection: "row", justifyContent: "space-between" },
  stat: { color: "white", fontSize: 17, fontWeight: "900", backgroundColor: "#14243dcc", padding: 10, borderRadius: 12 },
  won: { borderWidth: 4, borderColor: "#ffd54a" },
  lost: { borderWidth: 4, borderColor: "#d63c45" },
  icon: { fontSize: 56 },
  pop: { position: "absolute", top: "55%", alignSelf: "center", fontSize: 52, fontWeight: "900", textShadowColor: "#000", textShadowRadius: 8 },
  panel: { position: "absolute", left: 30, right: 30, top: "20%", padding: 22, borderRadius: 20, backgroundColor: "#14243dee", alignItems: "center", gap: 14 },
  title: { color: "#ffdf65", fontSize: 30, fontWeight: "900" },
  text: { color: "white", fontSize: 16, fontWeight: "bold", textAlign: "center" },
  button: { backgroundColor: "#1d8b55", paddingVertical: 14, paddingHorizontal: 34, borderRadius: 14 },
  error: { position: "absolute", bottom: 30, left: 16, right: 16, color: "white", backgroundColor: "#a52d35", padding: 10 },
});
