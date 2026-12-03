// Settings › Language & region (RTL board R-03): language, layout direction, digits, date format, and whether
// metadata keeps its own text direction. Language, digits and date format remount the app (main.tsx).
import { Menu, useMenu, type MenuEntry } from "../ui/Menu";
import { Toggle } from "../ui/controls";
import { ToolButton } from "../pages/TableControls";
import { t } from "../i18n";
import { formatDate } from "../i18n/format";
import { PREF_DEFAULTS, setPrefs, usePrefs, type DateFormat, type Lang } from "../prefs/prefs";
import { Group, Row, SegRow } from "./SettingsDialog";

/** Each language by its own name (autonym), never translated. */
const LANGS: { id: Lang; name: string }[] = [
  { id: "en", name: "English" }, // strings-ok: autonym
  { id: "ar", name: "العربية" }, // strings-ok: autonym
];
/** The board's sample date: the menu shows each order applied to it. */
const SAMPLE = new Date(2023, 9, 6).getTime();
const ORDERS: DateFormat[] = ["dmy", "mdy", "iso"];

function SelectRow({ label, help, modified, entries, current }: {
  label: string; help: string; modified: boolean; entries: MenuEntry[]; current: string;
}) {
  const menu = useMenu();
  return (
    <Row label={label} help={help} modified={modified}>
      {({ labelId }) => (
        <>
          <ToolButton onOpen={(el) => menu.openFromButton(el, "end")} expanded={!!menu.state} labelledBy={labelId}>
            <span className="tm-tbtn-val">{current}</span>
          </ToolButton>
          {menu.state ? <Menu entries={entries} anchor={menu.state.anchor} label={label} onClose={menu.close} returnFocus={menu.state.opener} /> : null}
        </>
      )}
    </Row>
  );
}

export function LanguageGroup() {
  const prefs = usePrefs();
  const langEntries: MenuEntry[] = LANGS.map((l) => ({
    id: l.id, label: l.name, checked: prefs.lang === l.id, onSelect: () => setPrefs({ lang: l.id }),
  }));
  const dateEntries: MenuEntry[] = ORDERS.map((o) => ({
    id: o, label: formatDate(SAMPLE, o), checked: prefs.dateFormat === o, onSelect: () => setPrefs({ dateFormat: o }),
  }));
  return (
    <>
      <Group title={t("set.grp.interface")}>
        <SelectRow label={t("set.lang")} help={t("set.lang.help")} modified={prefs.lang !== PREF_DEFAULTS.lang}
          entries={langEntries} current={LANGS.find((l) => l.id === prefs.lang)!.name} />
        <SegRow k="dirMode" label="set.dir" help="set.dir.help" options={[
          { value: "auto", label: t("set.dir.auto") },
          { value: "ltr", label: t("set.dir.ltr") },
          { value: "rtl", label: t("set.dir.rtl") },
        ]} />
        <SegRow k="digits" label="set.digits" help="set.digits.help" options={[
          { value: "western", label: t("set.digits.western") },
          { value: "arabic", label: t("set.digits.arabic") },
        ]} />
        <SelectRow label={t("set.dateFormat")} help={t("set.dateFormat.help")}
          modified={prefs.dateFormat !== PREF_DEFAULTS.dateFormat} entries={dateEntries} current={formatDate(SAMPLE)} />
      </Group>
      <Group title={t("set.grp.metadata")}>
        <Row label={t("set.detectDir")} help={t("set.detectDir.help")} modified={prefs.detectDir !== PREF_DEFAULTS.detectDir}>
          {({ labelId, helpId }) => <Toggle checked={prefs.detectDir} onChange={(v) => setPrefs({ detectDir: v })} labelledBy={labelId} describedBy={helpId} />}
        </Row>
      </Group>
    </>
  );
}
