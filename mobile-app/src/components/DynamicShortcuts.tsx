import React, { useState } from 'react';
import {
  Columns2,
  Compass,
  Crown,
  Eraser,
  EyeOff,
  LayoutGrid,
  MessageSquare,
  Monitor,
  OctagonX,
  Play,
  Plus,
  Repeat,
  Save,
  Scissors,
  Search,
  Shuffle,
  Sparkles,
  SquareTerminal,
  Terminal,
  ThumbsUp,
  Trash2,
  VolumeX,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import { ContextData, ShortcutItem } from '../types/protocol';

interface DynamicShortcutsProps {
  context: ContextData;
  onTrigger: (item: ShortcutItem) => void;
  onSaveCustom: (data: {
    profileId: string;
    label: string;
    kind: 'url' | 'hotkey' | 'text' | 'command';
    payload: string;
  }) => void;
  onDeleteCustom: (profileId: string, shortcutId: string) => void;
}

function shortcutIcon(icon: string) {
  switch (icon) {
    case 'youtube':
      return <Youtube className="w-4 h-4" />;
    case 'crown':
      return <Crown className="w-4 h-4" />;
    case 'sparkles':
      return <Sparkles className="w-4 h-4" />;
    case 'message-square':
      return <MessageSquare className="w-4 h-4" />;
    case 'compass':
      return <Compass className="w-4 h-4" />;
    case 'eye-off':
      return <EyeOff className="w-4 h-4" />;
    case 'terminal':
      return <Terminal className="w-4 h-4" />;
    case 'square-terminal':
      return <SquareTerminal className="w-4 h-4" />;
    case 'wand':
      return <Wand2 className="w-4 h-4" />;
    case 'play':
      return <Play className="w-4 h-4" />;
    case 'search':
      return <Search className="w-4 h-4" />;
    case 'save':
      return <Save className="w-4 h-4" />;
    case 'columns':
      return <Columns2 className="w-4 h-4" />;
    case 'plus':
      return <Plus className="w-4 h-4" />;
    case 'eraser':
      return <Eraser className="w-4 h-4" />;
    case 'octagon-x':
      return <OctagonX className="w-4 h-4" />;
    case 'x':
      return <X className="w-4 h-4" />;
    case 'thumbs-up':
      return <ThumbsUp className="w-4 h-4" />;
    case 'repeat':
      return <Repeat className="w-4 h-4" />;
    case 'shuffle':
      return <Shuffle className="w-4 h-4" />;
    case 'volume-x':
      return <VolumeX className="w-4 h-4" />;
    case 'scissors':
      return <Scissors className="w-4 h-4" />;
    case 'layout-grid':
      return <LayoutGrid className="w-4 h-4" />;
    default:
      return <Monitor className="w-4 h-4" />;
  }
}

export const DynamicShortcuts: React.FC<DynamicShortcutsProps> = React.memo(
  ({ context, onTrigger, onSaveCustom, onDeleteCustom }) => {
    const [builderOpen, setBuilderOpen] = useState(false);
    const [label, setLabel] = useState('');
    const [kind, setKind] = useState<'url' | 'hotkey' | 'text' | 'command'>('hotkey');
    const [payload, setPayload] = useState('');
    const [scope, setScope] = useState<'current' | 'global'>('current');

    const handleCreate = (e: React.FormEvent) => {
      e.preventDefault();
      if (!label.trim() || !payload.trim()) return;
      onSaveCustom({
        profileId: scope === 'global' ? 'global' : context.profileId,
        label: label.trim(),
        kind,
        payload: payload.trim(),
      });
      setLabel('');
      setPayload('');
      setBuilderOpen(false);
    };

    return (
      <div className="h-full editorial-card rounded-3xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.2em] text-driftwood font-semibold">
              Context-Aware &amp; Custom Macro Deck
            </div>
            <div className="font-serif text-lg font-semibold text-obsidian truncate">
              {context.appName}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-paper border border-taupe/50 text-[11px] font-mono text-merlot font-semibold max-w-[140px] truncate">
              {context.processName}
            </span>
            <button
              type="button"
              onClick={() => setBuilderOpen((v) => !v)}
              className="px-2.5 py-1 rounded-full merlot-silk text-paper text-[11px] font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform"
            >
              {builderOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              {builderOpen ? 'Close' : 'Add Macro'}
            </button>
          </div>
        </div>

        {builderOpen ? (
          <form
            onSubmit={handleCreate}
            onTouchStart={(e) => e.stopPropagation()}
            className="ivory-card rounded-2xl p-3.5 flex-1 flex flex-col justify-between gap-2 overflow-y-auto"
          >
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] font-semibold text-driftwood">Button Label</span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="e.g. Build App / GitHub"
                  className="mt-1 w-full px-2.5 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs text-obsidian"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-driftwood">Macro Type</span>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'url' | 'hotkey' | 'text' | 'command')}
                  className="mt-1 w-full px-2.5 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs text-obsidian"
                >
                  <option value="hotkey">Hotkey (e.g. ctrl+shift+b)</option>
                  <option value="url">Website URL (https://...)</option>
                  <option value="text">Type Snippet / Text</option>
                  <option value="command">Run Windows Command</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 block">
                <span className="text-[11px] font-semibold text-driftwood">Action Payload</span>
                <input
                  type="text"
                  value={payload}
                  onChange={(e) => setPayload(e.target.value)}
                  placeholder={
                    kind === 'url'
                      ? 'https://github.com'
                      : kind === 'hotkey'
                      ? 'ctrl+alt+t'
                      : kind === 'text'
                      ? 'npm run build'
                      : 'notepad.exe'
                  }
                  className="mt-1 w-full px-2.5 py-1.5 rounded-xl bg-champagne/40 border border-taupe/50 text-xs font-mono text-obsidian"
                />
              </label>

              <div>
                <span className="text-[11px] font-semibold text-driftwood">Show In</span>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setScope('current')}
                    className={`py-1.5 rounded-xl text-[10px] font-semibold border ${
                      scope === 'current'
                        ? 'merlot-silk text-paper border-merlot'
                        : 'bg-paper text-obsidian border-taupe/50'
                    }`}
                  >
                    This App
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope('global')}
                    className={`py-1.5 rounded-xl text-[10px] font-semibold border ${
                      scope === 'global'
                        ? 'merlot-silk text-paper border-merlot'
                        : 'bg-paper text-obsidian border-taupe/50'
                    }`}
                  >
                    All Apps
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 rounded-xl merlot-silk text-paper text-xs font-semibold"
            >
              Save Custom Shortcut
            </button>
          </form>
        ) : (
          <div
            key={context.profileId}
            onTouchStart={(e) => e.stopPropagation()}
            className="grid grid-cols-3 gap-2.5 flex-1 min-h-0 overflow-y-auto items-stretch pr-0.5"
          >
            {context.shortcuts.map((sc, idx) => {
              const col = idx % 3;
              const row = Math.floor(idx / 3);
              const delayMs = (row + col) * 40;
              return (
                <div key={`${context.profileId}-${sc.id}`} className="relative group flex">
                  <button
                    type="button"
                    onClick={() => onTrigger(sc)}
                    style={{ animationDelay: `${delayMs}ms` }}
                    className="animate-tile-flip ivory-card rounded-2xl p-3 flex-1 flex items-center gap-2.5 text-left transition-transform active:scale-95 min-w-0"
                  >
                    <div className="w-9 h-9 rounded-xl sakura-tint border border-sakura/60 flex items-center justify-center text-merlot shrink-0">
                      {shortcutIcon(sc.icon)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-obsidian leading-tight line-clamp-2">
                        {sc.label}
                      </div>
                      {sc.custom && (
                        <div className="text-[9px] font-mono text-bronze uppercase mt-0.5">
                          Custom
                        </div>
                      )}
                    </div>
                  </button>
                  {sc.custom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustom(sc.profileId || context.profileId, sc.id);
                      }}
                      title="Delete custom macro"
                      className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-crimsonAlert text-paper flex items-center justify-center shadow-sm"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);
