use crate::auth::require_auth_user;
use crate::server::ServerState;
use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, patch, post, put},
    Json, Router,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

static UID_COUNTER: AtomicU64 = AtomicU64::new(1);

fn uid(prefix: &str) -> String {
    let ts = Utc::now().timestamp_millis();
    let seq = UID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}_{ts}_{seq}")
}

pub fn init_manager_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "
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
        ",
    )
    .map_err(|e| format!("Falha ao criar tabelas do Gerenciador de Projetos: {e}"))?;

    Ok(())
}

pub fn attach_manager_routes(router: Router<Arc<ServerState>>) -> Router<Arc<ServerState>> {
    router
        .route("/api/manager/statistics", get(get_statistics_handler))
        .route(
            "/api/manager/checklist-templates",
            get(list_templates).post(create_template),
        )
        .route(
            "/api/manager/checklist-templates/:id",
            get(get_template).put(update_template).delete(delete_template),
        )
        .route(
            "/api/manager/tasks/checklist/items/:item_id/toggle",
            patch(toggle_checklist_item_handler),
        )
        .route(
            "/api/manager/tasks/checklist/items/:item_id",
            put(update_checklist_item_handler).delete(delete_checklist_item_handler),
        )
        .route("/api/manager/tasks/reorder", put(reorder_tasks_handler))
        .route("/api/manager/tasks", get(list_tasks).post(create_task))
        .route("/api/manager/tasks/:id/move", post(move_task_handler))
        .route(
            "/api/manager/tasks/:id/duplicate",
            post(duplicate_task_handler),
        )
        .route(
            "/api/manager/tasks/:id/checklist",
            get(get_task_checklist_handler).delete(clear_task_checklist_handler),
        )
        .route(
            "/api/manager/tasks/:id/checklist/attach-template",
            post(attach_template_handler),
        )
        .route(
            "/api/manager/tasks/:id/checklist/items",
            post(add_task_checklist_item_handler),
        )
        .route(
            "/api/manager/tasks/:id",
            get(get_task_handler)
                .put(update_task_handler)
                .delete(delete_task_handler),
        )
}

fn err(status: StatusCode, message: impl Into<String>) -> (StatusCode, Json<Value>) {
    (
        status,
        Json(json!({ "success": false, "message": message.into() })),
    )
}

fn ok(data: Value) -> (StatusCode, Json<Value>) {
    (StatusCode::OK, Json(json!({ "success": true, "data": data })))
}

fn created(data: Value) -> (StatusCode, Json<Value>) {
    (
        StatusCode::CREATED,
        Json(json!({ "success": true, "data": data })),
    )
}

// ============================================================
// INTERNAL DATA STRUCTS & TREE BUILDERS
// ============================================================

#[derive(Clone)]
struct ChkRow {
    id: String,
    task_id: String,
    template_id: Option<String>,
    parent_item_id: Option<String>,
    title: String,
    is_completed: bool,
    order_index: i64,
    completed_at: Option<String>,
    created_at: String,
}

#[derive(Clone)]
struct TplItemRow {
    id: String,
    template_id: String,
    parent_item_id: Option<String>,
    title: String,
    order_index: i64,
    created_at: String,
}

#[derive(Clone)]
struct TaskRow {
    id: String,
    parent_id: Option<String>,
    title: String,
    description: String,
    color: String,
    icon: String,
    is_project: bool,
    time: Option<String>,
    status: Option<String>,
    order_index: i64,
    created_at: String,
}

fn build_checklist_tree(rows: &[ChkRow]) -> Vec<Value> {
    let mut children_map: HashMap<Option<String>, Vec<&ChkRow>> = HashMap::new();
    let known_ids: HashSet<&str> = rows.iter().map(|r| r.id.as_str()).collect();

    for r in rows {
        let key = match &r.parent_item_id {
            Some(pid) if known_ids.contains(pid.as_str()) => Some(pid.clone()),
            _ => None,
        };
        children_map.entry(key).or_default().push(r);
    }

    fn to_node(row: &ChkRow, map: &HashMap<Option<String>, Vec<&ChkRow>>) -> Value {
        let subs: Vec<Value> = map
            .get(&Some(row.id.clone()))
            .map(|list| list.iter().map(|c| to_node(c, map)).collect())
            .unwrap_or_default();

        json!({
            "id": row.id,
            "taskId": row.task_id,
            "templateId": row.template_id,
            "parentItemId": row.parent_item_id,
            "title": row.title,
            "isCompleted": row.is_completed,
            "orderIndex": row.order_index,
            "completedAt": row.completed_at,
            "createdAt": row.created_at,
            "subitems": subs
        })
    }

    children_map
        .get(&None)
        .map(|roots| roots.iter().map(|r| to_node(r, &children_map)).collect())
        .unwrap_or_default()
}

fn build_template_items_tree(rows: &[TplItemRow]) -> Vec<Value> {
    let mut children_map: HashMap<Option<String>, Vec<&TplItemRow>> = HashMap::new();
    let known_ids: HashSet<&str> = rows.iter().map(|r| r.id.as_str()).collect();

    for r in rows {
        let key = match &r.parent_item_id {
            Some(pid) if known_ids.contains(pid.as_str()) => Some(pid.clone()),
            _ => None,
        };
        children_map.entry(key).or_default().push(r);
    }

    fn to_node(row: &TplItemRow, map: &HashMap<Option<String>, Vec<&TplItemRow>>) -> Value {
        let subs: Vec<Value> = map
            .get(&Some(row.id.clone()))
            .map(|list| list.iter().map(|c| to_node(c, map)).collect())
            .unwrap_or_default();

        json!({
            "id": row.id,
            "templateId": row.template_id,
            "parentItemId": row.parent_item_id,
            "title": row.title,
            "orderIndex": row.order_index,
            "createdAt": row.created_at,
            "subitems": subs
        })
    }

    children_map
        .get(&None)
        .map(|roots| roots.iter().map(|r| to_node(r, &children_map)).collect())
        .unwrap_or_default()
}

fn query_task_checklist_rows(conn: &Connection, task_id: &str) -> Result<Vec<ChkRow>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at
             FROM task_checklist_items
             WHERE task_id = ?1
             ORDER BY order_index ASC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![task_id], |r| {
            Ok(ChkRow {
                id: r.get(0)?,
                task_id: r.get(1)?,
                template_id: r.get(2)?,
                parent_item_id: r.get(3)?,
                title: r.get(4)?,
                is_completed: r.get::<_, i64>(5)? != 0,
                order_index: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                completed_at: r.get(7)?,
                created_at: r.get::<_, Option<String>>(8)?.unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn summarize_checklist(rows: &[ChkRow]) -> Value {
    let total = rows.len() as i64;
    let completed = rows.iter().filter(|r| r.is_completed).count() as i64;
    let percent = if total > 0 {
        ((completed as f64 / total as f64) * 100.0).round() as i64
    } else {
        0
    };
    json!({
        "total": total,
        "completed": completed,
        "percent": percent
    })
}

fn query_template_by_id(
    conn: &Connection,
    id: &str,
    user_id: &str,
) -> Result<Option<Value>, String> {
    let tpl: Option<(String, String, Option<String>, Option<String>)> = conn
        .query_row(
            "SELECT id, title, description, created_at FROM checklist_templates WHERE id = ?1 AND user_id = ?2",
            params![id, user_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (tid, title, desc, created_at) = match tpl {
        Some(t) => t,
        None => return Ok(None),
    };

    let mut stmt = conn
        .prepare(
            "SELECT id, template_id, parent_item_id, title, order_index, created_at
             FROM checklist_template_items
             WHERE template_id = ?1
             ORDER BY order_index ASC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows: Vec<TplItemRow> = stmt
        .query_map(params![tid], |r| {
            Ok(TplItemRow {
                id: r.get(0)?,
                template_id: r.get(1)?,
                parent_item_id: r.get(2)?,
                title: r.get(3)?,
                order_index: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                created_at: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    Ok(Some(json!({
        "id": tid,
        "title": title,
        "description": desc.unwrap_or_default(),
        "createdAt": created_at.unwrap_or_default(),
        "items": build_template_items_tree(&rows)
    })))
}

fn query_all_templates(conn: &Connection, user_id: &str) -> Result<Vec<Value>, String> {
    let mut t_stmt = conn
        .prepare(
            "SELECT id, title, description, created_at
             FROM checklist_templates
             WHERE user_id = ?1
             ORDER BY created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let templates: Vec<(String, String, String, String)> = t_stmt
        .query_map(params![user_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                r.get::<_, Option<String>>(3)?.unwrap_or_default(),
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut i_stmt = conn
        .prepare(
            "SELECT id, template_id, parent_item_id, title, order_index, created_at
             FROM checklist_template_items
             ORDER BY order_index ASC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let all_items: Vec<TplItemRow> = i_stmt
        .query_map([], |r| {
            Ok(TplItemRow {
                id: r.get(0)?,
                template_id: r.get(1)?,
                parent_item_id: r.get(2)?,
                title: r.get(3)?,
                order_index: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                created_at: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut by_tpl: HashMap<String, Vec<TplItemRow>> = HashMap::new();
    for item in all_items {
        by_tpl.entry(item.template_id.clone()).or_default().push(item);
    }

    Ok(templates
        .into_iter()
        .map(|(id, title, desc, created_at)| {
            let items = by_tpl.get(&id).map(|v| build_template_items_tree(v)).unwrap_or_default();
            json!({
                "id": id,
                "title": title,
                "description": desc,
                "createdAt": created_at,
                "items": items
            })
        })
        .collect())
}

fn insert_template_items(conn: &Connection, template_id: &str, items: &[Value]) -> Result<(), String> {
    let now = Utc::now().to_rfc3339();
    for (idx, item) in items.iter().enumerate() {
        let title = if let Some(s) = item.as_str() {
            s.trim().to_string()
        } else {
            item.get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string()
        };
        if title.is_empty() {
            continue;
        }
        let parent_id = uid("titem");
        conn.execute(
            "INSERT INTO checklist_template_items (id, template_id, parent_item_id, title, order_index, created_at)
             VALUES (?1, ?2, NULL, ?3, ?4, ?5)",
            params![parent_id, template_id, title, idx as i64, now],
        )
        .map_err(|e| e.to_string())?;

        if let Some(subitems) = item.get("subitems").and_then(|v| v.as_array()) {
            for (sub_idx, sub) in subitems.iter().enumerate() {
                let sub_title = if let Some(s) = sub.as_str() {
                    s.trim().to_string()
                } else {
                    sub.get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string()
                };
                if sub_title.is_empty() {
                    continue;
                }
                let sub_id = uid("tsub");
                conn.execute(
                    "INSERT INTO checklist_template_items (id, template_id, parent_item_id, title, order_index, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                    params![sub_id, template_id, parent_id, sub_title, sub_idx as i64, now],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

fn insert_custom_task_checklist(
    conn: &Connection,
    task_id: &str,
    items: &[Value],
    template_id: Option<&str>,
) -> Result<(), String> {
    let max_idx: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(order_index), -1) FROM task_checklist_items WHERE task_id = ?1 AND parent_item_id IS NULL",
            params![task_id],
            |r| r.get(0),
        )
        .unwrap_or(-1);
    let mut next_idx = max_idx + 1;
    let now = Utc::now().to_rfc3339();

    for item in items {
        let title = if let Some(s) = item.as_str() {
            s.trim().to_string()
        } else {
            item.get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string()
        };
        if title.is_empty() {
            continue;
        }
        let parent_id = uid("chk");
        conn.execute(
            "INSERT INTO task_checklist_items
             (id, task_id, template_id, parent_item_id, title, is_completed, order_index, created_at)
             VALUES (?1, ?2, ?3, NULL, ?4, 0, ?5, ?6)",
            params![parent_id, task_id, template_id, title, next_idx, now],
        )
        .map_err(|e| e.to_string())?;
        next_idx += 1;

        if let Some(subitems) = item.get("subitems").and_then(|v| v.as_array()) {
            for (sub_idx, sub) in subitems.iter().enumerate() {
                let sub_title = if let Some(s) = sub.as_str() {
                    s.trim().to_string()
                } else {
                    sub.get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string()
                };
                if sub_title.is_empty() {
                    continue;
                }
                let sub_id = uid("chksub");
                conn.execute(
                    "INSERT INTO task_checklist_items
                     (id, task_id, template_id, parent_item_id, title, is_completed, order_index, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
                    params![sub_id, task_id, template_id, parent_id, sub_title, sub_idx as i64, now],
                )
                .map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

fn attach_template_inner(
    conn: &Connection,
    user_id: &str,
    task_id: &str,
    template_id: &str,
    replace_existing: bool,
) -> Result<Value, String> {
    let tpl = query_template_by_id(conn, template_id, user_id)?
        .ok_or_else(|| "Template de checklist não encontrado.".to_string())?;

    if replace_existing {
        conn.execute(
            "DELETE FROM task_checklist_items WHERE task_id = ?1",
            params![task_id],
        )
        .map_err(|e| e.to_string())?;
    }

    let items = tpl
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    insert_custom_task_checklist(conn, task_id, &items, Some(template_id))?;

    let rows = query_task_checklist_rows(conn, task_id)?;
    Ok(json!({
        "checklist": build_checklist_tree(&rows),
        "summary": summarize_checklist(&rows)
    }))
}

fn toggle_checklist_item_inner(
    conn: &Connection,
    item_id: &str,
    explicit: Option<bool>,
) -> Result<Option<Value>, String> {
    let current: Option<(String, String, Option<String>, String, i64)> = conn
        .query_row(
            "SELECT id, task_id, parent_item_id, title, is_completed
             FROM task_checklist_items WHERE id = ?1",
            params![item_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (id, task_id, parent_item_id, title, is_completed) = match current {
        Some(c) => c,
        None => return Ok(None),
    };

    let new_state = match explicit {
        Some(b) => if b { 1i64 } else { 0i64 },
        None => if is_completed != 0 { 0i64 } else { 1i64 },
    };
    let completed_at: Option<String> = if new_state == 1 {
        Some(Utc::now().to_rfc3339())
    } else {
        None
    };

    conn.execute(
        "UPDATE task_checklist_items SET is_completed = ?1, completed_at = ?2 WHERE id = ?3",
        params![new_state, completed_at, id],
    )
    .map_err(|e| e.to_string())?;

    // Propaga pai -> filhos
    conn.execute(
        "UPDATE task_checklist_items SET is_completed = ?1, completed_at = ?2 WHERE parent_item_id = ?3",
        params![new_state, completed_at, id],
    )
    .map_err(|e| e.to_string())?;

    // Sincroniza filhos -> pai
    if let Some(ref pid) = parent_item_id {
        let mut s = conn
            .prepare("SELECT is_completed FROM task_checklist_items WHERE parent_item_id = ?1")
            .map_err(|e| e.to_string())?;
        let states: Vec<i64> = s
            .query_map(params![pid], |r| r.get(0))
            .map_err(|e| e.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;

        if !states.is_empty() {
            let all_done = states.iter().all(|&v| v == 1);
            let p_at: Option<String> = if all_done {
                Some(Utc::now().to_rfc3339())
            } else {
                None
            };
            conn.execute(
                "UPDATE task_checklist_items SET is_completed = ?1, completed_at = ?2 WHERE id = ?3",
                params![if all_done { 1 } else { 0 }, p_at, pid],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let rows = query_task_checklist_rows(conn, &task_id)?;
    Ok(Some(json!({
        "item": {
            "id": id,
            "taskId": task_id,
            "parentItemId": parent_item_id,
            "title": title,
            "isCompleted": new_state == 1,
            "completedAt": completed_at
        },
        "checklist": build_checklist_tree(&rows),
        "summary": summarize_checklist(&rows)
    })))
}

fn query_task_by_id(
    conn: &Connection,
    id: &str,
    user_id: &str,
) -> Result<Option<Value>, String> {
    let row: Option<TaskRow> = conn
        .query_row(
            "SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at
             FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![id, user_id],
            |r| {
                let is_p = r.get::<_, Option<i64>>(6)?.unwrap_or(0) != 0;
                Ok(TaskRow {
                    id: r.get(0)?,
                    parent_id: r.get(1)?,
                    title: r.get(2)?,
                    description: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    color: r
                        .get::<_, Option<String>>(4)?
                        .unwrap_or_else(|| "#6366f1".to_string()),
                    icon: r.get::<_, Option<String>>(5)?.unwrap_or_else(|| {
                        if is_p {
                            "fa-solid fa-folder".to_string()
                        } else {
                            "fa-solid fa-list-check".to_string()
                        }
                    }),
                    is_project: is_p,
                    time: r.get(7)?,
                    status: r.get(8)?,
                    order_index: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
                    created_at: r.get::<_, Option<String>>(10)?.unwrap_or_default(),
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let t = match row {
        Some(t) => t,
        None => return Ok(None),
    };

    let chk_rows = query_task_checklist_rows(conn, &t.id)?;
    Ok(Some(json!({
        "id": t.id,
        "parentId": t.parent_id,
        "title": t.title,
        "description": t.description,
        "color": t.color,
        "icon": t.icon,
        "isProject": t.is_project,
        "time": t.time,
        "status": t.status,
        "orderIndex": t.order_index,
        "createdAt": t.created_at,
        "checklist": build_checklist_tree(&chk_rows),
        "checklistSummary": summarize_checklist(&chk_rows),
        "subtasks": []
    })))
}

fn query_all_tasks_tree(conn: &Connection, user_id: &str) -> Result<Vec<Value>, String> {
    let mut t_stmt = conn
        .prepare(
            "SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at
             FROM tasks
             WHERE user_id = ?1
             ORDER BY order_index ASC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let tasks: Vec<TaskRow> = t_stmt
        .query_map(params![user_id], |r| {
            let is_p = r.get::<_, Option<i64>>(6)?.unwrap_or(0) != 0;
            Ok(TaskRow {
                id: r.get(0)?,
                parent_id: r.get(1)?,
                title: r.get(2)?,
                description: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                color: r
                    .get::<_, Option<String>>(4)?
                    .unwrap_or_else(|| "#6366f1".to_string()),
                icon: r.get::<_, Option<String>>(5)?.unwrap_or_else(|| {
                    if is_p {
                        "fa-solid fa-folder".to_string()
                    } else {
                        "fa-solid fa-list-check".to_string()
                    }
                }),
                is_project: is_p,
                time: r.get(7)?,
                status: r.get(8)?,
                order_index: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
                created_at: r.get::<_, Option<String>>(10)?.unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut c_stmt = conn
        .prepare(
            "SELECT id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at
             FROM task_checklist_items
             ORDER BY order_index ASC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let all_chk: Vec<ChkRow> = c_stmt
        .query_map([], |r| {
            Ok(ChkRow {
                id: r.get(0)?,
                task_id: r.get(1)?,
                template_id: r.get(2)?,
                parent_item_id: r.get(3)?,
                title: r.get(4)?,
                is_completed: r.get::<_, i64>(5)? != 0,
                order_index: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                completed_at: r.get(7)?,
                created_at: r.get::<_, Option<String>>(8)?.unwrap_or_default(),
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut chk_by_task: HashMap<String, Vec<ChkRow>> = HashMap::new();
    for c in all_chk {
        chk_by_task.entry(c.task_id.clone()).or_default().push(c);
    }

    let known_ids: HashSet<&str> = tasks.iter().map(|t| t.id.as_str()).collect();
    let mut children_map: HashMap<Option<String>, Vec<&TaskRow>> = HashMap::new();
    for t in &tasks {
        let key = match &t.parent_id {
            Some(pid) if known_ids.contains(pid.as_str()) => Some(pid.clone()),
            _ => None,
        };
        children_map.entry(key).or_default().push(t);
    }

    fn build_node(
        t: &TaskRow,
        children_map: &HashMap<Option<String>, Vec<&TaskRow>>,
        chk_by_task: &HashMap<String, Vec<ChkRow>>,
    ) -> Value {
        let empty = Vec::new();
        let chk_rows = chk_by_task.get(&t.id).unwrap_or(&empty);
        let subs: Vec<Value> = children_map
            .get(&Some(t.id.clone()))
            .map(|list| {
                list.iter()
                    .map(|c| build_node(c, children_map, chk_by_task))
                    .collect()
            })
            .unwrap_or_default();

        json!({
            "id": t.id,
            "parentId": t.parent_id,
            "title": t.title,
            "description": t.description,
            "color": t.color,
            "icon": t.icon,
            "isProject": t.is_project,
            "time": t.time,
            "status": t.status,
            "orderIndex": t.order_index,
            "createdAt": t.created_at,
            "checklist": build_checklist_tree(chk_rows),
            "checklistSummary": summarize_checklist(chk_rows),
            "subtasks": subs
        })
    }

    Ok(children_map
        .get(&None)
        .map(|roots| {
            roots
                .iter()
                .map(|r| build_node(r, &children_map, &chk_by_task))
                .collect()
        })
        .unwrap_or_default())
}

fn propagate_color_recursive(conn: &Connection, parent_id: &str, color: &str) -> Result<(), String> {
    let mut stmt = conn
        .prepare("SELECT id FROM tasks WHERE parent_id = ?1")
        .map_err(|e| e.to_string())?;
    let children: Vec<String> = stmt
        .query_map(params![parent_id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    for cid in children {
        conn.execute("UPDATE tasks SET color = ?1 WHERE id = ?2", params![color, cid])
            .map_err(|e| e.to_string())?;
        propagate_color_recursive(conn, &cid, color)?;
    }
    Ok(())
}

fn delete_task_recursive(conn: &Connection, id: &str) -> Result<(), String> {
    let mut stmt = conn
        .prepare("SELECT id FROM tasks WHERE parent_id = ?1")
        .map_err(|e| e.to_string())?;
    let children: Vec<String> = stmt
        .query_map(params![id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    for cid in children {
        delete_task_recursive(conn, &cid)?;
    }
    conn.execute("DELETE FROM task_checklist_items WHERE task_id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn clone_task_checklist(conn: &Connection, src_id: &str, dst_id: &str) -> Result<(), String> {
    let rows = query_task_checklist_rows(conn, src_id)?;
    if rows.is_empty() {
        return Ok(());
    }
    let now = Utc::now().to_rfc3339();
    let mut id_map: HashMap<String, String> = HashMap::new();

    for r in rows.iter().filter(|r| r.parent_item_id.is_none()) {
        let new_id = uid("chk");
        id_map.insert(r.id.clone(), new_id.clone());
        conn.execute(
            "INSERT INTO task_checklist_items
             (id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at)
             VALUES (?1, ?2, ?3, NULL, ?4, 0, ?5, NULL, ?6)",
            params![new_id, dst_id, r.template_id, r.title, r.order_index, now],
        )
        .map_err(|e| e.to_string())?;
    }

    for r in rows.iter().filter(|r| r.parent_item_id.is_some()) {
        let new_id = uid("chksub");
        let mapped_parent = r
            .parent_item_id
            .as_ref()
            .and_then(|pid| id_map.get(pid))
            .cloned();
        conn.execute(
            "INSERT INTO task_checklist_items
             (id, task_id, template_id, parent_item_id, title, is_completed, order_index, completed_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, NULL, ?7)",
            params![new_id, dst_id, r.template_id, mapped_parent, r.title, r.order_index, now],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

fn duplicate_task_recursive(
    conn: &Connection,
    user_id: &str,
    src_id: &str,
    new_parent_id: Option<&str>,
    is_root: bool,
) -> Result<Option<String>, String> {
    let src: Option<TaskRow> = conn
        .query_row(
            "SELECT id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at
             FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![src_id, user_id],
            |r| {
                let is_p = r.get::<_, Option<i64>>(6)?.unwrap_or(0) != 0;
                Ok(TaskRow {
                    id: r.get(0)?,
                    parent_id: r.get(1)?,
                    title: r.get(2)?,
                    description: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    color: r
                        .get::<_, Option<String>>(4)?
                        .unwrap_or_else(|| "#6366f1".to_string()),
                    icon: r.get::<_, Option<String>>(5)?.unwrap_or_else(|| {
                        if is_p {
                            "fa-solid fa-folder".to_string()
                        } else {
                            "fa-solid fa-list-check".to_string()
                        }
                    }),
                    is_project: is_p,
                    time: r.get(7)?,
                    status: r.get(8)?,
                    order_index: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
                    created_at: r.get::<_, Option<String>>(10)?.unwrap_or_default(),
                })
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let src = match src {
        Some(s) => s,
        None => return Ok(None),
    };

    let new_id = uid("task");
    let new_title = if is_root {
        format!("{} (Cópia)", src.title)
    } else {
        src.title.clone()
    };
    let new_status: Option<&str> = if src.is_project {
        None
    } else {
        Some("nao-comeocou")
    };
    let new_time: Option<String> = if src.is_project {
        None
    } else {
        Some(src.time.unwrap_or_else(|| "Indefinido".to_string()))
    };

    let order_index = if is_root {
        let max_ord: i64 = match new_parent_id {
            Some(pid) => conn
                .query_row(
                    "SELECT COALESCE(MAX(order_index), -1) FROM tasks WHERE parent_id = ?1 AND user_id = ?2",
                    params![pid, user_id],
                    |r| r.get(0),
                )
                .unwrap_or(-1),
            None => conn
                .query_row(
                    "SELECT COALESCE(MAX(order_index), -1) FROM tasks WHERE parent_id IS NULL AND user_id = ?1",
                    params![user_id],
                    |r| r.get(0),
                )
                .unwrap_or(-1),
        };
        max_ord + 1
    } else {
        src.order_index
    };

    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO tasks
         (id, user_id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            new_id,
            user_id,
            new_parent_id,
            new_title,
            src.description,
            src.color,
            src.icon,
            if src.is_project { 1 } else { 0 },
            new_time,
            new_status,
            order_index,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    clone_task_checklist(conn, src_id, &new_id)?;

    let mut s = conn
        .prepare("SELECT id FROM tasks WHERE parent_id = ?1 AND user_id = ?2 ORDER BY order_index ASC, created_at ASC")
        .map_err(|e| e.to_string())?;
    let sub_ids: Vec<String> = s
        .query_map(params![src_id, user_id], |r| r.get(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    for sid in sub_ids {
        duplicate_task_recursive(conn, user_id, &sid, Some(&new_id), false)?;
    }

    Ok(Some(new_id))
}

fn parse_hours(time_str: Option<&str>) -> f64 {
    let raw = match time_str {
        Some(s) => s.trim(),
        None => return 0.0,
    };
    let num_part: String = raw
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.' || *c == ',')
        .collect::<String>()
        .replace(',', ".");
    let parsed = match num_part.parse::<f64>() {
        Ok(v) if v.is_finite() => v,
        _ => return 0.0,
    };
    if raw.to_lowercase().contains('d') {
        parsed * 8.0
    } else {
        parsed
    }
}

// ============================================================
// HTTP HANDLERS
// ============================================================

async fn get_statistics_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let mut stmt = match conn.prepare("SELECT is_project, time, status FROM tasks WHERE user_id = ?1") {
        Ok(s) => s,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    let rows = match stmt.query_map(params![&user.id], |r| {
        Ok((
            r.get::<_, Option<i64>>(0)?.unwrap_or(0) != 0,
            r.get::<_, Option<String>>(1)?,
            r.get::<_, Option<String>>(2)?,
        ))
    }) {
        Ok(r) => r,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    };

    let mut total_count = 0i64;
    let mut project_count = 0i64;
    let mut task_count = 0i64;
    let mut completed_count = 0i64;
    let mut total_hours = 0.0f64;
    let mut nao_comecou = 0i64;
    let mut andamento = 0i64;
    let mut pausada = 0i64;
    let mut finalizada = 0i64;

    for r in rows.flatten() {
        total_count += 1;
        if r.0 {
            project_count += 1;
            continue;
        }
        task_count += 1;
        total_hours += parse_hours(r.1.as_deref());
        match r.2.as_deref() {
            Some("finalizada") => {
                completed_count += 1;
                finalizada += 1;
            }
            Some("andamento") => andamento += 1,
            Some("pause") => pausada += 1,
            _ => nao_comecou += 1,
        }
    }

    let (chk_total, chk_completed): (i64, i64) = conn
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(CASE WHEN c.is_completed = 1 THEN 1 ELSE 0 END), 0)
             FROM task_checklist_items c
             JOIN tasks t ON t.id = c.task_id
             WHERE t.user_id = ?1",
            params![&user.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0, 0));

    let denom = if task_count > 0 { task_count } else { total_count };
    let completion_rate = if denom > 0 {
        ((completed_count as f64 / denom as f64) * 100.0).round() as i64
    } else {
        0
    };
    let checklist_rate = if chk_total > 0 {
        ((chk_completed as f64 / chk_total as f64) * 100.0).round() as i64
    } else {
        0
    };

    let mut status_counts = Map::new();
    status_counts.insert("Não Começou".to_string(), Value::from(nao_comecou));
    status_counts.insert("Em Andamento".to_string(), Value::from(andamento));
    status_counts.insert("Pausada".to_string(), Value::from(pausada));
    status_counts.insert("Finalizada".to_string(), Value::from(finalizada));

    ok(json!({
        "totalCount": total_count,
        "projectCount": project_count,
        "taskCount": task_count,
        "completedCount": completed_count,
        "totalTimeHours": (total_hours * 10.0).round() / 10.0,
        "completionRate": completion_rate,
        "statusCounts": status_counts,
        "checklistTotal": chk_total,
        "checklistCompleted": chk_completed,
        "checklistRate": checklist_rate
    }))
}

async fn list_tasks(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match query_all_tasks_tree(&conn, &user.id) {
        Ok(tree) => ok(Value::Array(tree)),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_task_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match query_task_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => ok(t),
        Ok(None) => err(StatusCode::NOT_FOUND, "Tarefa não encontrada."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_task(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let title = body
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if title.is_empty() {
        return err(StatusCode::BAD_REQUEST, "Título é obrigatório.");
    }

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let id = body
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string())
        .unwrap_or_else(|| uid("task"));

    let parent_id = body
        .get("parentId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string());

    let is_project = if parent_id.is_some() {
        false
    } else {
        body.get("isProject").and_then(|v| v.as_bool()).unwrap_or(false)
    };

    let mut color = body
        .get("color")
        .and_then(|v| v.as_str())
        .unwrap_or("#6366f1")
        .to_string();
    if let Some(ref pid) = parent_id {
        if let Ok(Some(p_color)) = conn
            .query_row(
                "SELECT color FROM tasks WHERE id = ?1 AND user_id = ?2",
                params![pid, &user.id],
                |r| r.get::<_, Option<String>>(0),
            )
            .optional()
        {
            if let Some(c) = p_color {
                color = c;
            }
        }
    }

    let max_ord: i64 = match &parent_id {
        Some(pid) => conn
            .query_row(
                "SELECT COALESCE(MAX(order_index), -1) FROM tasks WHERE parent_id = ?1 AND user_id = ?2",
                params![pid, &user.id],
                |r| r.get(0),
            )
            .unwrap_or(-1),
        None => conn
            .query_row(
                "SELECT COALESCE(MAX(order_index), -1) FROM tasks WHERE parent_id IS NULL AND user_id = ?1",
                params![&user.id],
                |r| r.get(0),
            )
            .unwrap_or(-1),
    };

    let desc = body
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let icon = body
        .get("icon")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            if is_project {
                "fa-solid fa-folder".to_string()
            } else {
                "fa-solid fa-list-check".to_string()
            }
        });
    let time: Option<String> = if is_project {
        None
    } else {
        Some(
            body.get("time")
                .and_then(|v| v.as_str())
                .unwrap_or("Indefinido")
                .to_string(),
        )
    };
    let status: Option<String> = if is_project {
        None
    } else {
        Some(
            body.get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("nao-comeocou")
                .to_string(),
        )
    };

    let now = Utc::now().to_rfc3339();
    if let Err(e) = conn.execute(
        "INSERT INTO tasks
         (id, user_id, parent_id, title, description, color, icon, is_project, time, status, order_index, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            id,
            &user.id,
            parent_id,
            title,
            desc,
            color,
            icon,
            if is_project { 1 } else { 0 },
            time,
            status,
            max_ord + 1,
            now
        ],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    let tpl_id = body
        .get("checklistTemplateId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty());

    if let Some(items) = body.get("checklistItems").and_then(|v| v.as_array()) {
        if !items.is_empty() {
            let _ = insert_custom_task_checklist(&conn, &id, items, tpl_id);
        } else if let Some(tid) = tpl_id {
            let _ = attach_template_inner(&conn, &user.id, &id, tid, false);
        }
    } else if let Some(tid) = tpl_id {
        let _ = attach_template_inner(&conn, &user.id, &id, tid, false);
    }

    match query_task_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => created(t),
        Ok(None) => err(StatusCode::INTERNAL_SERVER_ERROR, "Tarefa criada não encontrada."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn update_task_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let existing: Option<(String, String, String, String, bool, Option<String>, Option<String>)> =
        conn.query_row(
            "SELECT title, description, color, icon, is_project, time, status FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    r.get::<_, Option<String>>(2)?
                        .unwrap_or_else(|| "#6366f1".to_string()),
                    r.get::<_, Option<String>>(3)?
                        .unwrap_or_else(|| "fa-solid fa-list-check".to_string()),
                    r.get::<_, Option<i64>>(4)?.unwrap_or(0) != 0,
                    r.get(5)?,
                    r.get(6)?,
                ))
            },
        )
        .optional()
        .unwrap_or(None);

    let (old_title, old_desc, old_color, old_icon, old_is_proj, old_time, old_status) =
        match existing {
            Some(e) => e,
            None => return err(StatusCode::NOT_FOUND, "Tarefa não encontrada."),
        };

    let next_is_proj = body
        .get("isProject")
        .and_then(|v| v.as_bool())
        .unwrap_or(old_is_proj);
    let next_title = body
        .get("title")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(&old_title)
        .to_string();
    let next_desc = body
        .get("description")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .unwrap_or(old_desc);
    let next_color = body
        .get("color")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| old_color.clone());
    let next_icon = body
        .get("icon")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            if next_is_proj {
                "fa-solid fa-folder".to_string()
            } else {
                old_icon
            }
        });
    let next_time: Option<String> = if next_is_proj {
        None
    } else {
        body.get("time")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or(old_time)
            .or_else(|| Some("Indefinido".to_string()))
    };
    let next_status: Option<String> = if next_is_proj {
        None
    } else {
        body.get("status")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or(old_status)
            .or_else(|| Some("nao-comeocou".to_string()))
    };

    if let Err(e) = conn.execute(
        "UPDATE tasks
         SET title = ?1, description = ?2, color = ?3, icon = ?4, is_project = ?5, time = ?6, status = ?7
         WHERE id = ?8 AND user_id = ?9",
        params![
            next_title,
            next_desc,
            next_color,
            next_icon,
            if next_is_proj { 1 } else { 0 },
            next_time,
            next_status,
            id,
            &user.id
        ],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    if next_is_proj && next_color != old_color {
        let _ = propagate_color_recursive(&conn, &id, &next_color);
    }

    match query_task_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => ok(t),
        Ok(None) => err(StatusCode::NOT_FOUND, "Tarefa não encontrada."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn delete_task_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if exists.is_none() {
        return err(StatusCode::NOT_FOUND, "Tarefa não encontrada.");
    }
    match delete_task_recursive(&conn, &id) {
        Ok(()) => ok(json!({ "deleted": id })),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn duplicate_task_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let parent_id: Option<Option<String>> = conn
        .query_row(
            "SELECT parent_id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);

    let pid = match parent_id {
        Some(p) => p,
        None => return err(StatusCode::NOT_FOUND, "Item não encontrado para duplicar."),
    };

    match duplicate_task_recursive(&conn, &user.id, &id, pid.as_deref(), true) {
        Ok(Some(new_id)) => match query_task_by_id(&conn, &new_id, &user.id) {
            Ok(Some(t)) => created(t),
            Ok(None) => err(StatusCode::INTERNAL_SERVER_ERROR, "Erro ao recuperar cópia."),
            Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
        },
        Ok(None) => err(StatusCode::NOT_FOUND, "Item não encontrado."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn reorder_tasks_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let items = body
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    for (idx, it) in items.iter().enumerate() {
        if let Some(tid) = it.get("id").and_then(|v| v.as_str()) {
            let ord = it
                .get("orderIndex")
                .and_then(|v| v.as_i64())
                .unwrap_or(idx as i64);
            let _ = conn.execute(
                "UPDATE tasks SET order_index = ?1 WHERE id = ?2 AND user_id = ?3",
                params![ord, tid, &user.id],
            );
        }
    }

    ok(json!({ "updated": items.len() }))
}

async fn move_task_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let direction = match body.get("direction").and_then(|v| v.as_str()) {
        Some("up") => "up",
        Some("down") => "down",
        _ => return err(StatusCode::BAD_REQUEST, "direction deve ser 'up' ou 'down'."),
    };

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let parent_opt: Option<Option<String>> = conn
        .query_row(
            "SELECT parent_id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);

    let parent_id = match parent_opt {
        Some(p) => p,
        None => return err(StatusCode::NOT_FOUND, "Item não encontrado."),
    };

    let mut siblings: Vec<String> = match parent_id {
        Some(ref pid) => {
            let mut s = match conn.prepare(
                "SELECT id FROM tasks WHERE parent_id = ?1 AND user_id = ?2 ORDER BY order_index ASC, created_at ASC",
            ) {
                Ok(s) => s,
                Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            };
            let res = s
                .query_map(params![pid, &user.id], |r| r.get(0))
                .and_then(|rows| rows.collect::<Result<Vec<String>, _>>());
            match res {
                Ok(v) => v,
                Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            }
        }
        None => {
            let mut s = match conn.prepare(
                "SELECT id FROM tasks WHERE parent_id IS NULL AND user_id = ?1 ORDER BY order_index ASC, created_at ASC",
            ) {
                Ok(s) => s,
                Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            };
            let res = s
                .query_map(params![&user.id], |r| r.get(0))
                .and_then(|rows| rows.collect::<Result<Vec<String>, _>>());
            match res {
                Ok(v) => v,
                Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
            }
        }
    };

    let pos = match siblings.iter().position(|s| s == &id) {
        Some(p) => p,
        None => return ok(json!({ "moved": false })),
    };

    let target = if direction == "up" {
        if pos == 0 {
            return ok(json!({ "moved": false, "reason": "Já está no topo" }));
        }
        pos - 1
    } else {
        if pos + 1 >= siblings.len() {
            return ok(json!({ "moved": false, "reason": "Já está no final" }));
        }
        pos + 1
    };

    let item = siblings.remove(pos);
    siblings.insert(target, item);

    for (i, sid) in siblings.iter().enumerate() {
        let _ = conn.execute(
            "UPDATE tasks SET order_index = ?1 WHERE id = ?2",
            params![i as i64, sid],
        );
    }

    ok(json!({ "moved": true, "newIndex": target }))
}

// ============================================================
// TEMPLATES HANDLERS
// ============================================================

async fn list_templates(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match query_all_templates(&conn, &user.id) {
        Ok(list) => ok(Value::Array(list)),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn get_template(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match query_template_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => ok(t),
        Ok(None) => err(StatusCode::NOT_FOUND, "Template não encontrado."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn create_template(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let title = body
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if title.is_empty() {
        return err(StatusCode::BAD_REQUEST, "Título do template é obrigatório.");
    }
    let desc = body
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let items = body
        .get("items")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let id = uid("tpl");
    let now = Utc::now().to_rfc3339();
    if let Err(e) = conn.execute(
        "INSERT INTO checklist_templates (id, user_id, title, description, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, &user.id, title, desc, now],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    if let Err(e) = insert_template_items(&conn, &id, &items) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e);
    }

    match query_template_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => created(t),
        Ok(None) => err(StatusCode::INTERNAL_SERVER_ERROR, "Erro ao recuperar template."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn update_template(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let existing = match query_template_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => t,
        Ok(None) => return err(StatusCode::NOT_FOUND, "Template não encontrado."),
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let title = body
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or_else(|| existing.get("title").and_then(|v| v.as_str()).unwrap_or(""))
        .trim()
        .to_string();
    if title.is_empty() {
        return err(StatusCode::BAD_REQUEST, "Título do template é obrigatório.");
    }
    let desc = body
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or_else(|| existing.get("description").and_then(|v| v.as_str()).unwrap_or(""))
        .trim()
        .to_string();

    if let Err(e) = conn.execute(
        "UPDATE checklist_templates SET title = ?1, description = ?2 WHERE id = ?3 AND user_id = ?4",
        params![title, desc, id, &user.id],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    if let Some(items) = body.get("items").and_then(|v| v.as_array()) {
        let _ = conn.execute(
            "DELETE FROM checklist_template_items WHERE template_id = ?1",
            params![id],
        );
        if let Err(e) = insert_template_items(&conn, &id, items) {
            return err(StatusCode::INTERNAL_SERVER_ERROR, e);
        }
    }

    match query_template_by_id(&conn, &id, &user.id) {
        Ok(Some(t)) => ok(t),
        Ok(None) => err(StatusCode::NOT_FOUND, "Template não encontrado."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn delete_template(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    match conn.execute(
        "DELETE FROM checklist_templates WHERE id = ?1 AND user_id = ?2",
        params![id, &user.id],
    ) {
        Ok(0) => err(StatusCode::NOT_FOUND, "Template não encontrado."),
        Ok(_) => ok(json!({ "deleted": id })),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()),
    }
}

// ============================================================
// TASK CHECKLIST HANDLERS
// ============================================================

async fn get_task_checklist_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(task_id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let owned: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![&task_id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if owned.is_none() {
        return err(StatusCode::NOT_FOUND, "Tarefa não encontrada.");
    }
    match query_task_checklist_rows(&conn, &task_id) {
        Ok(rows) => ok(json!({
            "checklist": build_checklist_tree(&rows),
            "summary": summarize_checklist(&rows)
        })),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn clear_task_checklist_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(task_id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let owned: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![&task_id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if owned.is_none() {
        return err(StatusCode::NOT_FOUND, "Tarefa não encontrada.");
    }
    if let Err(e) = conn.execute(
        "DELETE FROM task_checklist_items WHERE task_id = ?1",
        params![task_id],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }
    ok(json!({
        "taskId": task_id,
        "checklist": [],
        "summary": { "total": 0, "completed": 0, "percent": 0 }
    }))
}

async fn attach_template_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(task_id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let tpl_id = match body.get("templateId").and_then(|v| v.as_str()) {
        Some(s) if !s.trim().is_empty() => s.to_string(),
        _ => return err(StatusCode::BAD_REQUEST, "templateId é obrigatório."),
    };
    let replace = body
        .get("replaceExisting")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let owned: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![&task_id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if owned.is_none() {
        return err(StatusCode::NOT_FOUND, "Tarefa não encontrada.");
    }
    match attach_template_inner(&conn, &user.id, &task_id, &tpl_id, replace) {
        Ok(data) => ok(data),
        Err(e) => err(StatusCode::BAD_REQUEST, e),
    }
}

async fn add_task_checklist_item_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(task_id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let title = body
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if title.is_empty() {
        return err(StatusCode::BAD_REQUEST, "Título do passo é obrigatório.");
    }
    let parent_item_id = body
        .get("parentItemId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string());
    let template_id = body
        .get("templateId")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty())
        .map(|s| s.to_string());

    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let owned: Option<String> = conn
        .query_row(
            "SELECT id FROM tasks WHERE id = ?1 AND user_id = ?2",
            params![&task_id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if owned.is_none() {
        return err(StatusCode::NOT_FOUND, "Tarefa não encontrada.");
    }

    let max_idx: i64 = match &parent_item_id {
        Some(pid) => conn
            .query_row(
                "SELECT COALESCE(MAX(order_index), -1) FROM task_checklist_items WHERE task_id = ?1 AND parent_item_id = ?2",
                params![task_id, pid],
                |r| r.get(0),
            )
            .unwrap_or(-1),
        None => conn
            .query_row(
                "SELECT COALESCE(MAX(order_index), -1) FROM task_checklist_items WHERE task_id = ?1 AND parent_item_id IS NULL",
                params![task_id],
                |r| r.get(0),
            )
            .unwrap_or(-1),
    };

    let id = uid("chk");
    let now = Utc::now().to_rfc3339();
    if let Err(e) = conn.execute(
        "INSERT INTO task_checklist_items
         (id, task_id, template_id, parent_item_id, title, is_completed, order_index, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, ?7)",
        params![id, task_id, template_id, parent_item_id, title, max_idx + 1, now],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    if let Some(ref pid) = parent_item_id {
        let _ = conn.execute(
            "UPDATE task_checklist_items SET is_completed = 0, completed_at = NULL WHERE id = ?1",
            params![pid],
        );
    }

    let rows = match query_task_checklist_rows(&conn, &task_id) {
        Ok(r) => r,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    created(json!({
        "item": {
            "id": id,
            "taskId": task_id,
            "templateId": template_id,
            "parentItemId": parent_item_id,
            "title": title,
            "isCompleted": false,
            "orderIndex": max_idx + 1,
            "completedAt": null,
            "createdAt": now,
            "subitems": []
        },
        "checklist": build_checklist_tree(&rows),
        "summary": summarize_checklist(&rows)
    }))
}

async fn toggle_checklist_item_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(item_id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let explicit = body.get("isCompleted").and_then(|v| v.as_bool());
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };
    let owned: Option<String> = conn
        .query_row(
            "SELECT c.id FROM task_checklist_items c JOIN tasks t ON t.id = c.task_id WHERE c.id = ?1 AND t.user_id = ?2",
            params![&item_id, &user.id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if owned.is_none() {
        return err(StatusCode::NOT_FOUND, "Item de checklist não encontrado.");
    }
    match toggle_checklist_item_inner(&conn, &item_id, explicit) {
        Ok(Some(data)) => ok(data),
        Ok(None) => err(StatusCode::NOT_FOUND, "Item de checklist não encontrado."),
        Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
    }
}

async fn update_checklist_item_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(item_id): Path<String>,
    Json(body): Json<Value>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let current: Option<(String, Option<String>, String, i64, Option<String>)> = conn
        .query_row(
            "SELECT c.task_id, c.parent_item_id, c.title, c.is_completed, c.completed_at
             FROM task_checklist_items c
             JOIN tasks t ON t.id = c.task_id
             WHERE c.id = ?1 AND t.user_id = ?2",
            params![item_id, &user.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .unwrap_or(None);

    let (task_id, parent_item_id, old_title, old_completed, old_completed_at) = match current {
        Some(c) => c,
        None => return err(StatusCode::NOT_FOUND, "Item de checklist não encontrado."),
    };

    let new_title = body
        .get("title")
        .and_then(|v| v.as_str())
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(&old_title)
        .to_string();

    if let Err(e) = conn.execute(
        "UPDATE task_checklist_items SET title = ?1 WHERE id = ?2",
        params![new_title, item_id],
    ) {
        return err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string());
    }

    if let Some(is_comp) = body.get("isCompleted").and_then(|v| v.as_bool()) {
        return match toggle_checklist_item_inner(&conn, &item_id, Some(is_comp)) {
            Ok(Some(data)) => ok(data),
            Ok(None) => err(StatusCode::NOT_FOUND, "Item não encontrado."),
            Err(e) => err(StatusCode::INTERNAL_SERVER_ERROR, e),
        };
    }

    let rows = match query_task_checklist_rows(&conn, &task_id) {
        Ok(r) => r,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    ok(json!({
        "item": {
            "id": item_id,
            "taskId": task_id,
            "parentItemId": parent_item_id,
            "title": new_title,
            "isCompleted": old_completed != 0,
            "completedAt": old_completed_at
        },
        "checklist": build_checklist_tree(&rows),
        "summary": summarize_checklist(&rows)
    }))
}

async fn delete_checklist_item_handler(
    State(state): State<Arc<ServerState>>,
    headers: HeaderMap,
    Path(item_id): Path<String>,
) -> impl IntoResponse {
    let user = match require_auth_user(&state, &headers) {
        Ok(u) => u,
        Err(e) => return e,
    };
    let conn = match state.db.lock_conn() {
        Ok(c) => c,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    let current: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT c.task_id, c.parent_item_id
             FROM task_checklist_items c
             JOIN tasks t ON t.id = c.task_id
             WHERE c.id = ?1 AND t.user_id = ?2",
            params![item_id, &user.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .unwrap_or(None);

    let (task_id, parent_item_id) = match current {
        Some(c) => c,
        None => return err(StatusCode::NOT_FOUND, "Item de checklist não encontrado."),
    };

    let _ = conn.execute(
        "DELETE FROM task_checklist_items WHERE parent_item_id = ?1",
        params![item_id],
    );
    let _ = conn.execute(
        "DELETE FROM task_checklist_items WHERE id = ?1",
        params![item_id],
    );

    if let Some(ref pid) = parent_item_id {
        if let Ok(mut s) = conn
            .prepare("SELECT is_completed FROM task_checklist_items WHERE parent_item_id = ?1")
        {
            if let Ok(states) = s
                .query_map(params![pid], |r| r.get::<_, i64>(0))
                .and_then(|rows| rows.collect::<Result<Vec<_>, _>>())
            {
                if !states.is_empty() && states.iter().all(|&v| v == 1) {
                    let _ = conn.execute(
                        "UPDATE task_checklist_items SET is_completed = 1, completed_at = ?1 WHERE id = ?2",
                        params![Utc::now().to_rfc3339(), pid],
                    );
                }
            }
        }
    }

    let rows = match query_task_checklist_rows(&conn, &task_id) {
        Ok(r) => r,
        Err(e) => return err(StatusCode::INTERNAL_SERVER_ERROR, e),
    };

    ok(json!({
        "taskId": task_id,
        "checklist": build_checklist_tree(&rows),
        "summary": summarize_checklist(&rows)
    }))
}
