import { useRef, useState } from 'react';
import type { JoystickVector } from '../../game/seven-stones/types';

interface VirtualJoystickProps {
  onMove: (vector: JoystickVector) => void;
}

const OUTER_RADIUS = 48;
const MAX_KNOB_OFFSET = 32;

export function VirtualJoystick({ onMove }: VirtualJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);

  const updateFromClientPoint = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const dx = clientX - centerX;
    const dy = clientY - centerY;
    const dist = Math.hypot(dx, dy);

    if (dist === 0) {
      setKnobOffset({ x: 0, y: 0 });
      onMove({ x: 0, y: 0 });
      return;
    }

    const clampedDist = Math.min(dist, MAX_KNOB_OFFSET);
    const nx = dx / dist;
    const ny = dy / dist;

    setKnobOffset({ x: nx * clampedDist, y: ny * clampedDist });
    onMove({
      x: (nx * clampedDist) / MAX_KNOB_OFFSET,
      y: (ny * clampedDist) / MAX_KNOB_OFFSET,
    });
  };

  const resetStick = () => {
    activePointerId.current = null;
    setIsActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMove({ x: 0, y: 0 });
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="ভার্চুয়াল জয়স্টিক — খেলোয়াড় নড়াচড়া করুন"
      className={`relative flex touch-none select-none items-center justify-center rounded-full border-2 transition ${
        isActive
          ? 'border-marigold-400 bg-paddy-950/60'
          : 'border-white/55 bg-paddy-950/40'
      } backdrop-blur-xs`}
      style={{ width: OUTER_RADIUS * 2, height: OUTER_RADIUS * 2 }}
      onPointerDown={(event) => {
        event.stopPropagation();
        activePointerId.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        setIsActive(true);
        updateFromClientPoint(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (activePointerId.current !== event.pointerId) return;
        event.stopPropagation();
        updateFromClientPoint(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (activePointerId.current !== event.pointerId) return;
        event.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(event) => {
        if (activePointerId.current !== event.pointerId) return;
        resetStick();
      }}
    >
      {/* Subtle directional cross marks */}
      <span className="pointer-events-none absolute top-1.5 text-[10px] font-bold text-white/60">
        ▲
      </span>
      <span className="pointer-events-none absolute bottom-1.5 text-[10px] font-bold text-white/60">
        ▼
      </span>
      <span className="pointer-events-none absolute left-2 text-[10px] font-bold text-white/60">
        ◀
      </span>
      <span className="pointer-events-none absolute right-2 text-[10px] font-bold text-white/60">
        ▶
      </span>

      {/* Movable thumb knob */}
      <div
        className="pointer-events-none h-10 w-10 rounded-full border-2 border-cream-50 bg-gradient-to-br from-marigold-400 to-terracotta-600 shadow-lg"
        style={{
          transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
        }}
      />
    </div>
  );
}
