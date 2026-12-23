import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame } from "remotion";
import { NAVY, YELLOW, OFF, GREEN, RED, TURF, FONT, useSp, Caption, Sub, Phone, Bowler, Stumps } from "./AppExplainer";
import type { HScene } from "./House";

// Scenes added Dec 2026: the single camera spot (one tripod 1-2 m behind the stumps at the
// bowler's end) drawn simply, plus a hook scene whose words are on screen from frame 0.

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const MESH = "rgba(125,143,174,.22)";

// Words visible on the very first frame (no fade), big punchy question, optional emoji + player
export const HookScene: React.FC<{ s: HScene }> = ({ s }) => {
  const f = useCurrentFrame();
  const punch = 1 + 0.06 * Math.exp(-f / 5) * Math.cos(f / 1.6);
  const shake = f < 10 ? Math.sin(f * 2.4) * (10 - f) * 1.4 : 0;
  const parts = (s.text ?? "").split("*");
  const pulse = 0.5 + 0.5 * Math.sin(f / 3);
  return (
    <>
      {s.actor && (
        <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
          <rect x={0} y={1640} width={1080} height={280} fill={TURF} opacity={0.6} />
          <circle cx={540} cy={1330} r={300 + 12 * pulse} fill={RED} opacity={0.12} />
          {s.actor === "bowler"
            ? <Bowler x={500} y={1640} h={560} arm={0.2 + 0.1 * Math.sin(f / 5)} color={OFF} width={18} />
            : <BatterFront x={540} y={1640} h={560} lift={1.05 + 0.05 * Math.sin(f / 5)} />}
        </svg>
      )}
      <div style={{ position: "absolute", top: 230, left: 50, right: 50, textAlign: "center", fontFamily: FONT, fontWeight: 900, fontSize: (s.text ?? "").length > 30 ? 96 : 116, lineHeight: 1.04, color: OFF, transform: `translateX(${shake}px) scale(${punch})`, textShadow: "0 8px 30px rgba(0,0,0,.5)" }}>
        {parts.map((p, i) => <span key={i} style={{ color: i % 2 ? YELLOW : OFF }}>{p}</span>)}
      </div>
      {s.label && <div style={{ position: "absolute", top: s.actor ? 700 : 820, left: 0, right: 0, textAlign: "center", fontSize: 170, transform: `scale(${0.9 + 0.1 * pulse})` }}>{s.label}</div>}
      {s.sub && <Sub text={s.sub} top={s.actor ? 920 : 1120} delay={6} size={60} color={YELLOW} />}
    </>
  );
};

// Batter facing the camera (seen from behind the bowler's stumps)
const BatterFront: React.FC<{ x: number; y: number; h: number; lift?: number; color?: string }> = ({ x, y, h, lift = 0.3, color = OFF }) => {
  const k = h / 100;
  return (
    <g transform={`translate(${x},${y}) scale(${k})`} stroke={color} strokeWidth={7 / k * (k > 2 ? 2.2 : 1)} strokeLinecap="round" fill="none">
      <circle cx={0} cy={-90} r={10} fill={color} />
      <line x1={0} y1={-79} x2={0} y2={-44} />
      <line x1={0} y1={-44} x2={-14} y2={0} /><line x1={0} y1={-44} x2={14} y2={0} />
      <line x1={0} y1={-72} x2={10} y2={-56} /><line x1={0} y1={-72} x2={-6} y2={-56} />
      <g transform={`translate(6,-56) rotate(${160 - lift * 120})`}><line x1={0} y1={0} x2={0} y2={40} stroke={YELLOW} /></g>
    </g>
  );
};

// Bowler seen from behind: back to camera, bowling arm windmills over
const BowlerBack: React.FC<{ x: number; y: number; h: number; arm: number }> = ({ x, y, h, arm }) => {
  const k = h / 100;
  const a = -40 + arm * 260;
  return (
    <g transform={`translate(${x},${y}) scale(${k})`} stroke={OFF} strokeWidth={4} strokeLinecap="round" fill="none">
      <circle cx={0} cy={-90} r={11} fill={OFF} />
      <line x1={0} y1={-78} x2={0} y2={-42} />
      <line x1={0} y1={-42} x2={-14} y2={0} /><line x1={0} y1={-42} x2={16} y2={-6} />
      <line x1={0} y1={-72} x2={-26} y2={-96} />
      <g transform={`translate(0,-72) rotate(${a})`}><line x1={0} y1={0} x2={0} y2={-36} /></g>
    </g>
  );
};

// Top-down net lane: ONE tripod 1-2 m behind the stumps at the bowler's end, filming down the pitch.
// items[] (optional) pop in as chips under the lane, e.g. ["Bowling 1×", "Batting 3×"]
export const SetupScene: React.FC<{ s: HScene }> = ({ s }) => {
  const f = useCurrentFrame();
  const lane = useSp(0, 14, 160);
  const cone = interpolate(f, [10, 30], [0, 1], clamp);
  const drop = spring({ frame: f - 6, fps: 30, config: { damping: 9, stiffness: 160 } });
  const brk = interpolate(f, [24, 40], [0, 1], clamp);
  const L = 330, R = 750, T = 400, B = 1600, cx = 540, bowlStumps = 1360, tripodY = 1500;
  return (
    <>
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <g opacity={lane} transform={`translate(0 ${(1 - lane) * 80})`}>
          <rect x={L} y={T} width={R - L} height={B - T} rx={16} fill="#0b1626" stroke="#7d8fae" strokeWidth={6} />
          {Array.from({ length: 10 }).map((_, i) => <line key={`v${i}`} x1={L + i * 42} y1={T} x2={L + i * 42} y2={B} stroke={MESH} strokeWidth={3} />)}
          {Array.from({ length: 29 }).map((_, i) => <line key={`h${i}`} x1={L} y1={T + i * 42} x2={R} y2={T + i * 42} stroke={MESH} strokeWidth={3} />)}
          <rect x={cx - 90} y={T + 60} width={180} height={bowlStumps - T - 20} fill="#c9b27a" opacity={0.6} />
          {[T + 120, bowlStumps - 40].map((yy) => <line key={yy} x1={cx - 140} y1={yy} x2={cx + 140} y2={yy} stroke="white" strokeWidth={6} />)}
          {[T + 90, bowlStumps].map((yy) => [-16, 0, 16].map((dx) => <circle key={`${yy}${dx}`} cx={cx + dx} cy={yy} r={9} fill={OFF} />))}
          <circle cx={cx} cy={T + 150} r={22} fill={OFF} />
          <text x={cx + 40} y={T + 160} fill={OFF} fontFamily="Montserrat, sans-serif" fontWeight={800} fontSize={40}>Batter</text>
        </g>
        <polygon points={`${cx},${tripodY - 40} ${cx - 140 * cone},${T + 70} ${cx + 140 * cone},${T + 70}`} fill={YELLOW} opacity={0.16 * cone} />
        <line x1={cx} y1={tripodY - 40} x2={cx} y2={tripodY - 40 - (tripodY - T - 110) * cone} stroke={YELLOW} strokeWidth={6} strokeDasharray="18 14" opacity={0.8} />
        <g transform={`translate(${cx} ${tripodY}) scale(${drop})`}>
          <circle r={86} fill={YELLOW} opacity={0.2 + 0.08 * Math.sin(f / 4)} />
          {[[-46, 52], [46, 52], [0, 62]].map(([dx, dy], i) => <line key={i} x1={0} y1={0} x2={dx} y2={dy} stroke={OFF} strokeWidth={9} strokeLinecap="round" />)}
          <rect x={-26} y={-58} width={52} height={86} rx={12} fill={NAVY} stroke={YELLOW} strokeWidth={8} />
          <circle cy={-40} r={7} fill={RED} />
        </g>
        <g opacity={brk} stroke={GREEN} strokeWidth={7} strokeLinecap="round">
          <line x1={R + 50} y1={bowlStumps} x2={R + 50} y2={bowlStumps + (tripodY - bowlStumps) * brk} />
          <line x1={R + 30} y1={bowlStumps} x2={R + 70} y2={bowlStumps} />
          {brk > 0.95 && <line x1={R + 30} y1={tripodY} x2={R + 70} y2={tripodY} />}
        </g>
        <text x={R + 90} y={(bowlStumps + tripodY) / 2 + 18} fill={GREEN} fontFamily="Montserrat, sans-serif" fontWeight={900} fontSize={52} opacity={brk}>1–2 m</text>
        <text x={L - 30} y={tripodY + 16} textAnchor="end" fill={YELLOW} fontFamily="Montserrat, sans-serif" fontWeight={900} fontSize={54} opacity={drop}>Tripod</text>
        <text x={L - 30} y={bowlStumps + 14} textAnchor="end" fill={OFF} fontFamily="Montserrat, sans-serif" fontWeight={800} fontSize={44} opacity={lane}>Stumps</text>
      </svg>
      {s.text && <Caption text={s.text} top={130} size={84} />}
      {(s.items ?? []).map((t, i) => {
        const sp = spring({ frame: f - 34 - i * 8, fps: 30, config: { damping: 12 } });
        const n = (s.items ?? []).length;
        const w = 420, gap = 40, x0 = (1080 - (n * w + (n - 1) * gap)) / 2;
        return <div key={t} style={{ position: "absolute", top: 1700, left: x0 + i * (w + gap), width: w, padding: "22px 0", borderRadius: 60, textAlign: "center", background: i === s.pick! - 1 ? YELLOW : "#1c2c48", color: i === s.pick! - 1 ? NAVY : OFF, border: "3px solid #2f4470", fontFamily: FONT, fontWeight: 900, fontSize: 50, transform: `scale(${sp})` }}>{t}</div>;
      })}
      {s.sub && !s.items && <Sub text={s.sub} top={1720} delay={30} size={56} color={YELLOW} />}
    </>
  );
};

// The phone's view from behind the bowler's stumps: down the pitch to the batter.
// actor bowler = 1× (bowler runs in past the stumps and bowls); batter = zooms to 3× on the batter.
export const BehindScene: React.FC<{ s: HScene }> = ({ s }) => {
  const f = useCurrentFrame();
  const ph = useSp(0);
  const bat = s.actor === "batter";
  const zoom = bat ? interpolate(f, [14, 34], [1, 2.6], clamp) : 1;
  const lined = f > 24;
  const rec = f > 38;
  const loop = (f - 30) % 48;
  const run = bat ? 0 : interpolate(loop, [0, 22], [0, 1], clamp);
  const arm = bat ? 0 : interpolate(loop, [16, 26], [0, 1], clamp);
  const fly = interpolate(loop, [24, 42], [0, 1], clamp);
  const W = 690, farY = 560, nearY = 1470, cx = 345;
  const ballX = cx + 20 - 20 * fly, ballY = (bat ? 900 : 1080) + (farY - 40 - (bat ? 900 : 1080)) * fly;
  const hit = f > 30 && loop > 40;
  return (
    <>
      <Caption text={s.text ?? "Film it from *behind the stumps*"} top={110} size={80} />
      <div style={{ transform: `scale(${0.85 + 0.15 * ph})`, opacity: ph }}>
        <Phone x={170} y={400} w={740}>
          <AbsoluteFill style={{ background: "linear-gradient(#22385e 0%, #2a4a74 30%, #14304f 30%)" }} />
          <svg width={W} height={1475} viewBox={`0 0 ${W} 1475`} style={{ position: "absolute", inset: 0 }}>
            <g transform={`translate(${cx} ${farY + 60}) scale(${zoom}) translate(${-cx} ${-(farY + 60)})`}>
              {/* net walls converging down the lane */}
              <polygon points={`0,${nearY} 250,${farY - 140} 440,${farY - 140} ${W},${nearY}`} fill="#0b1626" />
              {Array.from({ length: 12 }).map((_, i) => <line key={`l${i}`} x1={i * 26} y1={nearY - i * 74} x2={250} y2={farY - 140} stroke={MESH} strokeWidth={3} />)}
              {Array.from({ length: 12 }).map((_, i) => <line key={`r${i}`} x1={W - i * 26} y1={nearY - i * 74} x2={440} y2={farY - 140} stroke={MESH} strokeWidth={3} />)}
              {Array.from({ length: 9 }).map((_, i) => { const t = i / 9; const yy = farY - 140 + (nearY - farY + 140) * t * t; const half = 95 + (345 - 95) * t * t; return <line key={`h${i}`} x1={cx - half} y1={yy} x2={cx + half} y2={yy} stroke={MESH} strokeWidth={3} />; })}
              <polygon points={`${cx - 190},${nearY} ${cx - 48},${farY} ${cx + 48},${farY} ${cx + 190},${nearY}`} fill={TURF} />
              <polygon points={`${cx - 120},${nearY} ${cx - 30},${farY} ${cx + 30},${farY} ${cx + 120},${nearY}`} fill="#c9b27a" opacity={0.7} />
              <line x1={cx - 60} y1={farY + 22} x2={cx + 60} y2={farY + 22} stroke="white" strokeWidth={4} />
              <Stumps x={cx} y={farY} h={58} color={OFF} />
              <BatterFront x={cx + 24} y={farY + 6} h={120} lift={hit ? 1 : 0.35 + 0.4 * fly} />
              {f > 30 && fly > 0 && fly < 1 && <circle cx={ballX} cy={ballY} r={14 - 8 * fly} fill={RED} />}
            </g>
            {!bat && <BowlerBack x={190 + run * 110} y={1330 - run * 200} h={380 - run * 140} arm={arm} />}
            {/* see-through guide outline of the near stumps, then the real ones */}
            <g opacity={0.7}><Stumps x={cx} y={1470} h={300} color={lined ? GREEN : YELLOW} dashed /></g>
            <g transform={`translate(${lined ? 0 : interpolate(f, [0, 24], [80, 0], clamp)} 0)`} opacity={0.9}><Stumps x={cx} y={1470} h={300} color={OFF} /></g>
          </svg>
          <div style={{ position: "absolute", top: 118, left: 0, right: 0, textAlign: "center" }}>
            <span style={{ fontFamily: FONT, fontWeight: 800, fontSize: 34, padding: "12px 26px", borderRadius: 40, background: lined ? GREEN : "rgba(0,0,0,.55)", color: lined ? NAVY : OFF }}>{lined ? "✓ Lined up" : "Behind the stumps"}</span>
          </div>
          <div style={{ position: "absolute", top: 200, right: 40, padding: "10px 22px", borderRadius: 30, background: YELLOW, color: NAVY, fontFamily: FONT, fontWeight: 900, fontSize: 44 }}>{bat && zoom > 1.8 ? "3×" : "1×"}</div>
          {rec && <div style={{ position: "absolute", top: 206, left: 40, fontFamily: FONT, fontWeight: 900, fontSize: 40, color: RED, opacity: f % 30 < 20 ? 1 : 0.3 }}>● REC</div>}
        </Phone>
      </div>
      {s.sub && <Sub text={s.sub} top={1770} delay={20} size={54} color={YELLOW} />}
    </>
  );
};

// Thin progress bar across the top of the whole video
export const ProgressBar: React.FC<{ total: number }> = ({ total }) => {
  const f = useCurrentFrame();
  return <div style={{ position: "absolute", top: 0, left: 0, height: 14, width: `${(100 * f) / total}%`, background: YELLOW, boxShadow: "0 0 18px rgba(242,183,5,.6)" }} />;
};
