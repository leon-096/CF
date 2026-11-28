/* ============================================================
   Cofus — overlays: toasts, modals, confirm/prompt, menus
   ============================================================ */

import { $, el } from "../util.js";
import { icon } from "../icons.js";

const toastHost = () => $("#toastHost");
const modalHost = () => $("#modalHost");

/* ---------- toast ---------- */

export function toast(message, { actionLabel = null, onAction = null, timeout = 5600, iconName = null } = {}) {
  const host = toastHost();
  if (!host) return () => {};

  const node = el("div", { class: "toast", role: "status" });
  if (iconName) {
    const ic = el("span", { class: "toast-icon" });
    ic.innerHTML = icon(iconName);
    node.append(ic);
  }
  node.append(el("div", { class: "toast-text", text: message }));

  let timer = 0;
  const close = () => {
    clearTimeout(timer);
    node.classList.add("out");
    setTimeout(() => node.remove(), 300);
  };

  if (actionLabel && onAction) {
    const action = el("button", {
      class: "toast-action",
      type: "button",
      text: actionLabel,
      onclick: () => {
        onAction();
        close();
      },
    });
    node.append(action);
  }

  node.append(
    el("button", {
      class: "toast-close",
      type: "button",
      "aria-label": "Dismiss",
      html: icon("x"),
      onclick: close,
    })
  );

  host.append(node);
  while (host.children.length > 3) host.firstElementChild.remove();
  if (timeout) timer = setTimeout(close, timeout);
  return close;
}

/* ---------- modal ---------- */

export function modal({ title, body, actions = [], closable = true, onClose = null, className = "" }) {
  const host = modalHost();
  if (!host) return null;

  const previousFocus = document.activeElement;
  const card = el("div", { class: `modal ${className}`.trim(), role: "dialog", "aria-modal": "true" });
  if (title) card.append(el("h3", { text: title }));
  if (body) {
    if (body instanceof Node) card.append(body);
    else card.append(el("p", { html: body }));
  }

  const close = () => {
    host.hidden = true;
    host.innerHTML = "";
    document.removeEventListener("keydown", onKey);
    if (onClose) onClose();
    if (previousFocus && previousFocus.focus) {
      try {
        previousFocus.focus();
      } catch {
        /* ignore */
      }
    }
  };

  const onKey = (event) => {
    if (event.key === "Escape" && closable) {
      event.stopPropagation();
      close();
    }
  };

  if (closable) {
    card.append(
      el("button", {
        class: "modal-close",
        type: "button",
        "aria-label": "Close",
        html: icon("x"),
        onclick: close,
      })
    );
  }

  if (actions.length) {
    const row = el("div", { class: "modal-actions" });
    for (const action of actions) {
      row.append(
        el("button", {
          class: `btn ${action.variant || ""}`.trim(),
          type: "button",
          text: action.label,
          onclick: () => {
            if (action.onClick) action.onClick();
            if (action.keepOpen !== true) close();
          },
        })
      );
    }
    card.append(row);
  }

  host.innerHTML = "";
  host.append(card);
  host.hidden = false;
  host.onclick = (event) => {
    if (event.target === host && closable) close();
  };
  document.addEventListener("keydown", onKey);

  const first = card.querySelector("button.btn, input, .switch");
  if (first) setTimeout(() => first.focus(), 40);

  return { close, node: card };
}

/* ---------- confirm ---------- */

export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    modal({
      title,
      body: message,
      onClose: () => done(false),
      actions: [
        { label: cancelLabel, variant: "ghost", onClick: () => done(false) },
        {
          label: confirmLabel,
          variant: danger ? "danger" : "primary",
          onClick: () => done(true),
        },
      ],
    });
  });
}

/* ---------- prompt ---------- */

export function promptDialog({
  title = "",
  message = "",
  label = "",
  value = "",
  placeholder = "",
  confirmLabel = "Save",
  maxLength = 120,
  multiline = false,
}) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const wrap = el("div", { class: "modal-field" });
    if (label) wrap.append(el("label", { text: label }));
    const input = multiline
      ? el("textarea", { class: "textarea", rows: 4, maxlength: maxLength, placeholder })
      : el("input", { class: "input", type: "text", maxlength: maxLength, placeholder });
    input.value = value;
    wrap.append(input);

    const node = el("div", {}, []);
    node.append(wrap);

    const handle = modal({
      title,
      body: node,
      onClose: () => done(null),
      actions: [
        { label: "Cancel", variant: "ghost", onClick: () => done(null) },
        { label: confirmLabel, variant: "primary", onClick: () => done(input.value.trim()) },
      ],
    });

    // message above the field
    if (message && handle) {
      const p = el("p", { html: message });
      handle.node.insertBefore(p, wrap);
    }

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !multiline) {
        event.preventDefault();
        const val = input.value.trim();
        handle.close();
        done(val);
      }
    });
    setTimeout(() => {
      input.focus();
      input.select();
    }, 50);
  });
}

/* ---------- context menu ---------- */

let openMenuNode = null;

export function closeMenu() {
  if (openMenuNode) {
    openMenuNode.remove();
    openMenuNode = null;
  }
}

export function openMenu(anchor, items, { align = "start" } = {}) {
  closeMenu();
  const rect = anchor.getBoundingClientRect();
  const menu = el("div", { class: "menu", role: "menu" });

  for (const item of items) {
    if (item === "-") {
      menu.append(document.createElement("hr"));
      continue;
    }
    const button = el("button", {
      type: "button",
      class: item.danger ? "danger" : "",
      role: "menuitem",
    });
    if (item.icon) {
      const ic = el("span");
      ic.innerHTML = icon(item.icon);
      button.append(ic);
    }
    button.append(el("span", { text: item.label }));
    if (item.hint) button.append(el("span", { class: "hint", text: item.hint }));
    button.addEventListener("click", () => {
      closeMenu();
      if (item.onClick) item.onClick();
    });
    menu.append(button);
  }

  document.body.append(menu);
  const mRect = menu.getBoundingClientRect();
  let left = align === "end" ? rect.right - mRect.width : rect.left;
  let top = rect.bottom + 6;
  if (left + mRect.width > window.innerWidth - 12) left = window.innerWidth - mRect.width - 12;
  if (left < 12) left = 12;
  if (top + mRect.height > window.innerHeight - 12) top = rect.top - mRect.height - 6;
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(12, top)}px`;

  openMenuNode = menu;
  setTimeout(() => {
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (openMenuNode && !openMenuNode.contains(event.target)) closeMenu();
      },
      { once: true, capture: true }
    );
  }, 0);
  return menu;
}
