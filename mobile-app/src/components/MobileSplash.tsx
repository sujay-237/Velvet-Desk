import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

interface MobileSplashProps {
  onComplete: () => void;
}

/**
 * Animation #2: Liquid Merlot Ink Drop & Diagonal Champagne Curtain Split (2.4s)
 *  0.0s - 0.7s: #6B2737 drop falls from top edge, hits center, ripples into compass ring
 *  0.7s - 1.5s: Compass ring morphs into "VelvetDesk" serif wordmark while two #E5D6CA silk panels part diagonally
 *  1.5s - 2.4s: Dashboard sharpens & widgets settle underneath
 */
export const MobileSplash: React.FC<MobileSplashProps> = ({ onComplete }) => {
  const [phase, setPhase] = useState<'drop' | 'split' | 'settle' | 'done'>('drop');

  useEffect(() => {
    const t1 = window.setTimeout(() => setPhase('split'), 700);
    const t2 = window.setTimeout(() => setPhase('settle'), 1500);
    const t3 = window.setTimeout(() => {
      setPhase('done');
      onComplete();
    }, 2400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [onComplete]);

  if (phase === 'done') return null;

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-50 overflow-hidden pointer-events-none"
        initial={{ opacity: 1 }}
        animate={{ opacity: phase === 'settle' ? 0 : 1 }}
        transition={{ duration: 0.55, delay: phase === 'settle' ? 0.35 : 0, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Top-left Diagonal Champagne Silk Curtain */}
        <motion.div
          className="absolute inset-0 bg-ivory"
          initial={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' }}
          animate={
            phase === 'drop'
              ? { clipPath: 'polygon(0 0, 100% 0, 0 100%, 0 100%)' }
              : { clipPath: 'polygon(-110% -110%, 0% -110%, -110% 0%, -110% 0%)' }
          }
          transition={{ duration: 0.8, ease: [0.65, 0, 0.35, 1] }}
        >
          <div className="absolute inset-0 bg-champagne/55" />
        </motion.div>

        {/* Bottom-right Diagonal Champagne Silk Curtain */}
        <motion.div
          className="absolute inset-0 bg-champagne"
          initial={{ clipPath: 'polygon(100% 0, 100% 0, 100% 100%, 0 100%)' }}
          animate={
            phase === 'drop'
              ? { clipPath: 'polygon(100% 0, 100% 0, 100% 100%, 0 100%)' }
              : { clipPath: 'polygon(210% 100%, 210% 100%, 210% 210%, 100% 210%)' }
          }
          transition={{ duration: 0.8, ease: [0.65, 0, 0.35, 1] }}
        />

        {/* Seam accent line along the diagonal split */}
        <motion.div
          className="absolute inset-0 flex items-center justify-center"
          animate={{ opacity: phase === 'settle' ? 0 : 1 }}
          transition={{ duration: 0.45 }}
        >
          {/* 0.0 - 0.7s Liquid Merlot Ink Drop */}
          <motion.div
            className="absolute w-3.5 h-5 rounded-full bg-merlot shadow-md"
            style={{ borderRadius: '50% 50% 50% 50% / 60% 60% 40% 40%' }}
            initial={{ y: '-48vh', scaleY: 1.5, scaleX: 0.75, opacity: 1 }}
            animate={
              phase === 'drop'
                ? { y: ['-48vh', '0vh'], scaleY: [1.5, 0.7], scaleX: [0.75, 1.3], opacity: [1, 1] }
                : { y: 0, scale: 0, opacity: 0 }
            }
            transition={{ duration: 0.42, ease: [0.45, 0, 0.9, 0.55] }}
          />

          {/* Impact Ripple -> Geometric Compass Ring */}
          <motion.svg
            width="160"
            height="160"
            viewBox="0 0 160 160"
            className="absolute"
            initial={{ scale: 0.1, opacity: 0 }}
            animate={
              phase === 'drop'
                ? { scale: [0.15, 1.05], opacity: [0, 1], rotate: [0, 45] }
                : { scale: 1.35, opacity: 0, rotate: 90 }
            }
            transition={{ duration: 0.55, delay: phase === 'drop' ? 0.34 : 0, ease: [0.16, 1, 0.3, 1] }}
          >
            <circle cx="80" cy="80" r="62" fill="none" stroke="#6B2737" strokeWidth="1.4" strokeDasharray="4 4" />
            <circle cx="80" cy="80" r="46" fill="none" stroke="#B09B8D" strokeWidth="1" />
            <path d="M80 10 L83 77 L150 80 L83 83 L80 150 L77 83 L10 80 L77 77 Z" fill="none" stroke="#6B2737" strokeWidth="1.2" />
          </motion.svg>

          {/* 0.7s - 1.5s Split-Editorial Serif Reveal */}
          <motion.div
            className="relative z-10 flex flex-col items-center text-center px-6"
            initial={{ opacity: 0, scale: 0.88, letterSpacing: '0.32em' }}
            animate={
              phase === 'drop'
                ? { opacity: 0, scale: 0.88 }
                : phase === 'split'
                ? { opacity: 1, scale: 1, letterSpacing: '0.12em' }
                : { opacity: 0, scale: 1.06, y: -12 }
            }
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="w-12 h-12 rounded-full border border-taupe bg-ivory/95 flex items-center justify-center mb-3 shadow-editorial">
              <span className="font-serif text-2xl font-bold text-merlot">V</span>
            </div>
            <h1 className="font-serif text-3xl font-semibold text-obsidian tracking-wider">
              VelvetDesk
            </h1>
            <p className="mt-1.5 text-[11px] uppercase tracking-[0.26em] text-driftwood font-medium">
              Editorial Desk Console
            </p>
          </motion.div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
