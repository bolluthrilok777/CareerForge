'use client';

import React, { useEffect, useRef } from 'react';

interface BridgePulse {
  t: number;
  speed: number;
  arcOffset: number;
  size: number;
  isAmber: boolean;
  alpha: number;
  trailLen: number;
}

interface DepthStar {
  x: number;
  y: number;
  depth: 0 | 1 | 2; // 0: far, 1: mid, 2: near
  size: number;
  alpha: number;
  vx: number;
  vy: number;
  isAmber: boolean;
}

export default function CinematicBridgeBg() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0, clientX: 0, clientY: 0, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pointerRef.current.targetX = (e.clientX / Math.max(width, 1) - 0.5) * 2;
      pointerRef.current.targetY = (e.clientY / Math.max(height, 1) - 0.5) * 2;
      pointerRef.current.clientX = e.clientX;
      pointerRef.current.clientY = e.clientY;
      pointerRef.current.active = true;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const isMobile = width < 768;

    // Multi-depth star/spark field (near, mid, far)
    const starCount = isMobile ? 36 : 72;
    const stars: DepthStar[] = Array.from({ length: starCount }, (_, i) => {
      const depth = (i % 3) as 0 | 1 | 2;
      const speedScale = depth === 2 ? 0.28 : depth === 1 ? 0.16 : 0.08;
      return {
        x: ((i * 197) % 1000) / 1000,
        y: ((i * 331) % 1000) / 1000,
        depth,
        size: depth === 2 ? 1.8 : depth === 1 ? 1.2 : 0.8,
        alpha: depth === 2 ? 0.55 : depth === 1 ? 0.35 : 0.2,
        vx: (i % 2 === 0 ? 1 : -1) * speedScale * 0.0004,
        vy: -speedScale * 0.00035,
        isAmber: i % 5 === 0,
      };
    });

    // Luminous bridge pulses
    const pulseCount = isMobile ? 18 : 34;
    const pulses: BridgePulse[] = Array.from({ length: pulseCount }, (_, i) => ({
      t: i / pulseCount,
      speed: 0.0016 + (i % 5) * 0.00042,
      arcOffset: ((i % 7) - 3) * 14,
      size: 1.6 + (i % 3) * 0.9,
      isAmber: i % 3 === 0,
      alpha: 0.55 + (i % 4) * 0.12,
      trailLen: 0.025 + (i % 3) * 0.012,
    }));

    let time = 0;

    const getBridgePoint = (
      t: number,
      arcOffset: number,
      left: { x: number; y: number },
      ctrl: { x: number; y: number },
      right: { x: number; y: number }
    ) => {
      const inv = 1 - t;
      return {
        x: inv * inv * left.x + 2 * inv * t * ctrl.x + t * t * right.x,
        y: inv * inv * left.y + 2 * inv * t * (ctrl.y + arcOffset) + t * t * right.y,
      };
    };

    const drawFrame = () => {
      time += 0.012;
      const ptr = pointerRef.current;
      ptr.x += (ptr.targetX - ptr.x) * 0.06;
      ptr.y += (ptr.targetY - ptr.y) * 0.06;

      if (spotlightRef.current && ptr.active && !prefersReducedMotion) {
        spotlightRef.current.style.opacity = '1';
        spotlightRef.current.style.transform = `translate3d(${ptr.clientX - 240}px, ${ptr.clientY - 240}px, 0)`;
      }

      ctx.clearRect(0, 0, width, height);

      const breatheX = prefersReducedMotion ? 0 : Math.sin(time * 0.45) * 10;
      const breatheY = prefersReducedMotion ? 0 : Math.cos(time * 0.35) * 8;
      const parallaxX = ptr.x * 26 + breatheX;
      const parallaxY = ptr.y * 18 + breatheY;

      // 1. Multi-depth parallax star/spark particles
      stars.forEach((s) => {
        if (!prefersReducedMotion) {
          s.x = (s.x + s.vx + 1) % 1;
          s.y = (s.y + s.vy + 1) % 1;
        }
        const depthFactor = s.depth === 2 ? 1.0 : s.depth === 1 ? 0.55 : 0.25;
        const px = s.x * width + parallaxX * depthFactor;
        const py = s.y * height + parallaxY * depthFactor;
        ctx.fillStyle = s.isAmber
          ? `rgba(251, 191, 36, ${s.alpha})`
          : `rgba(148, 163, 184, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fill();
      });

      // 2. Slow floating translucent 3D orbital light rings
      const rings = [
        {
          cx: width * 0.72 + parallaxX * 0.3,
          cy: height * 0.26 + parallaxY * 0.3,
          rx: isMobile ? 95 : 165,
          ry: isMobile ? 34 : 58,
          rot: -0.28 + Math.sin(time * 0.25) * 0.06,
          color: 'rgba(56, 189, 248, 0.14)',
        },
        {
          cx: width * 0.24 + parallaxX * 0.22,
          cy: height * 0.42 + parallaxY * 0.22,
          rx: isMobile ? 80 : 140,
          ry: isMobile ? 28 : 48,
          rot: 0.22 + Math.cos(time * 0.2) * 0.05,
          color: 'rgba(245, 158, 11, 0.12)',
        },
      ];

      rings.forEach((ring) => {
        ctx.save();
        ctx.translate(ring.cx, ring.cy);
        ctx.rotate(ring.rot);
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, ring.rx, ring.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      // 3. Receding 3D Perspective Light-Grid Floor
      const horizonY = height * 0.56 + parallaxY * 0.35;
      const floorBottomY = height + 40;
      const vanishX = width * 0.5 + parallaxX * 0.6;

      ctx.save();
      const gridLines = isMobile ? 10 : 16;
      for (let i = -gridLines; i <= gridLines; i++) {
        const spread = i / gridLines;
        const bottomX = vanishX + spread * width * 1.45;
        const grad = ctx.createLinearGradient(vanishX, horizonY, bottomX, floorBottomY);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        grad.addColorStop(0.35, 'rgba(99, 102, 241, 0.1)');
        grad.addColorStop(1, 'rgba(6, 182, 212, 0.2)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(bottomX, floorBottomY);
        ctx.stroke();
      }

      const depthRows = 10;
      const scrollPhase = prefersReducedMotion ? 0 : (time * 0.35) % 1;
      for (let r = 0; r < depthRows; r++) {
        const raw = (r + scrollPhase) / depthRows;
        const eased = raw * raw;
        const y = horizonY + eased * (floorBottomY - horizonY);
        const alpha = Math.min(0.2, eased * 0.24);
        ctx.strokeStyle = `rgba(99, 102, 241, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();

      // 4. Glowing "Career Bridge" Trajectory + Anchor Halos + Energy Pulses
      const nodeLeft = {
        x: width * (isMobile ? 0.12 : 0.15) + parallaxX * 0.45,
        y: height * 0.44 + parallaxY * 0.45,
      };
      const nodeRight = {
        x: width * (isMobile ? 0.88 : 0.85) + parallaxX * 0.45,
        y: height * 0.3 + parallaxY * 0.45,
      };
      const ctrl = {
        x: width * 0.5 + parallaxX * 0.7,
        y: height * 0.16 + Math.sin(time * 0.7) * 14 + parallaxY * 0.3,
      };

      const arcGrad = ctx.createLinearGradient(nodeLeft.x, nodeLeft.y, nodeRight.x, nodeRight.y);
      arcGrad.addColorStop(0, 'rgba(34, 211, 238, 0.22)');
      arcGrad.addColorStop(0.5, 'rgba(99, 102, 241, 0.28)');
      arcGrad.addColorStop(1, 'rgba(245, 158, 11, 0.32)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(nodeLeft.x, nodeLeft.y);
      ctx.quadraticCurveTo(ctrl.x, ctrl.y, nodeRight.x, nodeRight.y);
      ctx.stroke();

      // Soft glowing anchor halos
      [
        { pos: nodeLeft, color: 'rgba(34, 211, 238, 0.55)', r: 44 },
        { pos: nodeRight, color: 'rgba(245, 158, 11, 0.6)', r: 48 },
      ].forEach(({ pos, color, r }) => {
        const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, r);
        glow.addColorStop(0, color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Energy spark pulses with trails
      pulses.forEach((p) => {
        if (!prefersReducedMotion) {
          p.t = (p.t + p.speed) % 1;
        }
        const head = getBridgePoint(p.t, p.arcOffset, nodeLeft, ctrl, nodeRight);
        const tailT = Math.max(0, p.t - p.trailLen);
        const tail = getBridgePoint(tailT, p.arcOffset, nodeLeft, ctrl, nodeRight);

        const trailGrad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
        trailGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        trailGrad.addColorStop(
          1,
          p.isAmber ? `rgba(251, 191, 36, ${p.alpha})` : `rgba(56, 189, 248, ${p.alpha})`
        );

        ctx.strokeStyle = trailGrad;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(head.x, head.y);
        ctx.stroke();

        ctx.fillStyle = p.isAmber
          ? `rgba(253, 224, 71, ${Math.min(1, p.alpha + 0.2)})`
          : `rgba(125, 211, 252, ${Math.min(1, p.alpha + 0.2)})`;
        ctx.beginPath();
        ctx.arc(head.x, head.y, p.size * 0.75, 0, Math.PI * 2);
        ctx.fill();
      });

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none"
      style={{
        background: 'linear-gradient(180deg, #050811 0%, #0A1022 55%, #050811 100%)',
        perspective: '1200px',
      }}
    >
      {/* Volumetric Radial Ambient Glows */}
      <div
        className="absolute -top-36 -left-24 w-[520px] h-[520px] rounded-full blur-[130px] opacity-30"
        style={{ background: 'radial-gradient(circle, #4f46e5 0%, transparent 70%)' }}
      />
      <div
        className="absolute top-1/4 -right-28 w-[460px] h-[460px] rounded-full blur-[130px] opacity-25"
        style={{ background: 'radial-gradient(circle, #06b6d4 0%, transparent 70%)' }}
      />
      <div
        className="absolute -bottom-32 left-1/3 w-[480px] h-[480px] rounded-full blur-[140px] opacity-20"
        style={{ background: 'radial-gradient(circle, #f59e0b 0%, transparent 70%)' }}
      />

      {/* Cursor-Reactive Volumetric Spotlight on Desktop */}
      <div
        ref={spotlightRef}
        className="hidden md:block absolute top-0 left-0 w-[480px] h-[480px] rounded-full blur-[110px] opacity-0 transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(circle, rgba(56,189,248,0.16) 0%, rgba(245,158,11,0.08) 45%, transparent 70%)',
          willChange: 'transform',
        }}
      />

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}
