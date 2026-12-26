export interface LoginCard {
  restaurantName: string;
  restaurantCode: string;
  employeeName: string;
  employeeId: string;
  loginUrl: string;
  qrDataUrl: string;
}

export const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A printable card. It never carries a PIN or password. */
export function renderLoginCard(card: LoginCard): string {
  const safe = Object.fromEntries(Object.entries(card).map(([k, v]) => [k, escapeHtml(v)])) as unknown as LoginCard;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Login card ${safe.employeeId}</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:24px;color:#18181b}
.card{display:inline-block;border:1px solid #e4e4e7;border-radius:16px;padding:24px;max-width:320px}
img{width:180px;height:180px}p{margin:6px 0;font-size:13px}</style></head><body><div class="card">
<h2>${safe.restaurantName}</h2><p><strong>${safe.employeeName}</strong></p>
<p>Employee ID: <strong>${safe.employeeId}</strong></p><p>Restaurant code: <strong>${safe.restaurantCode}</strong></p>
<img src="${safe.qrDataUrl}" alt="Staff login QR code"><p>${safe.loginUrl}</p>
<p>Sign in with your own PIN or password.</p></div></body></html>`;
}
