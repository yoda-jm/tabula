// Pages loaded on demand. The page a browser first gets holds what a show
// needs; the rare pages come as files of their own. On a stage the Wi-Fi may
// be busy, and tabula may be updated while a page is open (the files of the
// old version are then gone), so:
//  - warmUp loads them all in the background soon after the page opens: from
//    then on they are in memory, and opening one asks nothing of the network;
//  - a load that fails is tried again until it works.

export class OnDemand<T> {
  /** what was loaded; null until then */
  value: T | null = null;
  private loading: Promise<T> | null = null;

  constructor(private readonly fetch: () => Promise<T>) {}

  /** load gives the value, loading it if needed: once, whoever asks. A failure is not kept. */
  load(): Promise<T> {
    if (this.value !== null) return Promise.resolve(this.value);
    this.loading ??= this.fetch().then(
      (v) => (this.value = v),
      (e) => {
        this.loading = null;
        throw e;
      },
    );
    return this.loading;
  }
}

/** retryDelay is how long to wait after the nth failure (1, 2…): 1 s, 2 s, 4 s, then max. */
export const retryDelay = (n: number, max = 8000) => Math.min(1000 * 2 ** (n - 1), max);

/**
 * keepLoading loads x, again after each failure until it works; failed is
 * told of each. It returns what stops it.
 */
export function keepLoading<T>(x: OnDemand<T>, done: (v: T) => void, failed: (n: number) => void = () => {}, max?: number): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let n = 0;
  const attempt = () => {
    x.load().then(
      (v) => {
        if (!stopped) done(v);
      },
      () => {
        if (stopped) return;
        n++;
        failed(n);
        timer = setTimeout(attempt, retryDelay(n, max));
      },
    );
  };
  attempt();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** warmUp loads xs one after the other, from delay ms on. It returns what stops it. */
export function warmUp(xs: OnDemand<unknown>[], delay = 2000): () => void {
  let stop = () => {};
  const next = (i: number) => {
    if (i < xs.length) stop = keepLoading(xs[i], () => next(i + 1), undefined, 60_000);
  };
  const timer = setTimeout(() => next(0), delay);
  return () => {
    clearTimeout(timer);
    stop();
  };
}
