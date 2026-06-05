const DB_NAME = "control-point-selection-db";
const DB_VERSION = 1;
const STORES = ["projects", "drawings", "calibrations", "points", "exports"];

let dbPromise;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function tx(storeName, mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const result = action(store);
    transaction.oncomplete = () => resolve(result?.result ?? result);
    transaction.onerror = () => reject(transaction.error);
  });
}

export const uid = (prefix) => `${prefix}-${Date.now()}-${crypto.getRandomValues(new Uint32Array(1))[0]}`;

export async function put(storeName, record) {
  return tx(storeName, "readwrite", (store) => store.put(record));
}

export async function get(storeName, id) {
  return tx(storeName, "readonly", (store) => store.get(id));
}

export async function remove(storeName, id) {
  return tx(storeName, "readwrite", (store) => store.delete(id));
}

export async function all(storeName) {
  return tx(storeName, "readonly", (store) => store.getAll());
}

export async function byProject(storeName, projectId) {
  return (await all(storeName)).filter((item) => item.projectId === projectId);
}

export async function currentProjectId({ createIfMissing = true } = {}) {
  const saved = localStorage.getItem("currentProjectId");
  const projects = await all("projects");
  if (saved && projects.some((project) => project.id === saved)) return saved;
  if (projects[0]) {
    localStorage.setItem("currentProjectId", projects[0].id);
    return projects[0].id;
  }
  if (!createIfMissing) return null;
  const project = await createProject({ siteName: "現場プロジェクト" });
  return project.id;
}

export async function createProject(input = {}) {
  const now = new Date().toISOString();
  const data = typeof input === "string" ? { siteName: input } : input;
  const siteName = data.siteName?.trim() || "無題の現場";
  const project = {
    id: uid("project"),
    siteName,
    district: data.district?.trim() || "",
    client: data.client?.trim() || "",
    fiscalYear: data.fiscalYear?.trim() || "",
    note: data.note?.trim() || "",
    name: siteName,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  };
  await put("projects", project);
  localStorage.setItem("currentProjectId", project.id);
  return project;
}

export async function updateProject(project) {
  const next = {
    ...project,
    name: project.siteName || project.name || "無題の現場",
    updatedAt: new Date().toISOString()
  };
  await put("projects", next);
  return next;
}

export async function setCurrentProject(id) {
  const project = await get("projects", id);
  if (project) {
    await put("projects", { ...project, lastOpenedAt: new Date().toISOString() });
  }
  localStorage.setItem("currentProjectId", id);
}

export async function duplicateProject(projectId) {
  const source = await get("projects", projectId);
  if (!source) throw new Error("複製元プロジェクトが見つかりません。");
  const now = new Date().toISOString();
  const cloneId = uid("project");
  const cloneName = `${source.siteName || source.name || "無題の現場"} コピー`;
  const clone = {
    ...source,
    id: cloneId,
    siteName: cloneName,
    name: cloneName,
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  };
  await put("projects", clone);
  for (const storeName of ["drawings", "calibrations", "points"]) {
    const rows = await byProject(storeName, projectId);
    for (const row of rows) {
      await put(storeName, {
        ...row,
        id: uid(storeName.slice(0, -1)),
        projectId: cloneId,
        createdAt: now,
        updatedAt: now
      });
    }
  }
  localStorage.setItem("currentProjectId", cloneId);
  return clone;
}

export async function deleteProject(projectId) {
  for (const storeName of ["drawings", "calibrations", "points", "exports"]) {
    const rows = await byProject(storeName, projectId);
    for (const row of rows) await remove(storeName, row.id);
  }
  await remove("projects", projectId);
  if (localStorage.getItem("currentProjectId") === projectId) {
    const projects = await all("projects");
    if (projects[0]) localStorage.setItem("currentProjectId", projects[0].id);
    else localStorage.removeItem("currentProjectId");
  }
}

export async function latestForProject(storeName, projectId) {
  const rows = await byProject(storeName, projectId);
  return rows.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))[0] || null;
}
