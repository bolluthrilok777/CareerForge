'use client';

import React, { useEffect, useRef } from 'react';

interface SparkParticle {
  t: number;
  speed: number;
  arcOffset: number;
  size: number;
  isAmber: boolean;
  alpha: number;
}

export default function CinematicBridgeBg() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });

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
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const particleCount = width < 768 ? 26 : 48;
    const particles: SparkParticle[] = Array.from({ length: particleCount }, (_, i) => ({
      t: i / particleCount,
      speed: 0.0014 + (i % 5) * 0.00035,
      arcOffset: ((i % 7) - 3) * 14,
      size: 1.4 + (i % 3) * 0.85,
      isAmber: i % 3 === 0,
      alpha: 0.45 + (i % 4) * 0.14,
    }));

    let time = 0;

    const drawFrame = () => {
      time += 0.012;
      const ptr = pointerRef.current;
      ptr.x += (ptr.targetX - ptr.x) * 0.05;
      ptr.y += (ptr.targetY - ptr.y) * 0.05;

      ctx.clearRect(0, 0, width, height);

      const parallaxX = ptr.x * 24;
      const parallaxY = ptr.y * 16;

      // 1. Receding 3D Perspective Light-Grid Floor
      const horizonY = height * 0.56 + parallaxY * 0.35;
      const floorBottomY = height + 40;
      const vanishX = width * 0.5 + parallaxX * 0.6;

      ctx.save();
      const gridLines = width < 768 ? 10 : 16;
      for (let i = -gridLines; i <= gridLines; i++) {
        const spread = i / gridLines;
        const bottomX = vanishX + spread * width * 1.45;
        const grad = ctx.createLinearGradient(vanishX, horizonY, bottomX, floorBottomY);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
        grad.addColorStop(0.35, 'rgba(99, 102, 241, 0.09)');
        grad.addColorStop(1, 'rgba(6, 182, 212, 0.18)');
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
        const alpha = Math.min(0.18, eased * 0.22);
        ctx.strokeStyle = `rgba(99, 102, 241, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      ctx.restore();

      // 2. Glowing "Career Bridge" Nodes & Luminous Particle Stream
      const nodeLeft = {
        x: width * (width < 768 ? 0.14 : 0.16) + parallaxX * 0.45,
        y: height * 0.44 + parallaxY * 0.45,
      };
      const nodeRight = {
        x: width * (width < 768 ? 0.86 : 0.84) + parallaxX * 0.45,
        y: height * 0.32 + parallaxY * 0.45,
      };
      const ctrl = {
        x: width * 0.5 + parallaxX * 0.7,
        y: height * 0.18 + Math.sin(time * 0.7) * 14 + parallaxY * 0.3,
      };

      // Subtle glowing bridge arc
      const arcGrad = ctx.createLinearGradient(nodeLeft.x, nodeLeft.y, nodeRight.x, nodeRight.y);
      arcGrad.addColorStop(0, 'rgba(34, 211, 238, 0.18)');
      arcGrad.addColorStop(0.5, 'rgba(99, 102, 241, 0.24)');
      arcGrad.addColorStop(1, 'rgba(245, 158, 11, 0.28)');
      ctx.strokeStyle = arcGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(nodeLeft.x, nodeLeft.y);
      ctx.quadraticCurveTo(ctrl.x, ctrl.y, nodeRight.x, nodeRight.y);
      ctx.stroke();

      // Draw endpoint nodes
      [
        { pos: nodeLeft, color: 'rgba(34, 211, 238, 0.5)' },
        { pos: nodeRight, color: 'rgba(245, 158, 11, 0.55)' },
      ].forEach(({ pos, color }) => {
        const glow = ctx.createRadialGradient(pos.x, pos.y, 0, pos.x, pos.y, 34);
        glow.addColorStop(0, color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 34, 0, Math.PI * 2);
        ctx.fill();
      });

      // Flowing spark particles along the bridge
      particles.forEach((p) => {
        if (!prefersReducedMotion) {
          p.t = (p.t + p.speed) % 1;
        }
        const t = p.t;
        const inv = 1 - t;
        const px = inv * inv * nodeLeft.x + 2 * inv * t * ctrl.x + t * t * nodeRight.x;
        const py =
          inv * inv * nodeLeft.y +
          2 * inv * t * (ctrl.y + p.arcOffset) +
          t * t * nodeRight.y;

        ctx.fillStyle = p.isAmber
          ? `rgba(251, 191, 36, ${p.alpha})`
          : `rgba(56, 189, 248, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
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

      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
}
