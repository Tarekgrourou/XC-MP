// 1.3 CR-27 rule editor (not drawn on the boards: built from the existing Dialog and controls). Name · Match all / any
// · one row per condition (field · condition · value, remove) · Add condition, with a live count of matching tracks in
// the footer. New: Create opens the new smart playlist. Edit: Save keeps the page.
import { useEffect, useId, useRef, useState } from "react";
import { t } from "../../i18n";
import { browse } from "../../library/browse";
import { defaultValue, fieldLabel, FIELDS, opLabel, OPS, smart, valueKind, type Field, type Op, type Rule, type SmartInfo } from "../../library/smart";
import { navigate } from "../../shell/nav";
import { Button, IconButton, Segmented } from "../../ui/controls";
import { Dialog } from "../../ui/Dialog";
import { Menu, useMenu, type MenuEntry } from "../../ui/Menu";
import { ToolButton } from "../TableControls";

interface Row {
  key: number;
  rule: Rule;
  /** genre / artist name for the picker */
  label: string | null;
}

let nextKey = 1;
const newRow = (field: Field = "genre"): Row => {
  const op = OPS[field][0];
  return { key: nextKey++, rule: { field, op, ...defaultValue(field, op) }, label: null };
};

const valid = (r: Rule) => {
  const k = valueKind(r);
  const n = (v?: number) => v !== undefined && Number.isFinite(v) && v >= 0;
  switch (k) {
    case "none":
      return true;
    case "genre":
    case "artist":
      return r.value !== undefined && r.value > 0;
    case "stars":
      return n(r.value) && r.value! >= 1 && r.value! <= 5;
    case "years":
      return n(r.value) && n(r.value2);
    default:
      return n(r.value);
  }
};

export function SmartRuleEditor({ edit, onClose }: { edit?: SmartInfo; onClose: () => void }) {
  const [name, setName] = useState(edit?.name ?? "");
  const [matchAny, setMatchAny] = useState(edit?.matchAny ?? false);
  const [rows, setRows] = useState<Row[]>(() => (edit ? edit.rules.map((rule, k) => ({ key: nextKey++, rule, label: edit.labels[k] ?? null })) : [newRow()]));
  const [count, setCount] = useState<number | null>(null);
  const matchId = useId();
  const ok = rows.length > 0 && rows.every((r) => valid(r.rule));

  // live count, debounced; only complete conditions count
  useEffect(() => {
    setCount(null);
    const rules = rows.map((r) => r.rule).filter(valid);
    let live = true;
    const h = window.setTimeout(() => void smart.count(matchAny, rules).then((c) => live && setCount(c.tracks)), 150);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
  }, [rows, matchAny]);

  const set = (key: number, next: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...next } : r)));
  const save = async () => {
    if (!ok) return;
    const n = name.trim() || t("sm.ed.defaultName");
    const rules = rows.map((r) => r.rule);
    if (edit) {
      await smart.update(edit.id, n, matchAny, rules);
      onClose();
    } else {
      const id = await smart.create(n, matchAny, rules);
      onClose();
      navigate("smart", { smartId: id });
    }
  };
  return (
    <Dialog
      title={t(edit ? "sm.ed.editTitle" : "sm.ed.newTitle")}
      size="lg"
      onClose={onClose}
      actions={
        <>
          <span className="t-meta sm-ed-count" aria-live="polite">
            {count === null ? t("sm.ed.counting") : t("sm.ed.count", { n: count })}
          </span>
          <Button variant="secondary" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button variant="primary" disabled={!ok} onClick={() => void save()}>
            {t(edit ? "sm.ed.save" : "sm.ed.create")}
          </Button>
        </>
      }
    >
      <div className="sm-ed">
        <label className="xc-field">
          <span className="t-meta">{t("sm.ed.name")}</span>
          <input className="t-body" dir="auto" value={name} maxLength={200} placeholder={t("sm.ed.defaultName")} data-autofocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
        </label>
        <div className="sm-ed-match">
          <span id={matchId} className="t-meta">
            {t("sm.ed.match")}
          </span>
          <Segmented
            labelledBy={matchId}
            value={matchAny ? "any" : "all"}
            onChange={(v) => setMatchAny(v === "any")}
            options={[
              { value: "all", label: t("sm.ed.all") },
              { value: "any", label: t("sm.ed.any") },
            ]}
          />
        </div>
        <ol className="sm-ed-rows">
          {rows.map((r, i) => (
            <ConditionRow key={r.key} row={r} n={i + 1} canRemove={rows.length > 1} onChange={(next) => set(r.key, next)} onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />
          ))}
        </ol>
        <div>
          <Button variant="ghost" icon="plus" onClick={() => setRows((rs) => [...rs, newRow(FIELDS.find((f) => !rs.some((r) => r.rule.field === f)) ?? "genre")])}>
            {t("sm.ed.add")}
          </Button>
        </div>
        {!ok ? <p className="t-meta sm-ed-hint">{t("sm.ed.needValue")}</p> : null}
      </div>
    </Dialog>
  );
}

function ConditionRow({ row, n, canRemove, onChange, onRemove }: { row: Row; n: number; canRemove: boolean; onChange: (r: Partial<Row>) => void; onRemove: () => void }) {
  const fieldMenu = useMenu();
  const opMenu = useMenu();
  const r = row.rule;
  const setField = (field: Field) => {
    if (field === r.field) return;
    const op = OPS[field][0];
    onChange({ rule: { field, op, ...defaultValue(field, op) }, label: null });
  };
  const setOp = (op: Op) => {
    const same = valueKind({ field: r.field, op }) === valueKind(r);
    onChange({ rule: same ? { ...r, op } : { field: r.field, op, ...defaultValue(r.field, op) } });
  };
  const fieldEntries: MenuEntry[] = FIELDS.map((f) => ({ id: f, checked: f === r.field, label: fieldLabel(f), onSelect: () => setField(f) }));
  const opEntries: MenuEntry[] = OPS[r.field].map((o) => ({ id: o, checked: o === r.op, label: opLabel(r.field, o), onSelect: () => setOp(o) }));
  const kind = valueKind(r);
  const numberField = (v: number | undefined, set: (x: number | undefined) => void, label: string, step = 1, min = 0, max?: number) => (
    <input
      className="t-body sm-ed-num"
      type="number"
      dir="ltr"
      inputMode="numeric"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={v ?? ""}
      onChange={(e) => set(e.target.value === "" ? undefined : Math.floor(Number(e.target.value)))}
    />
  );
  const value = t("sm.ed.value");
  return (
    <li className="sm-ed-row" aria-label={t("sm.ed.row", { n })}>
      <ToolButton onOpen={(el) => fieldMenu.openFromButton(el)} expanded={!!fieldMenu.state} label={t("sm.ed.field")}>
        <span className="tm-tbtn-val">{fieldLabel(r.field)}</span>
      </ToolButton>
      {fieldMenu.state ? <Menu entries={fieldEntries} anchor={fieldMenu.state.anchor} label={t("sm.ed.field")} onClose={fieldMenu.close} returnFocus={fieldMenu.state.opener} /> : null}
      <ToolButton onOpen={(el) => opMenu.openFromButton(el)} expanded={!!opMenu.state} label={t("sm.ed.op")}>
        <span className="tm-tbtn-val">{opLabel(r.field, r.op)}</span>
      </ToolButton>
      {opMenu.state ? <Menu entries={opEntries} anchor={opMenu.state.anchor} label={t("sm.ed.op")} onClose={opMenu.close} returnFocus={opMenu.state.opener} /> : null}
      <span className="sm-ed-value">
        {kind === "genre" || kind === "artist" ? (
          <Picker kind={kind} id={r.value} label={row.label} onPick={(id, label) => onChange({ rule: { ...r, value: id, name: label }, label })} />
        ) : kind === "years" ? (
          <>
            {numberField(r.value, (x) => onChange({ rule: { ...r, value: x } }), value, 1, 0, 9999)}
            <span className="t-meta">{t("sm.ed.to")}</span>
            {numberField(r.value2, (x) => onChange({ rule: { ...r, value2: x } }), value, 1, 0, 9999)}
          </>
        ) : kind !== "none" ? (
          <>
            {numberField(r.value, (x) => onChange({ rule: { ...r, value: x } }), value, kind === "decade" ? 10 : 1, kind === "stars" ? 1 : 0, kind === "stars" ? 5 : undefined)}
            {kind === "days" || kind === "minutes" || kind === "stars" || kind === "plays" ? (
              <span className="t-meta">{t(kind === "days" ? "sm.ed.unit.days" : kind === "minutes" ? "sm.ed.unit.min" : kind === "stars" ? "sm.ed.unit.stars" : "sm.ed.unit.plays")}</span>
            ) : null}
          </>
        ) : null}
      </span>
      <IconButton icon="close" size="sm" label={t("sm.ed.remove", { n })} disabled={!canRemove} onClick={onRemove} />
    </li>
  );
}

/** Genre or artist: a search field with up to 8 matches below it (most tracks first). */
function Picker({ kind, id, label, onPick }: { kind: "genre" | "artist"; id?: number; label: string | null; onPick: (id: number, label: string) => void }) {
  const [q, setQ] = useState(label ?? "");
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<{ key: number; name: string }[]>([]);
  const [active, setActive] = useState(0);
  const listId = useId();
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const h = window.setTimeout(() => {
      void browse.groups(kind === "genre" ? "genres" : "artists", 0, "tracks", -1, q.trim()).then((v) => {
        if (!live) return;
        setHits(v.rows.filter((r) => r.key > 0 && r.name).slice(0, 8).map((r) => ({ key: r.key, name: r.name! })));
        setActive(0);
      });
    }, 100);
    return () => {
      live = false;
      window.clearTimeout(h);
    };
  }, [q, open, kind]);
  const pick = (h: { key: number; name: string }) => {
    onPick(h.key, h.name);
    setQ(h.name);
    setOpen(false);
  };
  return (
    <span
      ref={box}
      className="sm-ed-pick"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node)) {
          setOpen(false);
          setQ(label ?? "");
        }
      }}
    >
      <input
        className="t-body"
        dir="auto"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        aria-label={t(kind === "genre" ? "sm.ed.searchGenre" : "sm.ed.searchArtist")}
        placeholder={id ? undefined : t("sm.ed.pick")}
        value={q}
        onFocus={(e) => {
          e.currentTarget.select();
          setOpen(true);
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.max(0, Math.min(hits.length - 1, a + (e.key === "ArrowDown" ? 1 : -1))));
          } else if (e.key === "Enter" && open && hits[active]) {
            e.preventDefault();
            pick(hits[active]);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {open ? (
        <ul id={listId} role="listbox" className="sm-ed-hits">
          {hits.length ? (
            hits.map((h, i) => (
              <li
                key={h.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="sm-ed-hit t-body"
                dir="auto"
                onPointerDown={(e) => {
                  e.preventDefault();
                  pick(h);
                }}
              >
                {h.name}
              </li>
            ))
          ) : (
            <li className="sm-ed-hit t-meta" aria-disabled>
              {t("sm.ed.noMatch")}
            </li>
          )}
        </ul>
      ) : null}
    </span>
  );
}
