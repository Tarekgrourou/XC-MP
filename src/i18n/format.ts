// Display formatting for metadata values (sizes, rates, dates). Units come from the catalogue.
import { t } from "./index";

const dec1 = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const dateTimeFmt = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function formatSize(bytes: number): string {
  if (bytes < 1024) return t("unit.bytes", { n: bytes });
  if (bytes < 1024 ** 2) return t("unit.kb", { n: dec1.format(bytes / 1024) });
  if (bytes < 1024 ** 3) return t("unit.mb", { n: dec1.format(bytes / 1024 ** 2) });
  return t("unit.gb", { n: dec1.format(bytes / 1024 ** 3) });
}
export const formatKbps = (kbps: number) => t("unit.kbps", { n: kbps });
export const formatKhz = (hz: number) => t("unit.khz", { n: dec1.format(hz / 1000) });
export const formatBits = (bits: number) => t("unit.bits", { n: bits });
export const formatDate = (ms: number) => dateFmt.format(ms);
export const formatDateTime = (ms: number) => dateTimeFmt.format(ms);
