export type ToastKind = "info" | "success" | "error";

export function showToast(message: string, kind: ToastKind = "info", durationMs = 3400): void {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  const prefix = kind === "error" ? "ERR //" : kind === "success" ? "SYS //" : "HUD //";
  el.textContent = `${prefix} ${message}`;
  container.appendChild(el);

  window.setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(14px)";
    el.style.transition = "all 200ms ease";
    window.setTimeout(() => el.remove(), 220);
  }, durationMs);
}
