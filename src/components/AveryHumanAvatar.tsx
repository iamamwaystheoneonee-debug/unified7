import React, { useEffect, useRef, useState } from 'react';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'talking';

export interface VisemeFrame {
  viseme: 'rest' | 'a' | 'e' | 'i' | 'o' | 'u' | 'mbp' | 'fv' | 'th' | 'sz';
  intensity: number;
}

interface AveryHumanAvatarProps {
  state: AvatarState;
  size?: 'sm' | 'md' | 'lg' | 'full';
  interactive?: boolean;
}

export default function AveryHumanAvatar({
  state = 'idle',
  size = 'md',
  interactive = true
}: AveryHumanAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!interactive) return;
    const handleMouseMove = (e: MouseEvent) => {
      setMousePos({
        x: (e.clientX / window.innerWidth - 0.5) * 2,
        y: (e.clientY / window.innerHeight - 0.5) * 2
      });
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [interactive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let frame = 0;
    let blinkTimer = 0;
    let isBlinking = false;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;

    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      // Micro-gestures & breathing
      const breath = Math.sin(frame * 0.04) * 2.5;
      const headTilt = Math.sin(frame * 0.02) * 0.04;
      const thinkingTilt = state === 'thinking' ? Math.sin(frame * 0.08) * 0.08 : 0;

      // Realistic Talking Mouth Dynamics (Viseme Cycling)
      const talkingWave = Math.sin(frame * 0.4);
      const mouthOpenness = state === 'talking' ? (Math.abs(talkingWave) * 16 + 2) : 0;
      const mouthWidthMod = state === 'talking' ? Math.cos(frame * 0.2) * 4 : 0;

      // Eye Blinking logic
      blinkTimer++;
      if (blinkTimer > 200) {
        isBlinking = true;
        if (blinkTimer > 212) {
          isBlinking = false;
          blinkTimer = 0;
        }
      }

      ctx.save();
      ctx.translate(centerX + mousePos.x * 4, centerY + breath + mousePos.y * 3);
      ctx.rotate(headTilt + thinkingTilt + mousePos.x * 0.03);

      // --- 1. Realistic Background Glow ---
      const glowGrad = ctx.createRadialGradient(0, 0, 35, 0, 0, 115);
      if (state === 'listening') {
        glowGrad.addColorStop(0, 'rgba(244, 63, 94, 0.45)');
        glowGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
      } else if (state === 'talking') {
        glowGrad.addColorStop(0, 'rgba(99, 102, 241, 0.5)');
        glowGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
      } else if (state === 'thinking') {
        glowGrad.addColorStop(0, 'rgba(59, 130, 246, 0.4)');
        glowGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
      } else {
        glowGrad.addColorStop(0, 'rgba(99, 102, 241, 0.2)');
        glowGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
      }
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 115, 0, Math.PI * 2);
      ctx.fill();

      // --- 2. Hair Back ---
      ctx.fillStyle = '#1e1b4b'; // Deep dark violet hair
      ctx.beginPath();
      ctx.ellipse(0, -8, 70, 78, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- 3. Face Contour & Shading ---
      const skinGrad = ctx.createLinearGradient(0, -65, 0, 65);
      skinGrad.addColorStop(0, '#fde68a'); // Warm Realistic Porcelain Skin
      skinGrad.addColorStop(0.7, '#fcd34d');
      skinGrad.addColorStop(1, '#f59e0b');

      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.ellipse(0, 4, 49, 58, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cheek Blush
      ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
      ctx.beginPath();
      ctx.ellipse(-27, 15, 13, 8, 0, 0, Math.PI * 2);
      ctx.ellipse(27, 15, 13, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- 4. Eyebrows (Expressive) ---
      const browY = -20 + (state === 'thinking' ? -4 : state === 'listening' ? -2 : 0);
      ctx.strokeStyle = '#312e81';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';

      // Left Brow
      ctx.beginPath();
      ctx.moveTo(-33, browY + 2);
      ctx.quadraticCurveTo(-21, browY - 5, -8, browY - 1);
      ctx.stroke();

      // Right Brow
      ctx.beginPath();
      ctx.moveTo(8, browY - 1);
      ctx.quadraticCurveTo(21, browY - 5, 33, browY + 2);
      ctx.stroke();

      // --- 5. Eyes & Interactive Pupil Tracking ---
      const eyeY = -4;
      const eyeSpacing = 23;

      // Left Eye
      ctx.save();
      ctx.translate(-eyeSpacing, eyeY);
      drawInteractiveEye(ctx, isBlinking, state, frame, mousePos);
      ctx.restore();

      // Right Eye
      ctx.save();
      ctx.translate(eyeSpacing, eyeY);
      drawInteractiveEye(ctx, isBlinking, state, frame, mousePos);
      ctx.restore();

      // --- 6. Nose ---
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(4, 14, -2, 16);
      ctx.stroke();

      // --- 7. Realistic Lip-Synced Mouth ---
      const mouthY = 29;
      ctx.save();
      ctx.translate(0, mouthY);

      if (state === 'talking') {
        // Outer Lips
        ctx.fillStyle = '#be123c';
        ctx.beginPath();
        ctx.ellipse(0, 0, 14 + mouthWidthMod, 4 + mouthOpenness, 0, 0, Math.PI * 2);
        ctx.fill();

        // Inner Teeth / Tongue detail
        if (mouthOpenness > 6) {
          ctx.fillStyle = '#ffffff'; // Top Teeth
          ctx.fillRect(-8, -mouthOpenness + 2, 16, 3);
          ctx.fillStyle = '#f43f5e'; // Tongue
          ctx.beginPath();
          ctx.ellipse(0, mouthOpenness - 3, 6, 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Upper Lip Contour
        ctx.strokeStyle = '#881337';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-15 - mouthWidthMod, 0);
        ctx.quadraticCurveTo(0, -5, 15 + mouthWidthMod, 0);
        ctx.stroke();
      } else if (state === 'listening') {
        // Attentive smile
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-13, -1);
        ctx.quadraticCurveTo(0, 9, 13, -1);
        ctx.stroke();
      } else {
        // Gentle realistic smile
        ctx.strokeStyle = '#9f1239';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-12, 0);
        ctx.quadraticCurveTo(0, 6, 12, 0);
        ctx.stroke();
      }
      ctx.restore();

      // --- 8. Front Hair / Bangs ---
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.moveTo(-52, -36);
      ctx.quadraticCurveTo(-16, -62, 0, -32);
      ctx.quadraticCurveTo(16, -62, 52, -36);
      ctx.quadraticCurveTo(36, -72, -36, -72);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [state, mousePos]);

  const sizeClasses = {
    sm: 'w-16 h-16',
    md: 'w-32 h-32',
    lg: 'w-48 h-48',
    full: 'w-64 h-64 sm:w-80 sm:h-80'
  }[size];

  return (
    <div className={`relative flex items-center justify-center ${sizeClasses}`}>
      <canvas
        ref={canvasRef}
        width={240}
        height={240}
        className="w-full h-full drop-shadow-2xl select-none cursor-pointer"
      />
      {state === 'listening' && (
        <span className="absolute bottom-1 bg-rose-600 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-lg animate-pulse">
          Listening...
        </span>
      )}
      {state === 'talking' && (
        <span className="absolute bottom-1 bg-indigo-600 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-lg animate-bounce">
          Avery Speaking
        </span>
      )}
    </div>
  );
}

function drawInteractiveEye(
  ctx: CanvasRenderingContext2D,
  isBlinking: boolean,
  state: AvatarState,
  frame: number,
  mousePos: { x: number; y: number }
) {
  if (isBlinking) {
    ctx.strokeStyle = '#312e81';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.quadraticCurveTo(0, 3, 9, 0);
    ctx.stroke();
    return;
  }

  // Sclera (White)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(0, 0, 9.5, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pupil/Iris Tracking Offset
  let irisOffsetX = mousePos.x * 2.2;
  let irisOffsetY = mousePos.y * 1.5;

  if (state === 'thinking') {
    irisOffsetX = Math.sin(frame * 0.08) * 3.5;
    irisOffsetY = -2.2;
  } else if (state === 'listening') {
    irisOffsetY += 1;
  }

  // Iris (Sapphire Blue)
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(irisOffsetX, irisOffsetY, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Pupil (Deep slate)
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(irisOffsetX, irisOffsetY, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Specular Reflection Light Highlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(irisOffsetX - 1.6, irisOffsetY - 1.6, 1.3, 0, Math.PI * 2);
  ctx.arc(irisOffsetX + 1.2, irisOffsetY + 1.2, 0.7, 0, Math.PI * 2);
  ctx.fill();

  // Eyelash Contour
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-11, -2);
  ctx.quadraticCurveTo(0, -9, 11, -2);
  ctx.stroke();
}
