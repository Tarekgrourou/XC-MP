// Commands run side by side (cleanup phase 3, H11), so a reply can overtake an earlier one. Kept free of React so it can be
// tested.

/** Runs requests of one kind: only the reply to the newest request is used, whatever order they come in. */
export function latest() {
  let newest = 0;
  return <T>(request: Promise<T>, use: (value: T) => void, failed?: (e: unknown) => void): Promise<void> => {
    const id = ++newest;
    return request.then(
      (v) => {
        if (id === newest) use(v);
      },
      (e) => {
        if (id !== newest) return;
        if (!failed) throw e;
        failed(e);
      },
    );
  };
}
