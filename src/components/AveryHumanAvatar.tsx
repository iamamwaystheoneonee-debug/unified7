import React, { useEffect, useRef, useState } from 'react';
import { VisemeType, speakWithAvery } from '../lib/avery-voice-engine';
import { averyAudioEffects } from '../lib/avery-audio-effects';

export type AvatarState = 'idle' | 'listening' | 'thinking' | 'talking';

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
  const [targetMouse, setTargetMouse] = useState({ x: 0, y: 0 });
  const activeVisemeRef = useRef<VisemeType>('rest');

  // Listen to live viseme boundary events from avery-voice-engine
  useEffect(() => {
    const handleViseme = (e: Event) => {
      const custom = e as CustomEvent<{ viseme: VisemeType }>;
      if (custom.detail?.viseme) {
        activeVisemeRef.current = custom.detail.viseme;
      }
    };
    window.addEventListener('avery-viseme-event', handleViseme);
    return () => window.removeEventListener('avery-viseme-event', handleViseme);
  }, []);

  // Smooth mouse tracking interpolation
  useEffect(() => {
    if (!interactive) return;
    const handleMouseMove = (e: MouseEvent) => {
      setTargetMouse({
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

    // Smooth Damped Mouse Position
    let currentX = 0;
    let currentY = 0;

    // Saccadic eye movement timers
    let saccadeTimer = 0;
    let saccadeOffsetX = 0;
    let saccadeOffsetY = 0;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;

    const render = () => {
      frame++;
      ctx.clearRect(0, 0, width, height);

      // Smooth Easing on Mouse Follow
      currentX += (targetMouse.x - currentX) * 0.08;
      currentY += (targetMouse.y - currentY) * 0.08;

      // Conversational Motion: Head Nodding & Micro Gestures
      const breath = Math.sin(frame * 0.04) * 2.5;
      const headTilt = Math.sin(frame * 0.02) * 0.04;
      const headNod = state === 'talking' ? Math.sin(frame * 0.15) * 3.5 : 0;
      const hairSway = Math.sin(frame * 0.03) * 1.5;
      const thinkingTilt = state === 'thinking' ? Math.sin(frame * 0.08) * 0.08 : 0;

      // Saccade Micro-Eye Movements
      saccadeTimer++;
      if (saccadeTimer > 110) {
        saccadeOffsetX = (Math.random() - 0.5) * 1.8;
        saccadeOffsetY = (Math.random() - 0.5) * 1.2;
        if (saccadeTimer > 125) {
          saccadeTimer = 0;
        }
      }

      // Natural Blinking Curve
      blinkTimer++;
      if (blinkTimer > 210) {
        isBlinking = true;
        if (blinkTimer > 224) {
          isBlinking = false;
          blinkTimer = 0;
        }
      }

      ctx.save();
      ctx.translate(centerX + currentX * 4, centerY + breath + headNod + currentY * 3);
      ctx.rotate(headTilt + thinkingTilt + currentX * 0.03);

      // --- 1. Background Ambient Glow Ring ---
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
        glowGrad.addColorStop(0, 'rgba(99, 102, 241, 0.22)');
        glowGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
      }
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 115, 0, Math.PI * 2);
      ctx.fill();

      // --- 2. Audio Equalizer Wave Ring ---
      if (state === 'talking' || state === 'listening') {
        const bars = 20;
        const ringRadius = 100;
        ctx.strokeStyle = state === 'talking' ? 'rgba(99, 102, 241, 0.85)' : 'rgba(244, 63, 94, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';

        for (let b = 0; b < bars; b++) {
          const angle = (b / bars) * Math.PI * 2;
          const waveAmp = Math.abs(Math.sin(frame * 0.25 + b * 0.6)) * (state === 'talking' ? 13 : 8);
          const x1 = Math.cos(angle) * ringRadius;
          const y1 = Math.sin(angle) * ringRadius;
          const x2 = Math.cos(angle) * (ringRadius + waveAmp);
          const y2 = Math.sin(angle) * (ringRadius + waveAmp);

          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }

      // --- 3. Hair Back & Volumetric Shading ---
      ctx.fillStyle = '#1e1b4b'; // Deep dark violet hair
      ctx.beginPath();
      ctx.ellipse(hairSway, -8, 71, 80, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- 4. Ears ---
      ctx.fillStyle = '#fde68a';
      ctx.beginPath();
      ctx.ellipse(-50, 4, 7, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(50, 4, 7, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- 5. Face Contour & Subsurface Skin Gradient ---
      const skinGrad = ctx.createLinearGradient(0, -65, 0, 65);
      skinGrad.addColorStop(0, '#fffbeb'); // Bright natural forehead light
      skinGrad.addColorStop(0.4, '#fde68a'); // Warm Realistic Skin
      skinGrad.addColorStop(0.85, '#fcd34d');
      skinGrad.addColorStop(1, '#f59e0b'); // Jaw shadow

      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.ellipse(0, 4, 49, 58, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cheek Blush
      ctx.fillStyle = 'rgba(244, 114, 182, 0.26)';
      ctx.beginPath();
      ctx.ellipse(-27, 16, 13, 8, 0, 0, Math.PI * 2);
      ctx.ellipse(27, 16, 13, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // --- 6. Eyebrows (Expressive Conversational Motion) ---
      const browY = -20 + (state === 'thinking' ? -4 : state === 'listening' ? -2 : state === 'talking' ? Math.sin(frame * 0.1) * 1.6 : 0);
      ctx.strokeStyle = '#312e81';
      ctx.lineWidth = 3.2;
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

      // --- 7. Eyes & Micro-Saccade Iris Shading ---
      const eyeY = -4;
      const eyeSpacing = 23;

      // Left Eye
      ctx.save();
      ctx.translate(-eyeSpacing, eyeY);
      drawConversationalEye(ctx, isBlinking, state, frame, { x: currentX, y: currentY }, saccadeOffsetX, saccadeOffsetY);
      ctx.restore();

      // Right Eye
      ctx.save();
      ctx.translate(eyeSpacing, eyeY);
      drawConversationalEye(ctx, isBlinking, state, frame, { x: currentX, y: currentY }, saccadeOffsetX, saccadeOffsetY);
      ctx.restore();

      // --- 8. Nose & Highlight ---
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(4, 14, -2, 16);
      ctx.stroke();

      // --- 9. Phoneme Viseme Mouth Morphing ---
      const mouthY = 29;
      ctx.save();
      ctx.translate(0, mouthY);

      if (state === 'talking') {
        const viseme = activeVisemeRef.current;
        drawVisemeMouth(ctx, viseme, frame);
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

      // --- 10. Hair Bangs & Swaying Highlights ---
      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.moveTo(-52 + hairSway, -36);
      ctx.quadraticCurveTo(-16, -62, 0, -32);
      ctx.quadraticCurveTo(16, -62, 52 + hairSway, -36);
      ctx.quadraticCurveTo(36, -72, -36, -72);
      ctx.closePath();
      ctx.fill();

      // Hair Highlight Strand
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-28 + hairSway, -55);
      ctx.quadraticCurveTo(-10, -42, 5, -34);
      ctx.stroke();

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => cancelAnimationFrame(animationFrameId);
  }, [state, targetMouse]);

  const handleAvatarClick = () => {
    if (!interactive) return;
    averyAudioEffects.playResponseChime();
    speakWithAvery('Hi! I am Avery. I am right here listening.', {
      persona: 'warm'
    });
  };

  const sizeClasses = {
    sm: 'w-16 h-16',
    md: 'w-32 h-32',
    lg: 'w-48 h-48',
    full: 'w-64 h-64 sm:w-80 sm:h-80'
  }[size];

  return (
    <div
      onClick={handleAvatarClick}
      className={`relative flex items-center justify-center ${sizeClasses}`}
      title="Click to interact with Avery"
    >
      <img
        src="/avery-avatar.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full rounded-full object-cover"
      />
      <canvas
        ref={canvasRef}
        width={240}
        height={240}
        className="relative z-10 h-full w-full drop-shadow-2xl select-none cursor-pointer transition-transform hover:scale-105 active:scale-95"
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

function drawConversationalEye(
  ctx: CanvasRenderingContext2D,
  isBlinking: boolean,
  state: AvatarState,
  frame: number,
  mousePos: { x: number; y: number },
  saccadeX: number,
  saccadeY: number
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

  // Pupil/Iris Tracking Offset with Damped Mouse & Micro-Saccades
  let irisOffsetX = mousePos.x * 2.2 + saccadeX;
  let irisOffsetY = mousePos.y * 1.5 + saccadeY;

  if (state === 'thinking') {
    irisOffsetX = Math.sin(frame * 0.08) * 3.5;
    irisOffsetY = -2.2;
  } else if (state === 'listening') {
    irisOffsetY += 0.8;
  }

  // Iris (Multi-Layer Sapphire Radial Gradient)
  const irisGrad = ctx.createRadialGradient(irisOffsetX, irisOffsetY, 1, irisOffsetX, irisOffsetY, 5);
  irisGrad.addColorStop(0, '#60a5fa'); // Light blue center highlight
  irisGrad.addColorStop(0.5, '#2563eb'); // Royal sapphire
  irisGrad.addColorStop(1, '#1e40af'); // Deep blue edge

  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(irisOffsetX, irisOffsetY, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Pupil
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(irisOffsetX, irisOffsetY, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Dual Specular Light Highlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(irisOffsetX - 1.6, irisOffsetY - 1.6, 1.4, 0, Math.PI * 2);
  ctx.arc(irisOffsetX + 1.2, irisOffsetY + 1.2, 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Eyelash Contour
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(-11, -2);
  ctx.quadraticCurveTo(0, -9, 11, -2);
  ctx.stroke();
}

function drawVisemeMouth(ctx: CanvasRenderingContext2D, viseme: VisemeType, frame: number) {
  const osc = Math.abs(Math.sin(frame * 0.3)) * 6;

  ctx.fillStyle = '#be123c';
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 2;

  switch (viseme) {
    case 'a':
      // Open Wide 'Ah'
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 10 + osc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-7, -8, 14, 3);
      break;

    case 'e':
      // Wide Smile 'Eh'
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 5 + osc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-9, -3, 18, 2);
      break;

    case 'o':
    case 'u':
      // Rounded 'Oh / Oo'
      ctx.beginPath();
      ctx.ellipse(0, 0, 7 + osc * 0.4, 9 + osc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'mbp':
      // Closed Lips 'M/B/P'
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.quadraticCurveTo(0, -2, 12, 0);
      ctx.stroke();
      break;

    case 'fv':
      // 'F/V' Lower Lip Contact
      ctx.beginPath();
      ctx.ellipse(0, 1, 11, 4 + osc * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-6, -2, 12, 2.5);
      ctx.stroke();
      break;

    default:
      // General Speech Modulation
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 6 + osc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (osc > 3) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-7, -4, 14, 2);
      }
      break;
  }
}
