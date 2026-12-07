/**
 * Backend do Plugin "Gerenciador de Projetos" (Prometheus)
 * Suporte a projetos e tarefas em árvore recursiva,
 * herança e propagação de cor, reordenação drag & drop e mover cima/baixo,
 * duplicação recursiva, templates de checklist com subchecklists,
 * validação passo a passo bidirecional e estatísticas.
 */

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function initManagerSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      parent_id TEXT,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      color TEXT DEFAULT '#6366f1',
      icon TEXT DEFAULT 'fa-solid fa-folder',
      is_project INTEGER DEFAULT 0,
      time TEXT DEFAULT 'Indefinido',
      status TEXT DEFAULT 'nao-comeocou',
      order_index INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (parent_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS checklist_templates (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS checklist_template_items (
      id TEXT PRIMARY KEY,
      template_id TEXT NOT NULL,
      parent_item_id TEXT,
      title TEXT NOT NULL,
      order_index INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (template_id) REFERENCES checklist_templates(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_item_id) REFERENCES checklist_template_items(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS task_checklist_items (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      template_id TEXT,
      parent_item_id TEXT,
      title TEXT NOT NULL,
      is_completed INTEGER DEFAULT 0,
      order_index INTEGER DEFAULT 0,
      completed_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (template_id) REFERENCES checklist_templates(id) ON DELETE SET NULL,
      FOREIGN KEY (parent_item_id) REFERENCES task_checklist_items(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_id);
    CREATE INDEX IF NOT EXISTS idx_tpl_items_template ON checklist_template_items(template_id);
    CREATE INDEX IF NOT EXISTS idx_tpl_items_parent ON checklist_template_items(parent_item_id);
    CREATE INDEX IF NOT EXISTS idx_task_chk_task ON task_checklist_items(task_id);
    CREATE INDEX IF NOT EXISTS idx_task_chk_parent ON task_checklist_items(parent_item_id);
  `);
}

// ============================================================
// HELPERS DE CHECKLIST & TEMPLATES
// ============================================================

function getTaskChecklistSummary(db, taskId) {
  const row = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) as completed
       FROM task_checklist_items
       WHERE task_id = ?`
    )
    .get(taskId);

  const total = Number(row?.total || 0);
  const completed = Number(row?.completed || 0);
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, percent };
}

function buildChecklistTreeFromRows(rows) {
  const itemMap = new Map();
  const rootItems = [];

  for (const r of rows) {
    itemMap.set(r.id, {
      id: r.id,
      taskId: r.task_id,
      templateId: r.template_id ?? null,
      parentItemId: r.parent_item_id ?? null,
      title: r.title,
      isCompleted: Boolean(r.is_completed),
      orderIndex: Number(r.order_index || 0),
      completedAt: r.completed_at ?? null,
      createdAt: r.created_at,
      subitems: [],
    });
  }

  for (const item of itemMap.values()) {
    if (item.parentItemId && itemMap.has(item.parentItemId)) {
      itemMap.get(item.parentItemId).subitems.push(item);
    } else {
      rootItems.push(item);
    }
  }

  return rootItems;
}

function getTaskChecklist(db, taskId) {
  const rows = db
    .prepare(
      `SELECT id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at
       FROM task_checklist_items
       WHERE task_id = ?
       ORDER BY order_index ASC, created_at ASC`
    )
    .all(taskId);
  return buildChecklistTreeFromRows(rows);
}

function getAllTemplates(db, userId) {
  const templates = db
    .prepare(
      `SELECT id, title, description, created_at
       FROM checklist_templates
       WHERE user_id = ?
       ORDER BY created_at ASC`
    )
    .all(userId);

  const items = db
    .prepare(
      `SELECT id, template_id, parent_item_id, title, order_index, created_at
       FROM checklist_template_items
       ORDER BY order_index ASC, created_at ASC`
    )
    .all();

  const itemsByTemplate = new Map();
  for (const item of items) {
    if (!itemsByTemplate.has(item.template_id)) {
      itemsByTemplate.set(item.template_id, []);
    }
    itemsByTemplate.get(item.template_id).push({
      id: item.id,
      templateId: item.template_id,
      parentItemId: item.parent_item_id ?? null,
      title: item.title,
      orderIndex: Number(item.order_index || 0),
      createdAt: item.created_at,
      subitems: [],
    });
  }

  return templates.map((tpl) => {
    const rawItems = itemsByTemplate.get(tpl.id) || [];
    const itemMap = new Map();
    const rootItems = [];
    for (const it of rawItems) itemMap.set(it.id, it);
    for (const it of itemMap.values()) {
      if (it.parentItemId && itemMap.has(it.parentItemId)) {
        itemMap.get(it.parentItemId).subitems.push(it);
      } else {
        rootItems.push(it);
      }
    }
    return {
      id: tpl.id,
      title: tpl.title,
      description: tpl.description || "",
      createdAt: tpl.created_at,
      items: rootItems,
    };
  });
}

function getTemplateById(db, userId, id) {
  const tpl = db
    .prepare(
      `SELECT id, title, description, created_at FROM checklist_templates WHERE id = ? AND user_id = ?`
    )
    .get(id, userId);
  if (!tpl) return null;

  const items = db
    .prepare(
      `SELECT id, template_id, parent_item_id, title, order_index, created_at
       FROM checklist_template_items
       WHERE template_id = ?
       ORDER BY order_index ASC, created_at ASC`
    )
    .all(id);

  const itemMap = new Map();
  const rootItems = [];
  for (const it of items) {
    itemMap.set(it.id, {
      id: it.id,
      templateId: it.template_id,
      parentItemId: it.parent_item_id ?? null,
      title: it.title,
      orderIndex: Number(it.order_index || 0),
      createdAt: it.created_at,
      subitems: [],
    });
  }
  for (const it of itemMap.values()) {
    if (it.parentItemId && itemMap.has(it.parentItemId)) {
      itemMap.get(it.parentItemId).subitems.push(it);
    } else {
      rootItems.push(it);
    }
  }
  return {
    id: tpl.id,
    title: tpl.title,
    description: tpl.description || "",
    createdAt: tpl.created_at,
    items: rootItems,
  };
}

function insertTemplateItems(db, templateId, items = []) {
  const stmt = db.prepare(`
    INSERT INTO checklist_template_items (id, template_id, parent_item_id, title, order_index, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
  `);

  (items || []).forEach((item, index) => {
    const title = typeof item === "string" ? item.trim() : String(item?.title || "").trim();
    if (!title) return;

    const parentId = uid(`titem_${index}`);
    stmt.run(parentId, templateId, null, title, index);

    const subitems = typeof item === "object" && Array.isArray(item.subitems) ? item.subitems : [];
    subitems.forEach((sub, subIdx) => {
      const subTitle = typeof sub === "string" ? sub.trim() : String(sub?.title || "").trim();
      if (!subTitle) return;
      const subId = uid(`tsub_${index}_${subIdx}`);
      stmt.run(subId, templateId, parentId, subTitle, subIdx);
    });
  });
}

function insertCustomTaskChecklistItems(db, taskId, items = [], templateId = null) {
  const maxRow = db
    .prepare(
      `SELECT COALESCE(MAX(order_index), -1) as max_idx
       FROM task_checklist_items
       WHERE task_id = ? AND parent_item_id IS NULL`
    )
    .get(taskId);
  let baseIdx = Number(maxRow?.max_idx ?? -1) + 1;

  const stmt = db.prepare(`
    INSERT INTO task_checklist_items
      (id, task_id, template_id, parent_item_id, title, is_completed, order_index, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, datetime('now'))
  `);

  for (const item of items || []) {
    const title = typeof item === "string" ? item.trim() : String(item?.title || "").trim();
    if (!title) continue;

    const parentId = uid("chk");
    stmt.run(parentId, taskId, templateId, null, title, baseIdx++);

    const subitems = typeof item === "object" && Array.isArray(item.subitems) ? item.subitems : [];
    subitems.forEach((sub, subIdx) => {
      const subTitle = typeof sub === "string" ? sub.trim() : String(sub?.title || "").trim();
      if (!subTitle) return;
      stmt.run(uid(`chksub_${subIdx}`), taskId, templateId, parentId, subTitle, subIdx);
    });
  }
}

function attachTemplateToTask(db, userId, taskId, templateId, replaceExisting = false) {
  const template = getTemplateById(db, userId, templateId);
  if (!template) {
    throw new Error("Template de checklist não encontrado.");
  }
  const taskExists = db
    .prepare(`SELECT id FROM tasks WHERE id = ? AND user_id = ?`)
    .get(taskId, userId);
  if (!taskExists) {
    throw new Error("Tarefa não encontrada.");
  }

  if (replaceExisting) {
    db.prepare(`DELETE FROM task_checklist_items WHERE task_id = ?`).run(taskId);
  }

  insertCustomTaskChecklistItems(db, taskId, template.items, templateId);

  return {
    checklist: getTaskChecklist(db, taskId),
    summary: getTaskChecklistSummary(db, taskId),
  };
}

function addTaskChecklistItem(db, taskId, title, parentItemId = null, templateId = null) {
  const cleanTitle = String(title || "").trim();
  if (!cleanTitle) throw new Error("Título do passo é obrigatório.");

  const maxRow = parentItemId
    ? db
        .prepare(
          `SELECT COALESCE(MAX(order_index), -1) as max_idx
           FROM task_checklist_items
           WHERE task_id = ? AND parent_item_id = ?`
        )
        .get(taskId, parentItemId)
    : db
        .prepare(
          `SELECT COALESCE(MAX(order_index), -1) as max_idx
           FROM task_checklist_items
           WHERE task_id = ? AND parent_item_id IS NULL`
        )
        .get(taskId);

  const nextIdx = Number(maxRow?.max_idx ?? -1) + 1;
  const id = uid("chk");
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO task_checklist_items
       (id, task_id, template_id, parent_item_id, title, is_completed, order_index, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(id, taskId, templateId ?? null, parentItemId ?? null, cleanTitle, nextIdx, now);

  // Se adicionou um subitem não concluído, desmarca o pai caso estivesse marcado
  if (parentItemId) {
    db.prepare(
      `UPDATE task_checklist_items SET is_completed = 0, completed_at = NULL WHERE id = ?`
    ).run(parentItemId);
  }

  return {
    item: {
      id,
      taskId,
      templateId: templateId ?? null,
      parentItemId: parentItemId ?? null,
      title: cleanTitle,
      isCompleted: false,
      orderIndex: nextIdx,
      completedAt: null,
      createdAt: now,
      subitems: [],
    },
    checklist: getTaskChecklist(db, taskId),
    summary: getTaskChecklistSummary(db, taskId),
  };
}

function toggleChecklistItem(db, userId, itemId, explicitState = undefined) {
  const current = db
    .prepare(
      `SELECT c.id, c.task_id, c.parent_item_id, c.title, c.is_completed
       FROM task_checklist_items c
       JOIN tasks t ON t.id = c.task_id
       WHERE c.id = ? AND t.user_id = ?`
    )
    .get(itemId, userId);
  if (!current) return null;

  const newState =
    typeof explicitState === "boolean" ? (explicitState ? 1 : 0) : current.is_completed ? 0 : 1;
  const completedAt = newState === 1 ? new Date().toISOString() : null;

  db.prepare(
    `UPDATE task_checklist_items SET is_completed = ?, completed_at = ? WHERE id = ?`
  ).run(newState, completedAt, itemId);

  // Pai -> propaga para todos os filhos diretos
  db.prepare(
    `UPDATE task_checklist_items SET is_completed = ?, completed_at = ? WHERE parent_item_id = ?`
  ).run(newState, completedAt, itemId);

  // Filho -> sincroniza estado do pai conforme todos os irmãos
  if (current.parent_item_id) {
    const siblings = db
      .prepare(`SELECT is_completed FROM task_checklist_items WHERE parent_item_id = ?`)
      .all(current.parent_item_id);
    if (siblings.length > 0) {
      const allDone = siblings.every((s) => Number(s.is_completed) === 1);
      db.prepare(
        `UPDATE task_checklist_items SET is_completed = ?, completed_at = ? WHERE id = ?`
      ).run(allDone ? 1 : 0, allDone ? new Date().toISOString() : null, current.parent_item_id);
    }
  }

  return {
    item: {
      id: current.id,
      taskId: current.task_id,
      parentItemId: current.parent_item_id ?? null,
      title: current.title,
      isCompleted: Boolean(newState),
      completedAt,
    },
    checklist: getTaskChecklist(db, current.task_id),
    summary: getTaskChecklistSummary(db, current.task_id),
  };
}

function updateChecklistItem(db, userId, itemId, { title, isCompleted }) {
  const current = db
    .prepare(
      `SELECT c.id, c.task_id, c.parent_item_id, c.title, c.is_completed, c.completed_at
       FROM task_checklist_items c
       JOIN tasks t ON t.id = c.task_id
       WHERE c.id = ? AND t.user_id = ?`
    )
    .get(itemId, userId);
  if (!current) return null;

  const newTitle = title !== undefined && String(title).trim() ? String(title).trim() : current.title;
  db.prepare(`UPDATE task_checklist_items SET title = ? WHERE id = ?`).run(newTitle, itemId);

  if (typeof isCompleted === "boolean") {
    const toggled = toggleChecklistItem(db, userId, itemId, isCompleted);
    if (toggled) {
      toggled.item.title = newTitle;
      return toggled;
    }
  }

  return {
    item: {
      id: current.id,
      taskId: current.task_id,
      parentItemId: current.parent_item_id ?? null,
      title: newTitle,
      isCompleted: Boolean(current.is_completed),
      completedAt: current.completed_at ?? null,
    },
    checklist: getTaskChecklist(db, current.task_id),
    summary: getTaskChecklistSummary(db, current.task_id),
  };
}

function deleteChecklistItem(db, userId, itemId) {
  const current = db
    .prepare(
      `SELECT c.task_id, c.parent_item_id
       FROM task_checklist_items c
       JOIN tasks t ON t.id = c.task_id
       WHERE c.id = ? AND t.user_id = ?`
    )
    .get(itemId, userId);
  if (!current) return null;

  db.prepare(`DELETE FROM task_checklist_items WHERE parent_item_id = ?`).run(itemId);
  db.prepare(`DELETE FROM task_checklist_items WHERE id = ?`).run(itemId);

  if (current.parent_item_id) {
    const siblings = db
      .prepare(`SELECT is_completed FROM task_checklist_items WHERE parent_item_id = ?`)
      .all(current.parent_item_id);
    if (siblings.length > 0 && siblings.every((s) => Number(s.is_completed) === 1)) {
      db.prepare(
        `UPDATE task_checklist_items SET is_completed = 1, completed_at = ? WHERE id = ?`
      ).run(new Date().toISOString(), current.parent_item_id);
    }
  }

  return {
    taskId: current.task_id,
    checklist: getTaskChecklist(db, current.task_id),
    summary: getTaskChecklistSummary(db, current.task_id),
  };
}

// ============================================================
// HELPERS DE TAREFAS / PROJETOS (ÁRVORE RECURSIVA)
// ============================================================

function mapTaskRow(row, checklist = [], summary = { total: 0, completed: 0, percent: 0 }) {
  return {
    id: row.id,
    parentId: row.parent_id ?? null,
    title: row.title,
    description: row.description || "",
    color: row.color || "#6366f1",
    icon: row.icon || (row.is_project ? "fa-solid fa-folder" : "fa-solid fa-list-check"),
    isProject: Boolean(row.is_project),
    time: row.time ?? null,
    status: row.status ?? null,
    orderIndex: Number(row.order_index || 0),
    createdAt: row.created_at,
    checklist,
    checklistSummary: summary,
    subtasks: [],
  };
}

function getAllTasksTree(db, userId) {
  const rows = db
    .prepare(
      `SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at
       FROM tasks
       WHERE user_id = ?
       ORDER BY order_index ASC, created_at ASC`
    )
    .all(userId);

  const allChkRows = db
    .prepare(
      `SELECT c.id, c.task_id, c.template_id, c.parent_item_id, c.title, c.is_completed, c.order_index, c.completed_at, c.created_at
       FROM task_checklist_items c
       JOIN tasks t ON t.id = c.task_id
       WHERE t.user_id = ?
       ORDER BY c.order_index ASC, c.created_at ASC`
    )
    .all(userId);

  const chkRowsByTask = new Map();
  for (const r of allChkRows) {
    if (!chkRowsByTask.has(r.task_id)) chkRowsByTask.set(r.task_id, []);
    chkRowsByTask.get(r.task_id).push(r);
  }

  const taskMap = new Map();
  const rootTasks = [];

  for (const row of rows) {
    const taskChkRows = chkRowsByTask.get(row.id) || [];
    const total = taskChkRows.length;
    const completed = taskChkRows.filter((c) => Number(c.is_completed) === 1).length;
    const summary = {
      total,
      completed,
      percent: total > 0 ? Math.round((completed / total) * 100) : 0,
    };
    const checklist = buildChecklistTreeFromRows(taskChkRows);
    taskMap.set(row.id, mapTaskRow(row, checklist, summary));
  }

  for (const task of taskMap.values()) {
    if (task.parentId && taskMap.has(task.parentId)) {
      taskMap.get(task.parentId).subtasks.push(task);
    } else {
      rootTasks.push(task);
    }
  }

  return rootTasks;
}

function getTaskById(db, userId, id) {
  const row = db
    .prepare(
      `SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at
       FROM tasks
       WHERE id = ? AND user_id = ?`
    )
    .get(id, userId);
  if (!row) return null;
  return mapTaskRow(row, getTaskChecklist(db, id), getTaskChecklistSummary(db, id));
}

function propagateColor(db, parentId, color) {
  const children = db.prepare(`SELECT id FROM tasks WHERE parent_id = ?`).all(parentId);
  const upd = db.prepare(`UPDATE tasks SET color = ? WHERE id = ?`);
  for (const child of children) {
    upd.run(color, child.id);
    propagateColor(db, child.id, color);
  }
}

function deleteTaskRecursive(db, id) {
  const children = db.prepare(`SELECT id FROM tasks WHERE parent_id = ?`).all(id);
  for (const child of children) {
    deleteTaskRecursive(db, child.id);
  }
  db.prepare(`DELETE FROM task_checklist_items WHERE task_id = ?`).run(id);
  db.prepare(`DELETE FROM tasks WHERE id = ?`).run(id);
}

function cloneTaskChecklist(db, sourceTaskId, targetTaskId) {
  const rows = db
    .prepare(
      `SELECT id, template_id, parent_item_id, title, order_index
       FROM task_checklist_items
       WHERE task_id = ?
       ORDER BY order_index ASC, created_at ASC`
    )
    .all(sourceTaskId);

  if (rows.length === 0) return;

  const insertStmt = db.prepare(`
    INSERT INTO task_checklist_items
      (id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, NULL, datetime('now'))
  `);

  const idMap = new Map();
  const roots = rows.filter((r) => !r.parent_item_id);
  const children = rows.filter((r) => r.parent_item_id);

  for (const r of roots) {
    const newId = uid("chk");
    idMap.set(r.id, newId);
    insertStmt.run(newId, targetTaskId, r.template_id ?? null, null, r.title, r.order_index ?? 0);
  }
  for (const r of children) {
    const newId = uid("chksub");
    const mappedParent = idMap.get(r.parent_item_id) || null;
    insertStmt.run(newId, targetTaskId, r.template_id ?? null, mappedParent, r.title, r.order_index ?? 0);
  }
}

function duplicateTaskRecursive(db, userId, sourceId, newParentId, isRoot) {
  const src = db
    .prepare(
      `SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index
       FROM tasks
       WHERE id = ? AND user_id = ?`
    )
    .get(sourceId, userId);
  if (!src) return null;

  const newId = uid("task");
  const newTitle = isRoot ? `${src.title} (Cópia)` : src.title;
  const newStatus = src.is_project ? null : "nao-comeocou";

  let orderIndex = src.order_index ?? 0;
  if (isRoot) {
    const maxRow = newParentId
      ? db
          .prepare(`SELECT COALESCE(MAX(order_index), -1) as m FROM tasks WHERE user_id = ? AND parent_id = ?`)
          .get(userId, newParentId)
      : db
          .prepare(`SELECT COALESCE(MAX(order_index), -1) as m FROM tasks WHERE user_id = ? AND parent_id IS NULL`)
          .get(userId);
    orderIndex = Number(maxRow?.m ?? -1) + 1;
  }

  db.prepare(
    `INSERT INTO tasks
       (id, user_id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    newId,
    userId,
    newParentId,
    newTitle,
    src.description ?? "",
    src.color ?? "#6366f1",
    src.icon ?? (src.is_project ? "fa-solid fa-folder" : "fa-solid fa-list-check"),
    src.is_project ? 1 : 0,
    src.is_project ? null : src.time ?? "Indefinido",
    newStatus,
    orderIndex
  );

  cloneTaskChecklist(db, sourceId, newId);

  const subRows = db
    .prepare(`SELECT id FROM tasks WHERE parent_id = ? AND user_id = ? ORDER BY order_index ASC, created_at ASC`)
    .all(sourceId, userId);
  for (const sub of subRows) {
    duplicateTaskRecursive(db, userId, sub.id, newId, false);
  }

  return newId;
}

function moveTaskDirection(db, userId, id, direction) {
  const current = db
    .prepare(`SELECT id, parent_id FROM tasks WHERE id = ? AND user_id = ?`)
    .get(id, userId);
  if (!current) return null;

  const siblings = current.parent_id
    ? db
        .prepare(
          `SELECT id FROM tasks WHERE user_id = ? AND parent_id = ? ORDER BY order_index ASC, created_at ASC`
        )
        .all(userId, current.parent_id)
    : db
        .prepare(
          `SELECT id FROM tasks WHERE user_id = ? AND parent_id IS NULL ORDER BY order_index ASC, created_at ASC`
        )
        .all(userId);

  const idx = siblings.findIndex((s) => s.id === id);
  if (idx === -1) return { moved: false };

  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= siblings.length) {
    return { moved: false, reason: "Já está no limite da lista" };
  }

  const ordered = siblings.map((s) => s.id);
  const [movedItem] = ordered.splice(idx, 1);
  ordered.splice(targetIdx, 0, movedItem);

  const upd = db.prepare(`UPDATE tasks SET order_index = ? WHERE id = ? AND user_id = ?`);
  ordered.forEach((taskId, i) => upd.run(i, taskId, userId));

  return { moved: true, newIndex: targetIdx };
}

function getStatistics(db, userId) {
  const rows = db.prepare(`SELECT is_project, time, status FROM tasks WHERE user_id = ?`).all(userId);
  let totalCount = 0;
  let projectCount = 0;
  let taskCount = 0;
  let completedCount = 0;
  let totalTimeHours = 0;
  const statusCounts = {
    "Não Começou": 0,
    "Em Andamento": 0,
    Pausada: 0,
    Finalizada: 0,
  };

  for (const t of rows) {
    totalCount++;
    if (t.is_project) {
      projectCount++;
      continue;
    }
    taskCount++;
    const parsedTime = parseFloat(t.time);
    if (!Number.isNaN(parsedTime)) {
      if (String(t.time || "").toLowerCase().includes("d")) {
        totalTimeHours += parsedTime * 8;
      } else {
        totalTimeHours += parsedTime;
      }
    }

    if (t.status === "finalizada") {
      completedCount++;
      statusCounts["Finalizada"]++;
    } else if (t.status === "andamento") {
      statusCounts["Em Andamento"]++;
    } else if (t.status === "pause") {
      statusCounts["Pausada"]++;
    } else {
      statusCounts["Não Começou"]++;
    }
  }

  const chkRow = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN c.is_completed = 1 THEN 1 ELSE 0 END) as completed
       FROM task_checklist_items c
       JOIN tasks t ON t.id = c.task_id
       WHERE t.user_id = ?`
    )
    .get(userId);
  const checklistTotal = Number(chkRow?.total || 0);
  const checklistCompleted = Number(chkRow?.completed || 0);

  const denominator = taskCount > 0 ? taskCount : totalCount;
  const completionRate = denominator > 0 ? Math.round((completedCount / denominator) * 100) : 0;

  return {
    totalCount,
    projectCount,
    taskCount,
    completedCount,
    totalTimeHours: Math.round(totalTimeHours * 10) / 10,
    completionRate,
    statusCounts,
    checklistTotal,
    checklistCompleted,
    checklistRate:
      checklistTotal > 0 ? Math.round((checklistCompleted / checklistTotal) * 100) : 0,
  };
}

// ============================================================
// ROTEADOR HTTP (/api/manager/*)
// ============================================================

export async function handleManagerRoutes({ req, res, pathname, db, userId, sendJson, readBody }) {
  if (!pathname.startsWith("/api/manager")) return false;

  // GET /api/manager/statistics
  if (req.method === "GET" && pathname === "/api/manager/statistics") {
    sendJson(res, 200, { success: true, data: getStatistics(db, userId) });
    return true;
  }

  // ============================================================
  // CHECKLIST TEMPLATES
  // ============================================================
  if (pathname === "/api/manager/checklist-templates") {
    if (req.method === "GET") {
      sendJson(res, 200, { success: true, data: getAllTemplates(db, userId) });
      return true;
    }
    if (req.method === "POST") {
      const body = await readBody(req);
      const title = String(body.title || "").trim();
      if (!title) {
        sendJson(res, 400, { success: false, message: "Título do template é obrigatório." });
        return true;
      }
      const id = uid("tpl");
      db.prepare(
        `INSERT INTO checklist_templates (id, user_id, title, description, created_at)
         VALUES (?, ?, ?, ?, datetime('now'))`
      ).run(id, userId, title, String(body.description || "").trim());

      insertTemplateItems(db, id, body.items || []);
      sendJson(res, 201, { success: true, data: getTemplateById(db, userId, id) });
      return true;
    }
  }

  const tplMatch = pathname.match(/^\/api\/manager\/checklist-templates\/([^/]+)$/);
  if (tplMatch) {
    const id = decodeURIComponent(tplMatch[1]);
    if (req.method === "GET") {
      const tpl = getTemplateById(db, userId, id);
      if (!tpl) {
        sendJson(res, 404, { success: false, message: "Template não encontrado." });
      } else {
        sendJson(res, 200, { success: true, data: tpl });
      }
      return true;
    }
    if (req.method === "PUT") {
      const existing = getTemplateById(db, userId, id);
      if (!existing) {
        sendJson(res, 404, { success: false, message: "Template não encontrado." });
        return true;
      }
      const body = await readBody(req);
      const title = String(body.title ?? existing.title).trim();
      if (!title) {
        sendJson(res, 400, { success: false, message: "Título do template é obrigatório." });
        return true;
      }
      db.prepare(
        `UPDATE checklist_templates SET title = ?, description = ? WHERE id = ? AND user_id = ?`
      ).run(
        title,
        String(body.description ?? existing.description ?? "").trim(),
        id,
        userId
      );

      if (Array.isArray(body.items)) {
        db.prepare(`DELETE FROM checklist_template_items WHERE template_id = ?`).run(id);
        insertTemplateItems(db, id, body.items);
      }

      sendJson(res, 200, { success: true, data: getTemplateById(db, userId, id) });
      return true;
    }
    if (req.method === "DELETE") {
      const result = db
        .prepare(`DELETE FROM checklist_templates WHERE id = ? AND user_id = ?`)
        .run(id, userId);
      if (result.changes === 0) {
        sendJson(res, 404, { success: false, message: "Template não encontrado." });
      } else {
        sendJson(res, 200, { success: true, data: { deleted: id } });
      }
      return true;
    }
  }

  // ============================================================
  // CHECKLIST ITEMS (OPERAÇÕES EM ITENS ESPECÍFICOS)
  // ============================================================
  const toggleChkMatch = pathname.match(/^\/api\/manager\/tasks\/checklist\/items\/([^/]+)\/toggle$/);
  if (req.method === "PATCH" && toggleChkMatch) {
    const itemId = decodeURIComponent(toggleChkMatch[1]);
    const body = await readBody(req);
    const result = toggleChecklistItem(db, userId, itemId, body.isCompleted);
    if (!result) {
      sendJson(res, 404, { success: false, message: "Item de checklist não encontrado." });
    } else {
      sendJson(res, 200, { success: true, data: result });
    }
    return true;
  }

  const itemChkMatch = pathname.match(/^\/api\/manager\/tasks\/checklist\/items\/([^/]+)$/);
  if (itemChkMatch) {
    const itemId = decodeURIComponent(itemChkMatch[1]);
    if (req.method === "PUT") {
      const body = await readBody(req);
      const result = updateChecklistItem(db, userId, itemId, body);
      if (!result) {
        sendJson(res, 404, { success: false, message: "Item de checklist não encontrado." });
      } else {
        sendJson(res, 200, { success: true, data: result });
      }
      return true;
    }
    if (req.method === "DELETE") {
      const result = deleteChecklistItem(db, userId, itemId);
      if (!result) {
        sendJson(res, 404, { success: false, message: "Item de checklist não encontrado." });
      } else {
        sendJson(res, 200, { success: true, data: result });
      }
      return true;
    }
  }

  // ============================================================
  // TASKS / PROJETOS (ROTAS ESTÁTICAS ANTES DE :id)
  // ============================================================
  if (pathname === "/api/manager/tasks/reorder" && req.method === "PUT") {
    const body = await readBody(req);
    const items = Array.isArray(body.items) ? body.items : [];
    const stmt = db.prepare(`UPDATE tasks SET order_index = ? WHERE id = ? AND user_id = ?`);
    items.forEach((it, idx) => {
      if (it && it.id) {
        stmt.run(it.orderIndex !== undefined ? Number(it.orderIndex) : idx, it.id, userId);
      }
    });
    sendJson(res, 200, { success: true, data: { updated: items.length } });
    return true;
  }

  if (pathname === "/api/manager/tasks") {
    if (req.method === "GET") {
      sendJson(res, 200, { success: true, data: getAllTasksTree(db, userId) });
      return true;
    }
    if (req.method === "POST") {
      const body = await readBody(req);
      const title = String(body.title || "").trim();
      if (!title) {
        sendJson(res, 400, { success: false, message: "Título é obrigatório." });
        return true;
      }

      const id = body.id ? String(body.id) : uid("task");
      const parentId = body.parentId ? String(body.parentId) : null;
      const isProject = parentId ? false : Boolean(body.isProject);

      let finalColor = body.color || "#6366f1";
      if (parentId) {
        const parent = db
          .prepare(`SELECT color FROM tasks WHERE id = ? AND user_id = ?`)
          .get(parentId, userId);
        if (parent?.color) finalColor = parent.color;
      }

      const maxRow = parentId
        ? db
            .prepare(`SELECT COALESCE(MAX(order_index), -1) as m FROM tasks WHERE user_id = ? AND parent_id = ?`)
            .get(userId, parentId)
        : db
            .prepare(`SELECT COALESCE(MAX(order_index), -1) as m FROM tasks WHERE user_id = ? AND parent_id IS NULL`)
            .get(userId);
      const nextOrder = Number(maxRow?.m ?? -1) + 1;

      const icon = body.icon || (isProject ? "fa-solid fa-folder" : "fa-solid fa-list-check");
      const time = isProject ? null : body.time || "Indefinido";
      const status = isProject ? null : body.status || "nao-comeocou";

      db.prepare(
        `INSERT INTO tasks
           (id, user_id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      ).run(
        id,
        userId,
        parentId,
        title,
        String(body.description || "").trim(),
        finalColor,
        icon,
        isProject ? 1 : 0,
        time,
        status,
        nextOrder
      );

      // Checklist inicial: se checklistItems foi fornecido e não está vazio, insere diretamente;
      // caso contrário, se checklistTemplateId foi fornecido, atrela o template.
      if (Array.isArray(body.checklistItems) && body.checklistItems.length > 0) {
        insertCustomTaskChecklistItems(db, id, body.checklistItems, body.checklistTemplateId || null);
      } else if (body.checklistTemplateId) {
        try {
          attachTemplateToTask(db, userId, id, body.checklistTemplateId, false);
        } catch {}
      }

      sendJson(res, 201, { success: true, data: getTaskById(db, userId, id) });
      return true;
    }
  }

  // Rotas de ação em /api/manager/tasks/:id/...
  const attachMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)\/checklist\/attach-template$/);
  if (req.method === "POST" && attachMatch) {
    const taskId = decodeURIComponent(attachMatch[1]);
    const body = await readBody(req);
    if (!body.templateId) {
      sendJson(res, 400, { success: false, message: "templateId é obrigatório." });
      return true;
    }
    const data = attachTemplateToTask(db, userId, taskId, body.templateId, Boolean(body.replaceExisting));
    sendJson(res, 200, { success: true, data });
    return true;
  }

  const taskChkItemsMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)\/checklist\/items$/);
  if (req.method === "POST" && taskChkItemsMatch) {
    const taskId = decodeURIComponent(taskChkItemsMatch[1]);
    const taskOwner = db
      .prepare(`SELECT id FROM tasks WHERE id = ? AND user_id = ?`)
      .get(taskId, userId);
    if (!taskOwner) {
      sendJson(res, 404, { success: false, message: "Tarefa não encontrada." });
      return true;
    }
    const body = await readBody(req);
    const data = addTaskChecklistItem(
      db,
      taskId,
      body.title,
      body.parentItemId || null,
      body.templateId || null
    );
    sendJson(res, 201, { success: true, data });
    return true;
  }

  const taskChkMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)\/checklist$/);
  if (taskChkMatch) {
    const taskId = decodeURIComponent(taskChkMatch[1]);
    const taskOwner = db
      .prepare(`SELECT id FROM tasks WHERE id = ? AND user_id = ?`)
      .get(taskId, userId);
    if (!taskOwner) {
      sendJson(res, 404, { success: false, message: "Tarefa não encontrada." });
      return true;
    }
    if (req.method === "GET") {
      sendJson(res, 200, {
        success: true,
        data: {
          checklist: getTaskChecklist(db, taskId),
          summary: getTaskChecklistSummary(db, taskId),
        },
      });
      return true;
    }
    if (req.method === "DELETE") {
      db.prepare(`DELETE FROM task_checklist_items WHERE task_id = ?`).run(taskId);
      sendJson(res, 200, {
        success: true,
        data: {
          taskId,
          checklist: [],
          summary: { total: 0, completed: 0, percent: 0 },
        },
      });
      return true;
    }
  }

  const moveMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)\/move$/);
  if (req.method === "POST" && moveMatch) {
    const id = decodeURIComponent(moveMatch[1]);
    const body = await readBody(req);
    const direction = body.direction === "up" ? "up" : body.direction === "down" ? "down" : null;
    if (!direction) {
      sendJson(res, 400, { success: false, message: "direction deve ser 'up' ou 'down'." });
      return true;
    }
    const resMove = moveTaskDirection(db, userId, id, direction);
    if (!resMove) {
      sendJson(res, 404, { success: false, message: "Item não encontrado." });
    } else {
      sendJson(res, 200, { success: true, data: resMove });
    }
    return true;
  }

  const dupMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)\/duplicate$/);
  if (req.method === "POST" && dupMatch) {
    const id = decodeURIComponent(dupMatch[1]);
    const existing = db
      .prepare(`SELECT parent_id FROM tasks WHERE id = ? AND user_id = ?`)
      .get(id, userId);
    if (!existing) {
      sendJson(res, 404, { success: false, message: "Item não encontrado para duplicar." });
      return true;
    }
    const newId = duplicateTaskRecursive(db, userId, id, existing.parent_id ?? null, true);
    sendJson(res, 201, { success: true, data: getTaskById(db, userId, newId) });
    return true;
  }

  // GET / PUT / DELETE /api/manager/tasks/:id
  const taskMatch = pathname.match(/^\/api\/manager\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const id = decodeURIComponent(taskMatch[1]);
    if (req.method === "GET") {
      const task = getTaskById(db, userId, id);
      if (!task) {
        sendJson(res, 404, { success: false, message: "Tarefa não encontrada." });
      } else {
        sendJson(res, 200, { success: true, data: task });
      }
      return true;
    }
    if (req.method === "PUT") {
      const existing = db
        .prepare(
          `SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index
           FROM tasks
           WHERE id = ? AND user_id = ?`
        )
        .get(id, userId);
      if (!existing) {
        sendJson(res, 404, { success: false, message: "Tarefa não encontrada." });
        return true;
      }

      const body = await readBody(req);
      const nextIsProject =
        body.isProject !== undefined ? Boolean(body.isProject) : Boolean(existing.is_project);
      const nextTitle =
        body.title !== undefined && String(body.title).trim()
          ? String(body.title).trim()
          : existing.title;
      const nextDesc =
        body.description !== undefined ? String(body.description).trim() : existing.description;
      const nextColor = body.color !== undefined ? String(body.color) : existing.color;
      const nextIcon =
        body.icon !== undefined
          ? String(body.icon)
          : nextIsProject
            ? "fa-solid fa-folder"
            : existing.icon || "fa-solid fa-list-check";
      const nextTime = nextIsProject
        ? null
        : body.time !== undefined
          ? body.time
          : existing.time || "Indefinido";
      const nextStatus = nextIsProject
        ? null
        : body.status !== undefined
          ? body.status
          : existing.status || "nao-comeocou";

      db.prepare(
        `UPDATE tasks
         SET title = ?, description = ?, color = ?, icon = ?, is_project = ?, time = ?, status = ?
         WHERE id = ? AND user_id = ?`
      ).run(nextTitle, nextDesc, nextColor, nextIcon, nextIsProject ? 1 : 0, nextTime, nextStatus, id, userId);

      // Se é projeto e a cor foi alterada, propaga recursivamente para filhos
      if (nextIsProject && body.color && body.color !== existing.color) {
        propagateColor(db, id, nextColor);
      }

      sendJson(res, 200, { success: true, data: getTaskById(db, userId, id) });
      return true;
    }
    if (req.method === "DELETE") {
      const exists = db
        .prepare(`SELECT id FROM tasks WHERE id = ? AND user_id = ?`)
        .get(id, userId);
      if (!exists) {
        sendJson(res, 404, { success: false, message: "Tarefa não encontrada." });
        return true;
      }
      deleteTaskRecursive(db, id);
      sendJson(res, 200, { success: true, data: { deleted: id } });
      return true;
    }
  }

  return false;
}
