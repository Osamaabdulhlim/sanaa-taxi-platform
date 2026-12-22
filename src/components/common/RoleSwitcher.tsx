import { useEffect, useRef, useState } from 'react';
import { GripVertical, Layers, X } from 'lucide-react';
import type { AppRole } from '../../RootRouter';

interface RoleSwitcherProps {
  activeRole: AppRole;
  onNavigate: (role: AppRole) => void;
}

const ROLES: ReadonlyArray<{ id: AppRole; label: string }> = [
  { id: 'driver', label: 'السائق' },
  { id: 'passenger', label: 'الراكب' },
  { id: 'admin', label: 'الأدمن' },
];

const TOP_BOUND = 72;
const BOTTOM_MARGIN = 112;

function clampTop(y: number): number {
  if (typeof window === 'undefined') return 148;
  const maxTop = Math.max(TOP_BOUND, window.innerHeight - BOTTOM_MARGIN);
  return Math.min(Math.max(y, TOP_BOUND), maxTop);
}

/**
 * مبدّل أدوار عائم وصغير لوضع المحاكاة فقط (mock).
 * قابل للطي والسحب عمودياً حتى لا يحجب الشريط السفلي أو أزرار الخريطة.
 */
export default function RoleSwitcher({ activeRole, onNavigate }: RoleSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [topPx, setTopPx] = useState(() => clampTop(148));
  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startTop: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const handleResize = () => setTopPx((prev) => clampTop(prev));
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startTop: topPx,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const deltaY = e.clientY - drag.startY;
    if (Math.abs(deltaY) > 5) {
      drag.moved = true;
    }
    if (drag.moved) {
      setTopPx(clampTop(drag.startTop + deltaY));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>, toggleOnClick: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasMoved = drag.moved;
    dragRef.current = null;
    if (!wasMoved && toggleOnClick) {
      setIsOpen((prev) => !prev);
    }
  };

  const activeLabel = ROLES.find((r) => r.id === activeRole)?.label ?? 'السائق';

  return (
    <div
      dir="rtl"
      className="fixed left-2 z-[900] select-none"
      style={{ top: `${topPx}px` }}
    >
      {isOpen ? (
        <div className="flex items-center gap-1 rounded-2xl border border-slate-700/80 bg-[#1E293B]/95 p-1 text-white shadow-lg backdrop-blur-sm">
          <button
            type="button"
            aria-label="سحب مبدّل الأدوار"
            title="اسحب لتحريك الشريط عمودياً"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => handlePointerUp(e, false)}
            onPointerCancel={(e) => handlePointerUp(e, false)}
            className="flex h-8 w-6 cursor-grab items-center justify-center rounded-lg text-slate-400 touch-none hover:bg-slate-700/70 hover:text-white active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <div className="flex items-center gap-0.5">
            {ROLES.map((role) => {
              const isActive = role.id === activeRole;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => {
                    onNavigate(role.id);
                    setIsOpen(false);
                  }}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                    isActive
                      ? 'bg-[#FACC15] text-[#1E293B] shadow-xs'
                      : 'text-slate-200 hover:bg-slate-700/80 hover:text-white'
                  }`}
                >
                  {role.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="إغلاق مبدّل الأدوار"
            onClick={() => setIsOpen(false)}
            className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-300 transition hover:bg-slate-700/80 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          aria-label="تبديل الدور (وضع المحاكاة)"
          title="اسحب عمودياً أو اضغط لتبديل الدور"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => handlePointerUp(e, true)}
          onPointerCancel={(e) => handlePointerUp(e, false)}
          className="flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#1E293B]/92 px-2.5 py-1.5 text-[11px] font-bold text-[#FACC15] shadow-md backdrop-blur-sm touch-none transition hover:bg-[#1E293B]"
        >
          <Layers className="h-3.5 w-3.5" />
          <span className="text-white">{activeLabel}</span>
        </button>
      )}
    </div>
  );
}
