// Row blocks of a long list, and user actions, when the backend fails (M13). Kept free of React so it can be tested.

/** Waits before a failed block is asked for again; after the last one it is released, and the next scroll asks. */
const RETRY_MS = [300, 1500, 4000];

/** The blocks of a list that are on their way: each is asked for once, and a failed one again after a short wait. */
export class BlockLoads {
  private loading = new Set<number>();
  private wait: (f: () => void, ms: number) => unknown;
  private failed: (e: unknown) => void;

  constructor(wait: (f: () => void, ms: number) => unknown = (f, ms) => setTimeout(f, ms), failed: (e: unknown) => void = (e) => void Promise.reject(e)) {
    this.wait = wait;
    this.failed = failed; // default: an unhandled rejection, which goes to the log file
  }

  /** `use` gets the rows, unless `clear` was called meanwhile. The caller skips blocks it has. */
  load<T>(block: number, request: () => Promise<T>, use: (rows: T) => void) {
    if (this.loading.has(block)) return;
    const loading = this.loading;
    loading.add(block);
    const attempt = async (n: number) => {
      if (loading !== this.loading) return;
      let rows: T;
      try {
        rows = await request();
      } catch (e) {
        if (loading !== this.loading) return;
        if (n < RETRY_MS.length) this.wait(() => void attempt(n + 1), RETRY_MS[n]);
        else {
          loading.delete(block);
          this.failed(e);
        }
        return;
      }
      if (loading !== this.loading) return;
      loading.delete(block);
      use(rows);
    };
    void attempt(0);
  }

  /** Another list: replies and retries for the old one are dropped. */
  clear() {
    this.loading = new Set();
  }
}

/** Wraps user actions: a failure is reported (a toast) and still thrown, so nothing that follows runs as if it worked. */
export const reporting =
  (report: (e: unknown) => void) =>
  <T>(action: Promise<T>): Promise<T> =>
    action.catch((e) => {
      report(e);
      throw e;
    });
