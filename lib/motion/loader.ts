export interface LoaderRun {
  id: number;
  path: string;
  active: boolean;
}

/** A new destination replaces the running loader; repeating it changes nothing. */
export function beginLoad(run: LoaderRun, path: string): LoaderRun {
  if (run.active && run.path === path) return run;
  return { id: run.id + 1, path, active: true };
}
