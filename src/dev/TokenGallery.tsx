// Stage 0 gate page: every swatch, size and role here is read from generated tokens.
import type { CSSProperties, ReactNode } from "react";
import { TOKENS } from "../styles/token-names";
import { ICON_NAMES } from "../ui/icon-names";
import { Icon } from "../ui/Icon";
import { setPrefs, usePrefs, type Prefs } from "../prefs/prefs";
import "./token-gallery.css";

const v = (name: string) => `var(--${name})`;

function Segmented<K extends keyof Prefs>({ label, k, options }: { label: string; k: K; options: readonly Prefs[K][] }) {
  const prefs = usePrefs();
  return (
    <div className="tg-seg" role="radiogroup" aria-label={label}>
      <span className="t-caption tg-seg-label">{label}</span>
      {options.map((o) => (
        <button
          key={String(o)}
          role="radio"
          aria-checked={prefs[k] === o}
          className="tg-seg-btn t-label"
          onClick={() => setPrefs({ [k]: o } as Partial<Prefs>)}
        >
          {String(o)}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="tg-section">
      <h2 className="t-caption tg-section-title">{title}</h2>
      {children}
    </section>
  );
}

/** One theme × accent cell: the accent-driven tokens in context. */
function AccentTile({ theme, accent }: { theme: "light" | "dark"; accent: string }) {
  return (
    <div className="tg-tile" data-theme={theme} data-accent={accent}>
      <div className="tg-tile-head">
        <span className="t-label">{accent}</span>
        <span className="t-meta tg-muted">{theme}</span>
      </div>
      <div className="tg-tile-panel">
        <div className="tg-row">
          <span className="t-tech tg-muted">1</span>
          <span className="t-body meta">Hover-free row</span>
        </div>
        <div className="tg-row tg-row-selected">
          <span className="t-tech tg-muted">2</span>
          <span className="t-body meta">Selected</span>
        </div>
        <div className="tg-row tg-row-playing">
          <Icon name="play" size="xs" className="tg-playing" label="Playing" />
          <span className="t-body-strong meta tg-playing">Selected · playing</span>
        </div>
        <div className="tg-tile-actions">
          <button className="tg-btn-primary t-label">Play</button>
          <button className="tg-btn-secondary t-label">Shuffle</button>
          <button className="tg-icon-btn tg-focus-demo" aria-label="Focus ring sample">
            <Icon name="heartf" size="sm" />
          </button>
          <span className="t-label tg-link">Link</span>
        </div>
      </div>
    </div>
  );
}

export function TokenGallery() {
  return (
    <div className="tg">
      <header className="tg-bar">
        <h1 className="t-title-2">Token Gallery</h1>
        <Segmented label="Theme" k="theme" options={["light", "dark"]} />
        <Segmented label="Accent" k="accent" options={TOKENS.accents} />
        <Segmented label="Density" k="density" options={TOKENS.densities} />
        <Segmented label="Art radius" k="artRadius" options={TOKENS.artRadius} />
        <Segmented label="Lang" k="lang" options={["en", "ar"]} />
      </header>

      <div className="tg-body">
        <Section title="Themes × accents">
          <div className="tg-matrix">
            {(["light", "dark"] as const).flatMap((t) => TOKENS.accents.map((a) => <AccentTile key={t + a} theme={t} accent={a} />))}
          </div>
        </Section>

        <Section title="Semantic colors (current theme + accent)">
          <div className="tg-swatches">
            {TOKENS.semantic.map((n) => (
              <div key={n} className="tg-swatch">
                <span className="tg-chip" style={{ background: v(n) }} />
                <span className="t-tech">--{n}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Type roles">
          <div className="tg-type">
            {TOKENS.type.map((r) => (
              <div key={r} className="tg-type-row">
                <span className="t-tech tg-muted tg-type-name">{r}</span>
                <span className={`t-${r}`}>Rumours · الشائعات · 24/96 FLAC 3:42</span>
              </div>
            ))}
          </div>
        </Section>

        <div className="tg-cols">
          <Section title="Spacing">
            {TOKENS.space.map((n) => (
              <div key={n} className="tg-scale-row">
                <span className="t-tech tg-muted tg-scale-name">{n}</span>
                <span className="tg-bar-fill" style={{ inlineSize: v(n) }} />
              </div>
            ))}
          </Section>

          <Section title="Radius">
            <div className="tg-wrap">
              {TOKENS.radius.map((n) => (
                <div key={n} className="tg-radius" style={{ borderRadius: v(n) }}>
                  <span className="t-tech">{n.replace("radius-", "")}</span>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Elevation">
            <div className="tg-wrap">
              {TOKENS.elevation.map((n) => (
                <div key={n} className="tg-elev" style={{ boxShadow: v(n) }}>
                  <span className="t-tech">{n}</span>
                </div>
              ))}
            </div>
          </Section>
        </div>

        <div className="tg-cols">
          <Section title="Density rows (current)">
            {TOKENS.density.map((n) => (
              <div key={n} className="tg-density" style={{ blockSize: v(n) }}>
                <span className="t-tech">--{n}</span>
              </div>
            ))}
          </Section>

          <Section title="Controls + icon sizes">
            <div className="tg-wrap tg-align-end">
              {TOKENS.control.map((n, i) => {
                const icon = TOKENS.icon[i] as string;
                return (
                  <div
                    key={n}
                    className="tg-control"
                    style={{ inlineSize: v(n), blockSize: v(n) } as CSSProperties}
                    title={`${n} / ${icon}`}
                  >
                    <Icon name="play" size={icon.replace("icon-", "") as "xs"} />
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Artwork radius (current)">
            <div className="tg-art">
              <Icon name="disc" size="xl" />
            </div>
          </Section>
        </div>

        <Section title={`Icons (${ICON_NAMES.length}, stroke 1.7)`}>
          <div className="tg-icons">
            {ICON_NAMES.map((n) => (
              <div key={n} className="tg-icon" title={n}>
                <Icon name={n} size="xl" />
                <span className="t-tech tg-muted">{n}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
