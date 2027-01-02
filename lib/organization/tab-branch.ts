import { BRANCH_HEADER } from "./branch";

/** The branch this browser tab was drawn for. Another tab may be in another branch. */
let current: string | null = null;
let installed = false;

export const tabBranch = () => current;

const isOwnApi = (url: URL) => url.origin === window.location.origin && url.pathname.startsWith("/api/");

/** An address that keeps this tab's branch, for links and streams that cannot carry a header. */
export function withBranch(href: string) {
  if (!current) return href;
  const url = new URL(href, window.location.href);
  if (!isOwnApi(url) || url.searchParams.has("branch")) return href;
  url.searchParams.set("branch", current);
  return url.pathname + url.search + url.hash;
}

/** Every request of the workspace names its branch, page changes included, so the server never has to guess. */
function install() {
  if (installed) return;
  installed = true;
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (!current || url.origin !== window.location.origin) return send(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has(BRANCH_HEADER)) headers.set(BRANCH_HEADER, current);
    return send(input, { ...init, headers });
  };
  const addBranch = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (link instanceof HTMLAnchorElement && current && isOwnApi(new URL(link.href))) link.href = withBranch(link.href);
  };
  for (const type of ["pointerdown", "click"]) document.addEventListener(type, addBranch, true);
}

export function setTabBranch(branchId: string | null) {
  current = branchId;
  if (branchId) install();
}
