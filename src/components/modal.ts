import { escapeHtml } from "../services/api";

function getRoot(): HTMLElement {
  const root = document.getElementById("modal-root");
  if (!root) throw new Error("modal-root missing");
  return root;
}

export function closeModal(): void {
  const root = getRoot();
  root.classList.remove("open");
  root.innerHTML = "";
}

export function openPromptModal(opts: {
  title: string;
  label: string;
  initialValue?: string;
  placeholder?: string;
  confirmText?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const root = getRoot();
    root.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-title">${escapeHtml(opts.title)}</div>
        <label style="display:flex;flex-direction:column;gap:8px;">
          <span class="setting-desc">${escapeHtml(opts.label)}</span>
          <input id="modal-prompt-input" class="cyber-input" type="text"
            value="${escapeHtml(opts.initialValue ?? "")}"
            placeholder="${escapeHtml(opts.placeholder ?? "")}" />
        </label>
        <div class="modal-actions">
          <button id="modal-cancel" class="btn btn-ghost btn-sm">Cancelar</button>
          <button id="modal-confirm" class="btn btn-primary btn-sm">${escapeHtml(opts.confirmText ?? "Confirmar")}</button>
        </div>
      </div>
    `;
    root.classList.add("open");

    const input = document.getElementById("modal-prompt-input") as HTMLInputElement;
    const cancel = document.getElementById("modal-cancel")!;
    const confirm = document.getElementById("modal-confirm")!;

    input.focus();
    input.select();

    const finish = (val: string | null) => {
      closeModal();
      resolve(val);
    };

    cancel.addEventListener("click", () => finish(null));
    confirm.addEventListener("click", () => finish(input.value.trim() || null));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(input.value.trim() || null);
      if (e.key === "Escape") finish(null);
    });
    root.addEventListener(
      "click",
      (e) => {
        if (e.target === root) finish(null);
      },
      { once: true }
    );
  });
}

export function openSelectModal(opts: {
  title: string;
  label: string;
  options: { value: string; label: string }[];
  confirmText?: string;
}): Promise<string | null> {
  return new Promise((resolve) => {
    const root = getRoot();
    const optionsHtml = opts.options
      .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
      .join("");

    root.innerHTML = `
      <div class="modal-card" role="dialog" aria-modal="true">
        <div class="modal-title">${escapeHtml(opts.title)}</div>
        <label style="display:flex;flex-direction:column;gap:8px;">
          <span class="setting-desc">${escapeHtml(opts.label)}</span>
          <select id="modal-select-input" class="cyber-select">${optionsHtml}</select>
        </label>
        <div class="modal-actions">
          <button id="modal-cancel" class="btn btn-ghost btn-sm">Cancelar</button>
          <button id="modal-confirm" class="btn btn-primary btn-sm">${escapeHtml(opts.confirmText ?? "Adicionar")}</button>
        </div>
      </div>
    `;
    root.classList.add("open");

    const select = document.getElementById("modal-select-input") as HTMLSelectElement;
    const cancel = document.getElementById("modal-cancel")!;
    const confirm = document.getElementById("modal-confirm")!;

    const finish = (val: string | null) => {
      closeModal();
      resolve(val);
    };

    cancel.addEventListener("click", () => finish(null));
    confirm.addEventListener("click", () => finish(select.value || null));
    root.addEventListener(
      "click",
      (e) => {
        if (e.target === root) finish(null);
      },
      { once: true }
    );
  });
}
