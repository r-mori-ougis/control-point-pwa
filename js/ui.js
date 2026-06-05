import { all, currentProjectId, setCurrentProject } from "./storage.js";

export async function fillProjectSelect(select) {
  if (!select) return null;
  const projects = await all("projects");
  const current = await currentProjectId();
  select.innerHTML = projects.map((project) => `<option value="${project.id}">${escapeHtml(project.siteName || project.name)}</option>`).join("");
  select.value = current;
  select.addEventListener("change", async () => {
    await setCurrentProject(select.value);
    window.dispatchEvent(new CustomEvent("project-change", { detail: select.value }));
  });
  return current;
}

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

export function fmt(value, digits = 3) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "";
}

export function toast(message) {
  const existing = document.querySelector(".toast");
  existing?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  Object.assign(el.style, {
    position: "fixed",
    left: "50%",
    bottom: "24px",
    transform: "translateX(-50%)",
    background: "#18231f",
    color: "#fff",
    padding: "10px 14px",
    borderRadius: "8px",
    zIndex: 20
  });
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}
