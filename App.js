import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, PanResponder, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { GLView } from "expo-gl";
import * as THREE from "three";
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

export default function App() {
  const { width } = useWindowDimensions();
  const game = useRef({ state: "menu", x: 0, target: 0, dist: 0, count: 1, level: 1 });
  const raf = useRef(null);
  const world = useRef(null);
  const [ui, setUi] = useState({ state: "menu", count: 1, level: 1, boss: 0, progress: 0 });
  const [error, setError] = useState(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  const sync = () => {
    const g = game.current;
    setUi({ state: g.state, count: g.count, level: g.level, boss: g.data?.boss ?? 0,
      progress: Math.min(100, Math.floor((g.dist / (g.data?.end ?? 1)) * 100)) });
  };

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

  const create = (gl) => {
    try {
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const canvas = { width: w, height: h, clientWidth: w, clientHeight: h, style: {},
        addEventListener() {}, removeEventListener() {}, getContext: () => gl };
      const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
      renderer.setSize(w, h, false);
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
      const soldier = (color) => {
        const s = new THREE.Group();
        mesh(s, tube, color, [0, 0.35, 0], [0.22, 0.6, 0.22]);
        mesh(s, ball, 0xf0c49b, [0, 0.82, 0], [0.17, 0.17, 0.17]);
        return s;
      };

      mesh(scene, box, 0xc8a36a, [0, -0.4, -42], [30, 0.3, 120]);
      mesh(scene, box, 0x82705b, [0, -0.2, -42], [6.4, 0.12, 120]);
      const scenery = [];
      for (let i = 0; i < 24; i++)
        for (const side of [-1, 1])
          scenery.push(mesh(scene, ball, i % 2 ? 0xd8b879 : 0xb98d50, [side * 6.5, -0.4, -i * 4], [2, 0.8, 2.2]));

      const troops = Array.from({ length: MAX_TROOPS }, () => {
        const s = soldier(0x2877df);
        scene.add(s);
        return s;
      });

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
            mesh(panel, box, color, [0, 1.3, 0], [2.9, 2.2, 0.1], { transparent: true, opacity: 0.65 });
            label(panel, gate.t + gate.v);
            panel.children.slice(1).forEach((m) => { m.position.y += 1.3; });
            group.add(panel);
          });
          level.add(group);
          objects.push({ group, at: row.at, row });
        });
        const castle = new THREE.Group();
        mesh(castle, box, 0xaeb5c2, [0, 1.5, -3], [7, 3, 1.4]);
        for (const side of [-1, 1]) {
          mesh(castle, box, 0x858b9a, [side * 3.2, 2.2, -3], [1.4, 4.4, 1.5]);
          mesh(castle, cone, 0x9e3e38, [side * 3.2, 5.1, -3], [1.1, 1.4, 1.1]).rotation.y = Math.PI / 4;
        }
        const enemy = soldier(0xa52d35);
        enemy.scale.setScalar(2.4);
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

      let last = Date.now();
      const render = () => {
        raf.current = requestAnimationFrame(render); // الحلقة ما كتوقفش، باش تخدم إعادة اللعب
        const g = game.current, now = Date.now(), dt = Math.min((now - last) / 1000, 0.05);
        last = now;
        if (g.state === "play") {
          const before = g.dist;
          g.dist += SPEED * dt;
          g.x += (g.target - g.x) * Math.min(1, dt * 12);
          scenery.forEach((s) => { s.position.z += SPEED * dt; if (s.position.z > 14) s.position.z -= 96; });
          for (const o of objects) {
            if (o.row && before < o.at && g.dist >= o.at) {
              g.count = apply(g.count, g.x < 0 ? o.row.left : o.row.right);
              o.group.visible = false;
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
          s.position.set(g.x + Math.cos(a) * r, g.state === "play" ? Math.abs(Math.sin(now / 90 + i)) * 0.12 : 0,
            START_Z + Math.sin(a) * r);
        });
        renderer.render(scene, camera);
        gl.endFrameEXP();
      };
      render();
    } catch (e) {
      setError(String(e?.message ?? e));
    }
  };

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    world.current?.renderer.dispose();
  }, []);

  const { state, count, level, boss, progress } = ui;
  return (
    <View style={s.root}>
      <StatusBar hidden />
      <GLView style={StyleSheet.absoluteFill} onContextCreate={create} />
      <View style={StyleSheet.absoluteFill} {...pan.current.panHandlers} />
      <View style={s.hud} pointerEvents="none">
        <Text style={s.stat}>⚔ {count}</Text>
        <Text style={s.stat}>المرحلة {level} · {progress}%</Text>
        <Text style={s.stat}>👑 {boss}</Text>
      </View>
      {error && <Text style={s.error}>خطأ في الرسوميات: {error}</Text>}
      {state !== "play" && (
        <View style={s.panel}>
          <Text style={s.title}>
            {state === "menu" ? "KINGDOM CLASH" : state === "won" ? "🏆 انتصار!" : "💀 خسرتي"}
          </Text>
          <Text style={s.text}>اسحب يميناً ويساراً، اختار أحسن بوابة، واجمع جيشاً قد الزعيم أو أكبر.</Text>
          <Pressable style={s.button} onPress={() => start(state === "won" ? level + 1 : level)}>
            <Text style={s.text}>{state === "menu" ? "ابدأ ▶" : state === "won" ? "المرحلة التالية" : "عاود ↻"}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#91cbe0" },
  hud: { position: "absolute", top: 40, left: 14, right: 14, flexDirection: "row", justifyContent: "space-between" },
  stat: { color: "white", fontSize: 17, fontWeight: "900", backgroundColor: "#14243dcc", padding: 10, borderRadius: 12 },
  panel: { position: "absolute", left: 30, right: 30, top: "30%", padding: 22, borderRadius: 20, backgroundColor: "#14243dee", alignItems: "center", gap: 14 },
  title: { color: "#ffdf65", fontSize: 30, fontWeight: "900" },
  text: { color: "white", fontSize: 16, fontWeight: "bold", textAlign: "center" },
  button: { backgroundColor: "#1d8b55", paddingVertical: 14, paddingHorizontal: 34, borderRadius: 14 },
  error: { position: "absolute", bottom: 30, left: 16, right: 16, color: "white", backgroundColor: "#a52d35", padding: 10 },
});
