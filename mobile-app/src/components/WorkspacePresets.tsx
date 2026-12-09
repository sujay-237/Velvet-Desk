import React, { useState } from 'react';
import { BookOpen, Check, Code2, Users } from 'lucide-react';
import { WorkspacePreset } from '../types/protocol';

interface WorkspacePresetsProps {
  presets: WorkspacePreset[];
  onActivate: (presetId: string) => void;
}

function presetIcon(id: string) {
  if (id === 'coding') return <Code2 className="w-4 h-4" />;
  if (id === 'study') return <BookOpen className="w-4 h-4" />;
  return <Users className="w-4 h-4" />;
}

const WaxSealCard: React.FC<{
  preset: WorkspacePreset;
  isStamped: boolean;
  onActivate: () => void;
}> = React.memo(({ preset, isStamped, onActivate }) => {
  const [bleed, setBleed] = useState<{ x: number; y: number; key: number } | null>(null);

  const handlePress = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setBleed({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      key: Date.now(),
    });
    onActivate();
  };

  return (
    <button
      type="button"
      onPointerDown={handlePress}
      className="relative overflow-hidden ivory-card rounded-2xl p-2.5 text-left flex items-center justify-between gap-2 w-full active:scale-[0.98] transition-transform"
    >
      {bleed && (
        <span
          key={bleed.key}
          className="animate-ripple-ring pointer-events-none absolute w-10 h-10 rounded-full bg-bronze/35"
          style={{ left: bleed.x - 20, top: bleed.y - 20 }}
        />
      )}

      <div className="relative z-10 flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg sakura-tint border border-sakura/60 flex items-center justify-center text-merlot shrink-0">
          {presetIcon(preset.id)}
        </div>
        <div className="min-w-0">
          <div className="font-serif text-xs font-semibold text-obsidian truncate">
            {preset.label.replace(' Mode', '')}
          </div>
          <div className="text-[9px] text-driftwood truncate">{preset.description}</div>
        </div>
      </div>

      <div
        className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-transform duration-200 ${
          isStamped
            ? 'merlot-silk text-paper border-merlot scale-105'
            : 'bg-champagne text-driftwood border-taupe/45 scale-90 opacity-60'
        }`}
      >
        <Check className="w-3 h-3" />
      </div>
    </button>
  );
});

export const WorkspacePresets: React.FC<WorkspacePresetsProps> = React.memo(
  ({ presets, onActivate }) => {
    const [activePreset, setActivePreset] = useState<string>('');

    return (
      <div className="editorial-card rounded-3xl p-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-[0.2em] text-driftwood font-semibold">
            Workspace Presets
          </span>
          <span className="text-[10px] font-mono text-bronze font-semibold">ONE-TAP</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {presets.map((p) => (
            <WaxSealCard
              key={p.id}
              preset={p}
              isStamped={activePreset === p.id}
              onActivate={() => {
                setActivePreset(p.id);
                onActivate(p.id);
              }}
            />
          ))}
        </div>
      </div>
    );
  }
);
