import { gemGroups, gems, type GemId } from "@visualizer/core";
import { GemMark } from "./gem-mark.js";

function SwatchCard({ id }: { id: GemId }) {
  const gem = gems[id];
  return (
    <article className="gem-card" data-gem-card={id}>
      <header>
        <span className="gem-card-mark" style={{ color: `var(--gem-${id})` }}>
          <GemMark size={28} />
        </span>
        <div>
          <h2>{gem.name}</h2>
          <p className="gem-meaning">{gem.meaning}</p>
        </div>
      </header>
      <p className="gem-where">{gem.where}</p>
      <ul>
        <li>
          <span className="swatch" style={{ background: `var(--gem-${id})` }} />
          <span>mid {gem.mid}</span>
        </li>
        <li>
          <span className="swatch" style={{ background: `var(--gem-${id}-light)` }} />
          <span>light {gem.light}</span>
        </li>
        <li>
          <span className="swatch glow" style={{ background: `var(--gem-${id}-glow)` }} />
          <span>glow {gem.glow}</span>
        </li>
      </ul>
    </article>
  );
}

export function GemSwatch() {
  return (
    <main className="swatch-page" data-screen="gems">
      <header className="swatch-intro">
        <h1>Visualizer gems</h1>
        <p>
          Twelve jewel tones, slightly muted so they sit on paper. Mid paints the mark. Light is a wash
          that can hold ink. Glow is the halo. Teal stays the primary action and the selected state.
        </p>
      </header>
      {gemGroups.map((group) => (
        <section key={group.id} aria-label={group.label}>
          <h2 className="micro">{group.label}</h2>
          <div className="gem-grid">
            {group.ids.map((id) => (
              <SwatchCard key={id} id={id} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
