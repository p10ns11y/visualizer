import React from 'react';
import type { AppType } from '../sdk/types';

interface MosaicTile {
  id: string;
  col: number;
  row: number;
  span?: 1 | 2;
  domain: AppType;
  gem: 'sapphire' | 'emerald' | 'amethyst' | 'topaz' | 'aquamarine' | 'peridot' | 'rose-quartz';
  glyph:
    | 'orbit'
    | 'wireframe'
    | 'nodes'
    | 'cube'
    | 'matrix'
    | 'rings'
    | 'sliders'
    | 'phone'
    | 'gamepad'
    | 'wave'
    | 'prism'
    | 'flow';
  delaySec: number;
}

const MOSAIC_TILES: readonly MosaicTile[] = [
  // Left field
  { id: 't1', col: 1, row: 1, domain: 'threejs', gem: 'amethyst', glyph: 'orbit', delaySec: 0 },
  { id: 't2', col: 2, row: 1, domain: 'website', gem: 'rose-quartz', glyph: 'wireframe', delaySec: 0.8 },
  { id: 't3', col: 3, row: 1, domain: 'webApp', gem: 'sapphire', glyph: 'matrix', delaySec: 1.6 },
  { id: 't4', col: 1, row: 2, domain: 'saas', gem: 'emerald', glyph: 'nodes', delaySec: 0.4 },
  { id: 't5', col: 2, row: 2, span: 2, domain: 'threejs', gem: 'topaz', glyph: 'rings', delaySec: 1.2 },
  { id: 't6', col: 1, row: 4, domain: 'mobile', gem: 'aquamarine', glyph: 'phone', delaySec: 2.0 },
  { id: 't7', col: 2, row: 4, domain: 'game', gem: 'peridot', glyph: 'gamepad', delaySec: 0.6 },
  { id: 't8', col: 3, row: 4, domain: 'webApp', gem: 'sapphire', glyph: 'sliders', delaySec: 1.4 },
  { id: 't9', col: 1, row: 5, span: 2, domain: 'webApp', gem: 'aquamarine', glyph: 'flow', delaySec: 2.2 },
  { id: 't10', col: 3, row: 5, domain: 'website', gem: 'rose-quartz', glyph: 'wave', delaySec: 0.9 },
  { id: 't11', col: 1, row: 7, domain: 'saas', gem: 'emerald', glyph: 'prism', delaySec: 1.7 },
  { id: 't12', col: 2, row: 7, domain: 'threejs', gem: 'amethyst', glyph: 'cube', delaySec: 0.3 },
  { id: 't13', col: 3, row: 6, domain: 'game', gem: 'topaz', glyph: 'orbit', delaySec: 2.5 },

  // Top center fringe
  { id: 't14', col: 5, row: 1, domain: 'webApp', gem: 'sapphire', glyph: 'flow', delaySec: 0.5 },
  { id: 't15', col: 6, row: 1, domain: 'saas', gem: 'emerald', glyph: 'nodes', delaySec: 1.9 },
  { id: 't16', col: 8, row: 1, domain: 'threejs', gem: 'amethyst', glyph: 'cube', delaySec: 1.1 },
  { id: 't17', col: 9, row: 1, domain: 'mobile', gem: 'aquamarine', glyph: 'phone', delaySec: 2.4 },
  { id: 't18', col: 4, row: 2, domain: 'website', gem: 'rose-quartz', glyph: 'sliders', delaySec: 0.7 },
  { id: 't19', col: 9, row: 2, domain: 'game', gem: 'peridot', glyph: 'matrix', delaySec: 1.5 },

  // Right field
  { id: 't20', col: 10, row: 1, domain: 'website', gem: 'topaz', glyph: 'rings', delaySec: 0.2 },
  { id: 't21', col: 11, row: 1, domain: 'saas', gem: 'sapphire', glyph: 'nodes', delaySec: 1.3 },
  { id: 't22', col: 12, row: 1, domain: 'threejs', gem: 'aquamarine', glyph: 'orbit', delaySec: 2.1 },
  { id: 't23', col: 10, row: 2, span: 2, domain: 'saas', gem: 'emerald', glyph: 'wireframe', delaySec: 0.6 },
  { id: 't24', col: 12, row: 2, domain: 'mobile', gem: 'rose-quartz', glyph: 'phone', delaySec: 1.8 },
  { id: 't25', col: 12, row: 3, domain: 'game', gem: 'amethyst', glyph: 'prism', delaySec: 1.0 },
  { id: 't26', col: 10, row: 4, domain: 'webApp', gem: 'sapphire', glyph: 'sliders', delaySec: 2.3 },
  { id: 't27', col: 11, row: 4, domain: 'threejs', gem: 'topaz', glyph: 'cube', delaySec: 0.4 },
  { id: 't28', col: 12, row: 4, domain: 'website', gem: 'peridot', glyph: 'wave', delaySec: 1.6 },
  { id: 't29', col: 10, row: 5, domain: 'mobile', gem: 'aquamarine', glyph: 'matrix', delaySec: 0.8 },
  { id: 't30', col: 11, row: 5, span: 2, domain: 'game', gem: 'amethyst', glyph: 'rings', delaySec: 1.9 },
  { id: 't31', col: 10, row: 6, domain: 'webApp', gem: 'emerald', glyph: 'flow', delaySec: 0.5 },
  { id: 't32', col: 10, row: 7, domain: 'threejs', gem: 'topaz', glyph: 'orbit', delaySec: 1.4 },
  { id: 't33', col: 12, row: 7, domain: 'saas', gem: 'sapphire', glyph: 'nodes', delaySec: 2.2 },

  // Lower flanks
  { id: 't34', col: 4, row: 6, domain: 'website', gem: 'rose-quartz', glyph: 'wireframe', delaySec: 1.2 },
  { id: 't35', col: 9, row: 6, domain: 'mobile', gem: 'peridot', glyph: 'sliders', delaySec: 0.9 },
];

function TileGlyph({ glyph, stroke, fill }: { glyph: MosaicTile['glyph']; stroke: string; fill: string }) {
  switch (glyph) {
    case 'orbit':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <ellipse cx="32" cy="32" rx="22" ry="9" transform="rotate(-24 32 32)" stroke={stroke} strokeWidth="1.4" />
          <ellipse cx="32" cy="32" rx="22" ry="9" transform="rotate(34 32 32)" stroke={stroke} strokeWidth="1.2" opacity="0.65" />
          <circle cx="32" cy="32" r="5" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <circle cx="49" cy="24" r="2.6" fill={stroke} />
        </svg>
      );
    case 'wireframe':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <rect x="12" y="14" width="40" height="36" rx="6" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="12" y1="24" x2="52" y2="24" stroke={stroke} strokeWidth="1.2" />
          <rect x="17" y="29" width="14" height="15" rx="2.5" stroke={stroke} strokeWidth="1.2" />
          <line x1="35" y1="32" x2="46" y2="32" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <line x1="35" y1="38" x2="44" y2="38" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
        </svg>
      );
    case 'nodes':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <path d="M18 22 L32 32 L46 20 M32 32 L32 46" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="18" cy="22" r="5" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <circle cx="46" cy="20" r="5" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <circle cx="32" cy="32" r="6" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <circle cx="32" cy="46" r="4.5" fill={fill} stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
    case 'cube':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <polygon points="32,12 50,22 32,32 14,22" fill={fill} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
          <polygon points="14,22 32,32 32,52 14,42" stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" opacity="0.8" />
          <polygon points="50,22 32,32 32,52 50,42" stroke={stroke} strokeWidth="1.3" strokeLinejoin="round" opacity="0.55" />
        </svg>
      );
    case 'matrix':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          {[18, 27, 36, 45].map((x, xi) =>
            [18, 27, 36, 45].map((y, yi) => (
              <circle
                key={`${x}-${y}`}
                cx={x}
                cy={y}
                r={(xi + yi) % 3 === 0 ? 2.6 : 1.7}
                fill={(xi + yi) % 3 === 0 ? stroke : fill}
                stroke={stroke}
                strokeWidth="1"
              />
            )),
          )}
        </svg>
      );
    case 'rings':
      return (
        <svg viewBox="0 0 84 84" className="w-16 h-16" fill="none" aria-hidden="true">
          <circle cx="42" cy="42" r="28" stroke={stroke} strokeWidth="1.2" strokeDasharray="3 4" />
          <circle cx="42" cy="42" r="20" fill={fill} fillOpacity="0.65" stroke={stroke} strokeWidth="1.4" />
          <circle cx="42" cy="42" r="11" stroke={stroke} strokeWidth="1.2" opacity="0.8" />
          <line x1="14" y1="42" x2="70" y2="42" stroke={stroke} strokeWidth="1" opacity="0.45" />
          <line x1="42" y1="14" x2="42" y2="70" stroke={stroke} strokeWidth="1" opacity="0.45" />
        </svg>
      );
    case 'sliders':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <line x1="16" y1="22" x2="48" y2="22" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="28" cy="22" r="4" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="16" y1="34" x2="48" y2="34" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="40" cy="34" r="4" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="16" y1="46" x2="48" y2="46" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="23" cy="46" r="4" fill={fill} stroke={stroke} strokeWidth="1.4" />
        </svg>
      );
    case 'phone':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <rect x="21" y="11" width="22" height="42" rx="5" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <line x1="28" y1="16" x2="36" y2="16" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
          <rect x="25" y="22" width="14" height="10" rx="2" stroke={stroke} strokeWidth="1.1" />
          <line x1="25" y1="38" x2="39" y2="38" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" />
          <line x1="29" y1="47" x2="35" y2="47" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'gamepad':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <rect x="12" y="21" width="40" height="22" rx="11" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <path d="M23 28 V36 M19 32 H27" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="40" cy="29.5" r="2" fill={stroke} />
          <circle cx="44" cy="34.5" r="2" fill={stroke} />
        </svg>
      );
    case 'wave':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <path d="M10 34 Q 18 18, 26 34 T 42 34 T 54 34" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M10 42 Q 18 26, 26 42 T 42 42 T 54 42" stroke={stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'prism':
      return (
        <svg viewBox="0 0 64 64" className="w-11 h-11" fill="none" aria-hidden="true">
          <polygon points="32,12 52,46 12,46" fill={fill} stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" />
          <line x1="32" y1="12" x2="32" y2="46" stroke={stroke} strokeWidth="1.1" opacity="0.65" />
        </svg>
      );
    case 'flow':
    default:
      return (
        <svg viewBox="0 0 84 64" className="w-14 h-11" fill="none" aria-hidden="true">
          <rect x="8" y="22" width="22" height="20" rx="4" fill={fill} stroke={stroke} strokeWidth="1.4" />
          <rect x="54" y="14" width="22" height="14" rx="4" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <rect x="54" y="36" width="22" height="14" rx="4" fill={fill} stroke={stroke} strokeWidth="1.3" />
          <path d="M30 32 C 42 32, 42 21, 54 21 M30 32 C 42 32, 42 43, 54 43" stroke={stroke} strokeWidth="1.3" />
        </svg>
      );
  }
}

interface OnboardingMosaicProps {
  highlightedType: AppType | null;
  activeTyping: boolean;
}

export const OnboardingMosaic: React.FC<OnboardingMosaicProps> = ({
  highlightedType,
  activeTyping,
}) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Architectural blueprint square grid */}
      <div
        className="absolute inset-0 grid grid-cols-6 sm:grid-cols-12 grid-rows-7 opacity-80"
        style={{
          backgroundImage:
            'linear-gradient(to right, var(--warm-line) 1px, transparent 1px), linear-gradient(to bottom, var(--warm-line) 1px, transparent 1px)',
          backgroundSize: 'calc(100% / 12) calc(100% / 7)',
        }}
      >
        {MOSAIC_TILES.map((tile) => {
          const isMatch = highlightedType !== null && tile.domain === highlightedType;
          const isDimmed = highlightedType !== null && tile.domain !== highlightedType;
          const strokeVar = tile.gem === 'rose-quartz' ? 'var(--gem-garnet)' : `var(--gem-${tile.gem})`;
          const fillVar = `var(--gem-${tile.gem}-light)`;

          return (
            <div
              key={tile.id}
              className={`hidden sm:flex items-center justify-center transition-all duration-300 ease-out mosaic-tile-float ${
                isMatch ? 'scale-105 opacity-100' : isDimmed ? 'opacity-35' : 'opacity-70'
              }`}
              style={{
                gridColumn: `${tile.col} / span ${tile.span ?? 1}`,
                gridRow: `${tile.row} / span ${tile.span ?? 1}`,
                animationDelay: `${tile.delaySec}s`,
              }}
            >
              <div
                className={`rounded-2xl p-2.5 transition-all duration-300 ${
                  isMatch
                    ? 'bg-[var(--card)]/90 ring-1 ring-[var(--teal)] shadow-sm'
                    : activeTyping
                      ? 'bg-[var(--card)]/45'
                      : 'bg-transparent'
                }`}
              >
                <TileGlyph glyph={tile.glyph} stroke={strokeVar} fill={fillVar} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Soft radial center wash so the hero & central composer float on calm, ultra-legible Paper */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 56% 52% at 50% 44%, var(--paper) 0%, var(--paper) 54%, color-mix(in srgb, var(--paper) 82%, transparent) 74%, transparent 100%)',
        }}
      />

      {/* Gentle bottom fade into the live preview dock */}
      <div
        className="absolute inset-x-0 bottom-0 h-28"
        style={{
          background: 'linear-gradient(to top, var(--paper) 20%, transparent 100%)',
        }}
      />
    </div>
  );
};
