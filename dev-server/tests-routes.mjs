/**
 * Backend do Plugin "Central de Testes" (Prometheus)
 * Suporte a projetos, módulos, múltiplos endpoints,
 * parâmetros globais/locais (:param), travamento, credenciais no SQLite, ambientes,
 * proxy HTTP seguro, inferência live de JSON Schema, histórico e estatísticas.
 */

export function initTestsSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS test_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      icon TEXT DEFAULT 'fa-globe',
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS api_credentials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      var_name TEXT UNIQUE NOT NULL,
      key_value TEXT NOT NULL,
      description TEXT DEFAULT '',
      project_id TEXT DEFAULT 'all',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_environments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'LOCAL',
      base_url TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      project_id TEXT DEFAULT 'site',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_modules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT DEFAULT 'Geral',
      description TEXT DEFAULT '',
      route TEXT NOT NULL,
      method TEXT NOT NULL DEFAULT 'GET',
      expected_status INTEGER DEFAULT 200,
      acceptable_statuses TEXT DEFAULT '200',
      query_params TEXT DEFAULT '[]',
      endpoints TEXT DEFAULT '[]',
      auth_type TEXT DEFAULT 'NONE',
      auth_key_var TEXT DEFAULT '',
      auth_header_name TEXT DEFAULT 'Authorization',
      schema_definition TEXT DEFAULT '{}',
      timeout_ms INTEGER DEFAULT 5000,
      is_active INTEGER DEFAULT 1,
      is_locked INTEGER DEFAULT 0,
      order_index INTEGER DEFAULT 0,
      project_id TEXT DEFAULT 'site',
      base_route TEXT DEFAULT '',
      global_path_params TEXT DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS test_module_endpoints (
      id TEXT PRIMARY KEY,
      module_id TEXT NOT NULL,
      route TEXT NOT NULL,
      use_base_route INTEGER DEFAULT 0,
      query_params_str TEXT DEFAULT '',
      path_params TEXT DEFAULT '{}',
      expected_status INTEGER DEFAULT 200,
      acceptable_statuses TEXT DEFAULT '200',
      schema_definition TEXT DEFAULT '{}',
      order_index INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (module_id) REFERENCES test_modules(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS test_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module_id TEXT NOT NULL,
      module_name TEXT NOT NULL,
      module_type TEXT,
      server_type TEXT DEFAULT 'LOCAL',
      server_host TEXT DEFAULT 'http://localhost:3000',
      status TEXT NOT NULL,
      passed_count INTEGER DEFAULT 0,
      warning_count INTEGER DEFAULT 0,
      failed_count INTEGER DEFAULT 0,
      duration_ms INTEGER DEFAULT 0,
      logs_json TEXT NOT NULL,
      project_id TEXT DEFAULT 'site',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_api_credentials_var ON api_credentials(var_name);
    CREATE INDEX IF NOT EXISTS idx_test_environments_project ON test_environments(project_id);
    CREATE INDEX IF NOT EXISTS idx_test_modules_project ON test_modules(project_id);
    CREATE INDEX IF NOT EXISTS idx_test_module_endpoints_module_id ON test_module_endpoints(module_id);
    CREATE INDEX IF NOT EXISTS idx_test_runs_project ON test_runs(project_id);
  `);

  // Garante projetos padrão se banco estiver vazio
  const projCount = db.prepare(`SELECT COUNT(*) as c FROM test_projects`).get().c;
  if (projCount === 0) {
    const stmt = db.prepare(`
      INSERT INTO test_projects (id, name, description, icon, is_default)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run("site", "Site Principal", "APIs e Endpoints do Portal / Site Principal", "fa-globe", 1);
    stmt.run("wiki", "Wiki", "APIs e Base de Conhecimento da Wiki", "fa-book-open", 0);
  }
}

// ---------- Helpers ----------

function parsePathParams(raw) {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const clean = {};
    for (const [k, v] of Object.entries(raw)) {
      const key = String(k || "").replace(/^:+/, "").trim();
      if (key) clean[key] = v !== undefined && v !== null ? String(v).trim() : "";
    }
    return clean;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsePathParams(parsed);
      }
    } catch {}
  }
  return {};
}

function resolveEndpointRoute(ep = {}, moduleConfig = {}) {
  const baseRoute = String(moduleConfig.base_route || "").trim();
  const globalParams = parsePathParams(moduleConfig.global_path_params || moduleConfig.globalPathParams);
  const localParams = parsePathParams(ep.path_params || ep.pathParams);

  let templateRoute = "";
  if (ep.use_base_route && baseRoute) {
    const rawQuery = String(ep.query_params_str || "").trim();
    if (!rawQuery) {
      templateRoute = baseRoute;
    } else {
      const cleanQuery = rawQuery.replace(/^\?+/, "");
      templateRoute = baseRoute.includes("?") ? `${baseRoute}&${cleanQuery}` : `${baseRoute}?${cleanQuery}`;
    }
  } else {
    templateRoute = String(ep.route || "").trim();
  }

  const mergedParams = { ...globalParams };
  for (const [k, v] of Object.entries(localParams)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      mergedParams[k] = String(v).trim();
    }
  }

  const qIdx = templateRoute.indexOf("?");
  let pathPart = qIdx >= 0 ? templateRoute.slice(0, qIdx) : templateRoute;
  let queryPart = qIdx >= 0 ? templateRoute.slice(qIdx) : "";
  const unresolvedParams = [];

  pathPart = pathPart.replace(/(^|\/):([a-zA-Z_][a-zA-Z0-9_]*)/g, (match, prefix, paramName) => {
    const val = mergedParams[paramName];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return `${prefix}${encodeURIComponent(String(val).trim())}`;
    }
    if (!unresolvedParams.includes(paramName)) unresolvedParams.push(paramName);
    return match;
  });

  if (queryPart) {
    queryPart = queryPart.replace(
      /([?&][^=&]+)=:([a-zA-Z_][a-zA-Z0-9_]*)(?=&|$)/g,
      (match, keyPrefix, paramName) => {
        const val = mergedParams[paramName];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return `${keyPrefix}=${encodeURIComponent(String(val).trim())}`;
        }
        if (!unresolvedParams.includes(paramName)) unresolvedParams.push(paramName);
        return match;
      }
    );
  }

  return { templateRoute, resolvedRoute: `${pathPart}${queryPart}`, unresolvedParams };
}

function resolveApiKeyValue(db, userId, varName) {
  const normalized = String(varName || "").trim();
  if (!normalized) return null;
  try {
    const row = db
      .prepare(`SELECT key_value FROM api_credentials WHERE user_id = ? AND UPPER(var_name) = UPPER(?)`)
      .get(userId, normalized);
    if (row && row.key_value && String(row.key_value).trim()) {
      return String(row.key_value).trim();
    }
  } catch {}
  const envVal = process.env[normalized] || process.env[normalized.toUpperCase()];
  return envVal && String(envVal).trim() ? String(envVal).trim() : null;
}

function buildAuthHeaders(db, userId, { authType = "NONE", keyVar = "", headerName = "Authorization", directKeyValue = "" } = {}) {
  const normalizedType = String(authType || "NONE").trim().toUpperCase();
  const normalizedKeyVar = String(keyVar || "").trim();
  const normalizedHeader = String(headerName || "Authorization").trim() || "Authorization";
  const headers = {};

  if (!normalizedType || normalizedType === "NONE") {
    return { headers, authApplied: false, authType: "NONE", keyVar: "", headerName: normalizedHeader, error: null };
  }

  let resolvedValue = directKeyValue ? String(directKeyValue).trim() : "";
  if (!resolvedValue && normalizedKeyVar) {
    resolvedValue = resolveApiKeyValue(db, userId, normalizedKeyVar) || "";
  }

  if (!resolvedValue) {
    return {
      headers,
      authApplied: false,
      authType: normalizedType,
      keyVar: normalizedKeyVar,
      headerName: normalizedHeader,
      error: normalizedKeyVar
        ? `A variável de credencial "${normalizedKeyVar}" não foi encontrada no banco de dados nem no .env.`
        : `Autenticação ${normalizedType} selecionada, mas nenhuma chave/variável foi informada.`,
    };
  }

  if (normalizedType === "BASIC") {
    let token = resolvedValue.replace(/^Basic\s+/i, "").trim();
    if (token.includes(":")) token = Buffer.from(token, "utf8").toString("base64");
    headers["Authorization"] = `Basic ${token}`;
  } else if (normalizedType === "BEARER") {
    const token = resolvedValue.replace(/^Bearer\s+/i, "").trim();
    headers["Authorization"] = `Bearer ${token}`;
  } else if (normalizedType === "HEADER") {
    headers[normalizedHeader] = resolvedValue;
  } else {
    return {
      headers,
      authApplied: false,
      authType: normalizedType,
      keyVar: normalizedKeyVar,
      headerName: normalizedHeader,
      error: `Tipo de autenticação não suportado: "${normalizedType}".`,
    };
  }

  return {
    headers,
    authApplied: true,
    authType: normalizedType,
    keyVar: normalizedKeyVar,
    headerName: normalizedType === "HEADER" ? normalizedHeader : "Authorization",
    error: null,
  };
}

function mergeInferredSchemas(a, b) {
  if (!a) return b;
  if (!b) return a;
  const nullable = Boolean(a.nullable || b.nullable);
  const hasRequiredFlag = a.required !== undefined || b.required !== undefined;
  const required = a.required !== false && b.required !== false;
  const baseFlags = {
    ...(nullable ? { nullable: true } : {}),
    ...(hasRequiredFlag ? { required } : {}),
  };

  const isNullPlaceholder = (s) => s && s.type === "any" && s.nullable === true && !s.properties && !s.items;
  if (isNullPlaceholder(a) && !isNullPlaceholder(b)) return { ...b, nullable: true, ...(hasRequiredFlag ? { required } : {}) };
  if (isNullPlaceholder(b) && !isNullPlaceholder(a)) return { ...a, nullable: true, ...(hasRequiredFlag ? { required } : {}) };

  if (a.type === "object" && b.type === "object") {
    const propsA = a.properties || {};
    const propsB = b.properties || {};
    const allKeys = new Set([...Object.keys(propsA), ...Object.keys(propsB)]);
    const mergedProps = {};
    for (const key of allKeys) {
      if (key in propsA && key in propsB) mergedProps[key] = mergeInferredSchemas(propsA[key], propsB[key]);
      else if (key in propsA) mergedProps[key] = { ...propsA[key], required: false };
      else mergedProps[key] = { ...propsB[key], required: false };
    }
    return { type: "object", properties: mergedProps, ...baseFlags };
  }

  if (a.type === "array" && b.type === "array") {
    const isEmptyItems = (it) => !it || (it.type === "object" && (!it.properties || Object.keys(it.properties).length === 0));
    let mergedItems;
    if (isEmptyItems(a.items) && !isEmptyItems(b.items)) mergedItems = b.items;
    else if (isEmptyItems(b.items) && !isEmptyItems(a.items)) mergedItems = a.items;
    else mergedItems = mergeInferredSchemas(a.items, b.items);
    return { type: "array", items: mergedItems, ...baseFlags };
  }

  if ((a.type === "integer" && b.type === "number") || (a.type === "number" && b.type === "integer")) {
    return { type: "number", ...baseFlags };
  }
  if (a.type === b.type) return { type: a.type, ...baseFlags };
  return { type: "any", ...baseFlags };
}

function inferJsonSchema(value) {
  if (value === null) return { type: "any", nullable: true };
  if (Array.isArray(value)) {
    if (value.length === 0) return { type: "array", items: { type: "object", properties: {} } };
    const limit = Math.min(value.length, 100);
    let mergedItems = inferJsonSchema(value[0]);
    for (let i = 1; i < limit; i++) {
      mergedItems = mergeInferredSchemas(mergedItems, inferJsonSchema(value[i]));
    }
    return { type: "array", items: mergedItems };
  }
  if (typeof value === "object") {
    const properties = {};
    for (const [key, val] of Object.entries(value)) {
      properties[key] = { ...inferJsonSchema(val), required: true };
    }
    return { type: "object", properties };
  }
  if (typeof value === "number") return { type: Number.isInteger(value) ? "integer" : "number" };
  return { type: typeof value };
}

function getEndpointsForModule(db, moduleId) {
  const rows = db
    .prepare(
      `SELECT id, module_id, route, use_base_route, query_params_str, path_params,
              expected_status, acceptable_statuses, schema_definition, order_index
       FROM test_module_endpoints WHERE module_id = ? ORDER BY order_index ASC, id ASC`
    )
    .all(String(moduleId));
  return rows.map((r) => {
    let schemaParsed = {};
    try {
      schemaParsed = typeof r.schema_definition === "object" ? r.schema_definition : JSON.parse(r.schema_definition || "{}");
    } catch {}
    return {
      ...r,
      use_base_route: Boolean(r.use_base_route),
      query_params_str: r.query_params_str || "",
      path_params: parsePathParams(r.path_params),
      schemaParsed,
    };
  });
}

function saveEndpointsForModule(db, moduleId, endpoints = [], moduleConfig = {}) {
  if (!Array.isArray(endpoints)) return;
  db.prepare(`DELETE FROM test_module_endpoints WHERE module_id = ?`).run(String(moduleId));
  const insertStmt = db.prepare(`
    INSERT INTO test_module_endpoints (
      id, module_id, route, use_base_route, query_params_str, path_params,
      expected_status, acceptable_statuses, schema_definition, order_index
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const cleanEndpoints = [];
  endpoints.forEach((ep, idx) => {
    const useBaseRoute = ep.use_base_route ? 1 : 0;
    const queryParamsStr = String(ep.query_params_str || "").trim();
    const pathParamsObj = parsePathParams(ep.path_params || ep.pathParams);
    const resolvedInfo = resolveEndpointRoute(
      { ...ep, use_base_route: Boolean(useBaseRoute), query_params_str: queryParamsStr, path_params: pathParamsObj },
      moduleConfig
    );
    const epRoute = useBaseRoute
      ? resolvedInfo.resolvedRoute || resolvedInfo.templateRoute || String(ep.route || "").trim()
      : String(ep.route || "").trim();
    if (!epRoute) return;

    const epId = ep.id ? String(ep.id) : `ep_${moduleId}_${idx + 1}_${Date.now()}`;
    const expStatus = Number(ep.expected_status || 200);
    const accStatus = String(ep.acceptable_statuses || "200");
    const schemaStr =
      typeof ep.schema_definition === "object"
        ? JSON.stringify(ep.schema_definition)
        : String(ep.schema_definition || "{}");

    insertStmt.run(
      epId,
      String(moduleId),
      epRoute,
      useBaseRoute,
      queryParamsStr,
      JSON.stringify(pathParamsObj),
      expStatus,
      accStatus,
      schemaStr,
      idx + 1
    );
    cleanEndpoints.push({
      id: epId,
      module_id: moduleId,
      route: epRoute,
      use_base_route: Boolean(useBaseRoute),
      query_params_str: queryParamsStr,
      path_params: pathParamsObj,
      expected_status: expStatus,
      acceptable_statuses: accStatus,
      schema_definition: schemaStr,
      order_index: idx + 1,
    });
  });

  try {
    db.prepare(`UPDATE test_modules SET endpoints = ? WHERE id = ?`).run(
      JSON.stringify(cleanEndpoints),
      String(moduleId)
    );
  } catch {}
}

function hydrateModule(db, r) {
  if (!r) return null;
  const endpoints = getEndpointsForModule(db, r.id);
  let parsedParams = [];
  let parsedSchema = {};
  try { parsedParams = JSON.parse(r.query_params || "[]"); } catch {}
  try { parsedSchema = JSON.parse(r.schema_definition || "{}"); } catch {}
  const globalPathParams = parsePathParams(r.global_path_params);
  const modConfig = { base_route: r.base_route || "", global_path_params: globalPathParams };
  const primaryRoute =
    endpoints.length > 0
      ? resolveEndpointRoute(endpoints[0], modConfig).resolvedRoute || endpoints[0].route
      : r.base_route || r.route;

  return {
    ...r,
    is_locked: r.is_locked ? 1 : 0,
    base_route: r.base_route || "",
    global_path_params: globalPathParams,
    route: primaryRoute,
    endpoints,
    casesCount: endpoints.length > 0 ? endpoints.length : parsedParams.length + 1,
    queryParamsList: parsedParams,
    schemaParsed: parsedSchema,
  };
}

// ---------- Router Handler ----------

export async function handleTestsRoutes({ req, res, url, pathname, db, userId, sendJson, readBody }) {
  if (!pathname.startsWith("/api/tests/")) return false;

  // PROJETOS
  if (req.method === "GET" && pathname === "/api/tests/projects") {
    const rows = db
      .prepare(`SELECT id, name, description, icon, is_default, created_at, updated_at FROM test_projects WHERE user_id = ? ORDER BY is_default DESC, name ASC`)
      .all(userId);
    sendJson(res, 200, { ok: true, success: true, data: rows });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/tests/projects") {
    const body = await readBody(req);
    const cleanName = String(body.name || "").trim();
    if (!cleanName) {
      sendJson(res, 400, { ok: false, success: false, message: "O nome do projeto é obrigatório." });
      return true;
    }
    const cleanId = body.id
      ? String(body.id).toLowerCase().replace(/[^a-z0-9_-]/g, "_")
      : cleanName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9_-]/g, "_");
    if (db.prepare(`SELECT id FROM test_projects WHERE id = ? AND user_id = ?`).get(cleanId, userId)) {
      sendJson(res, 400, { ok: false, success: false, message: `Já existe um projeto com o identificador "${cleanId}".` });
      return true;
    }
    if (body.is_default) db.prepare(`UPDATE test_projects SET is_default = 0 WHERE user_id = ?`).run(userId);
    db.prepare(`INSERT INTO test_projects (id, user_id, name, description, icon, is_default) VALUES (?, ?, ?, ?, ?, ?)`).run(
      cleanId,
      userId,
      cleanName,
      String(body.description || ""),
      String(body.icon || "fa-globe"),
      body.is_default ? 1 : 0
    );
    const created = db.prepare(`SELECT id, name, description, icon, is_default, created_at, updated_at FROM test_projects WHERE id = ? AND user_id = ?`).get(cleanId, userId);
    sendJson(res, 201, { ok: true, success: true, data: created });
    return true;
  }

  const projMatch = pathname.match(/^\/api\/tests\/projects\/([^/]+)$/);
  if (projMatch) {
    const id = decodeURIComponent(projMatch[1]);
    if (req.method === "PUT") {
      const current = db.prepare(`SELECT * FROM test_projects WHERE id = ? AND user_id = ?`).get(id, userId);
      if (!current) {
        sendJson(res, 404, { ok: false, success: false, message: "Projeto não encontrado." });
        return true;
      }
      const body = await readBody(req);
      const cleanName = body.name !== undefined ? String(body.name).trim() : current.name;
      const cleanDef = body.is_default !== undefined ? (body.is_default ? 1 : 0) : current.is_default;
      if (cleanDef) db.prepare(`UPDATE test_projects SET is_default = 0 WHERE user_id = ?`).run(userId);
      db.prepare(`UPDATE test_projects SET name = ?, description = ?, icon = ?, is_default = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`).run(
        cleanName,
        body.description !== undefined ? String(body.description) : current.description,
        body.icon !== undefined ? String(body.icon) : current.icon,
        cleanDef,
        id,
        userId
      );
      sendJson(res, 200, { ok: true, success: true, data: db.prepare(`SELECT id, name, description, icon, is_default, created_at, updated_at FROM test_projects WHERE id = ? AND user_id = ?`).get(id, userId) });
      return true;
    }
    if (req.method === "DELETE") {
      const all = db.prepare(`SELECT * FROM test_projects WHERE user_id = ?`).all(userId);
      const current = all.find((p) => p.id === id);
      if (!current) {
        sendJson(res, 404, { ok: false, success: false, message: "Projeto não encontrado." });
        return true;
      }
      if (all.length <= 1) {
        sendJson(res, 400, { ok: false, success: false, message: "Não é possível excluir o único projeto cadastrado." });
        return true;
      }
      if (current.is_default) {
        const other = all.find((p) => p.id !== id);
        if (other) db.prepare(`UPDATE test_projects SET is_default = 1 WHERE id = ? AND user_id = ?`).run(other.id, userId);
      }
      db.prepare(`DELETE FROM test_projects WHERE id = ? AND user_id = ?`).run(id, userId);
      sendJson(res, 200, { ok: true, success: true, message: "Projeto removido com sucesso" });
      return true;
    }
  }

  // MÓDULOS
  if (req.method === "GET" && pathname === "/api/tests/modules") {
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const category = url.searchParams.get("category") || "";
    const search = url.searchParams.get("search") || "";
    const activeOnly = url.searchParams.get("activeOnly") === "true";

    const conditions = ["user_id = ?"];
    const params = [userId];
    if (projectId && projectId !== "ALL") { conditions.push("project_id = ?"); params.push(projectId); }
    if (activeOnly) conditions.push("is_active = 1");
    if (category && category !== "ALL") { conditions.push("category = ?"); params.push(category); }
    if (search) {
      conditions.push("(name LIKE ? OR route LIKE ? OR description LIKE ?)");
      const s = `%${search}%`;
      params.push(s, s, s);
    }
    const where = `WHERE ${conditions.join(" AND ")}`;
    const rows = db.prepare(`SELECT * FROM test_modules ${where} ORDER BY order_index ASC, name ASC`).all(...params);
    sendJson(res, 200, { ok: true, success: true, data: rows.map((r) => hydrateModule(db, r)) });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/tests/modules") {
    const data = await readBody(req);
    const method = String(data.method || "GET").toUpperCase();
    if (method !== "GET") {
      sendJson(res, 400, { ok: false, success: false, message: "Neste momento, somente o método GET está autorizado para testes." });
      return true;
    }
    const id = data.id ? String(data.id).toLowerCase().replace(/[^a-z0-9_-]/g, "_") : `mod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const baseRoute = String(data.base_route || "").trim();
    const globalPathParamsObj = parsePathParams(data.global_path_params || data.globalPathParams);
    const modConfig = { base_route: baseRoute, global_path_params: globalPathParamsObj };
    let endpointsToSave = Array.isArray(data.endpoints) && data.endpoints.length > 0 ? data.endpoints : [];
    if (endpointsToSave.length === 0 && (data.route || baseRoute)) {
      endpointsToSave = [{
        route: data.route || baseRoute,
        use_base_route: Boolean(baseRoute && !data.route),
        query_params_str: "",
        path_params: {},
        expected_status: Number(data.expected_status || 200),
        acceptable_statuses: String(data.acceptable_statuses || "200"),
        schema_definition: data.schema_definition || {},
      }];
    }
    const primaryRoute =
      endpointsToSave.length > 0
        ? resolveEndpointRoute(endpointsToSave[0], modConfig).resolvedRoute || endpointsToSave[0].route || baseRoute || "/"
        : String(data.route || baseRoute || "/");
    const schemaDefStr =
      typeof data.schema_definition === "object" ? JSON.stringify(data.schema_definition) : String(data.schema_definition || "{}");

    db.prepare(`
      INSERT INTO test_modules (
        id, user_id, name, category, description, route, method,
        expected_status, acceptable_statuses, query_params,
        auth_type, auth_key_var, auth_header_name, schema_definition,
        timeout_ms, is_active, is_locked, order_index,
        project_id, base_route, global_path_params
      ) VALUES (?, ?, ?, ?, ?, ?, 'GET', ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      userId,
      String(data.name || "Novo Módulo"),
      String(data.category || "Geral"),
      String(data.description || ""),
      primaryRoute,
      Number(data.expected_status || 200),
      String(data.acceptable_statuses || "200"),
      String(data.auth_type || "NONE").toUpperCase(),
      String(data.auth_key_var || "").trim(),
      String(data.auth_header_name || "Authorization").trim(),
      schemaDefStr,
      Number(data.timeout_ms || 5000),
      data.is_active === 0 || data.is_active === false ? 0 : 1,
      data.is_locked === 1 || data.is_locked === true ? 1 : 0,
      Number(data.order_index || 0),
      String(data.project_id || "site"),
      baseRoute,
      JSON.stringify(globalPathParamsObj)
    );
    saveEndpointsForModule(db, id, endpointsToSave, modConfig);
    const created = hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId));
    sendJson(res, 201, { ok: true, success: true, data: created });
    return true;
  }

  const modLockMatch = pathname.match(/^\/api\/tests\/modules\/([^/]+)\/lock$/);
  if (req.method === "PATCH" && modLockMatch) {
    const id = decodeURIComponent(modLockMatch[1]);
    const current = db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId);
    if (!current) {
      sendJson(res, 404, { ok: false, success: false, message: "Módulo não encontrado." });
      return true;
    }
    const body = await readBody(req);
    const nextLocked = body.is_locked === undefined ? (current.is_locked ? 0 : 1) : body.is_locked ? 1 : 0;
    db.prepare(`UPDATE test_modules SET is_locked = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`).run(nextLocked, id, userId);
    sendJson(res, 200, { ok: true, success: true, data: hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId)) });
    return true;
  }

  const modDupMatch = pathname.match(/^\/api\/tests\/modules\/([^/]+)\/duplicate$/);
  if (req.method === "POST" && modDupMatch) {
    const id = decodeURIComponent(modDupMatch[1]);
    const current = hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId));
    if (!current) {
      sendJson(res, 404, { ok: false, success: false, message: "Módulo original não encontrado" });
      return true;
    }
    const newId = `${current.id}_copy_${Date.now()}`;
    const newName = `${current.name} (Cópia)`;
    const clonedEndpoints = (current.endpoints || []).map((ep, idx) => ({
      ...ep,
      id: `ep_${newId}_${idx + 1}`,
      schema_definition: ep.schema_definition,
    }));
    const modConfig = { base_route: current.base_route || "", global_path_params: current.global_path_params || {} };
    db.prepare(`
      INSERT INTO test_modules (
        id, user_id, name, category, description, route, method,
        expected_status, acceptable_statuses, query_params,
        auth_type, auth_key_var, auth_header_name, schema_definition,
        timeout_ms, is_active, is_locked, order_index,
        project_id, base_route, global_path_params
      ) VALUES (?, ?, ?, ?, ?, ?, 'GET', ?, ?, '[]', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)
    `).run(
      newId,
      userId,
      newName,
      current.category || "Geral",
      current.description || "",
      current.route || "/",
      current.expected_status || 200,
      current.acceptable_statuses || "200",
      current.auth_type || "NONE",
      current.auth_key_var || "",
      current.auth_header_name || "Authorization",
      current.schema_definition || "{}",
      current.timeout_ms || 5000,
      current.is_active ? 1 : 0,
      (current.order_index || 0) + 1,
      current.project_id || "site",
      current.base_route || "",
      JSON.stringify(current.global_path_params || {})
    );
    saveEndpointsForModule(db, newId, clonedEndpoints, modConfig);
    sendJson(res, 201, { ok: true, success: true, data: hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(newId, userId)) });
    return true;
  }

  const modMatch = pathname.match(/^\/api\/tests\/modules\/([^/]+)$/);
  if (modMatch) {
    const id = decodeURIComponent(modMatch[1]);
    if (req.method === "GET") {
      const mod = hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId));
      sendJson(res, mod ? 200 : 404, mod ? { ok: true, success: true, data: mod } : { ok: false, success: false, message: "Módulo não encontrado" });
      return true;
    }
    if (req.method === "PUT") {
      const current = hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId));
      if (!current) {
        sendJson(res, 404, { ok: false, success: false, message: "Módulo não encontrado." });
        return true;
      }
      if (current.is_locked) {
        sendJson(res, 423, { ok: false, success: false, message: "Este módulo está travado para alterações. Destrave-o antes de editar." });
        return true;
      }
      const data = await readBody(req);
      const baseRoute = data.base_route !== undefined ? String(data.base_route || "").trim() : current.base_route || "";
      const globalPathParamsObj =
        data.global_path_params !== undefined || data.globalPathParams !== undefined
          ? parsePathParams(data.global_path_params ?? data.globalPathParams)
          : parsePathParams(current.global_path_params);
      const modConfig = { base_route: baseRoute, global_path_params: globalPathParamsObj };
      const endpointsToSave = Array.isArray(data.endpoints) ? data.endpoints : current.endpoints;
      const primaryRoute =
        endpointsToSave.length > 0
          ? resolveEndpointRoute(endpointsToSave[0], modConfig).resolvedRoute || endpointsToSave[0].route || baseRoute || current.route
          : data.route || baseRoute || current.route;
      const schemaDefStr =
        data.schema_definition !== undefined
          ? typeof data.schema_definition === "object"
            ? JSON.stringify(data.schema_definition)
            : String(data.schema_definition)
          : current.schema_definition;
      const nextLocked = data.is_locked !== undefined ? (data.is_locked ? 1 : 0) : current.is_locked;

      db.prepare(`
        UPDATE test_modules SET
          name = ?, category = ?, description = ?, route = ?, method = 'GET',
          expected_status = ?, acceptable_statuses = ?, auth_type = ?, auth_key_var = ?,
          auth_header_name = ?, schema_definition = ?, timeout_ms = ?, is_active = ?,
          is_locked = ?, order_index = ?, project_id = ?, base_route = ?,
          global_path_params = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND user_id = ?
      `).run(
        String(data.name || current.name),
        String(data.category || current.category || "Geral"),
        String(data.description ?? current.description),
        primaryRoute,
        Number(data.expected_status || current.expected_status || 200),
        String(data.acceptable_statuses || current.acceptable_statuses || "200"),
        String(data.auth_type || current.auth_type || "NONE").toUpperCase(),
        String(data.auth_key_var ?? current.auth_key_var ?? "").trim(),
        String(data.auth_header_name || current.auth_header_name || "Authorization").trim(),
        schemaDefStr,
        Number(data.timeout_ms || current.timeout_ms || 5000),
        data.is_active !== undefined ? (data.is_active ? 1 : 0) : current.is_active,
        nextLocked,
        Number(data.order_index !== undefined ? data.order_index : current.order_index),
        String(data.project_id || current.project_id || "site"),
        baseRoute,
        JSON.stringify(globalPathParamsObj),
        id,
        userId
      );

      if (Array.isArray(data.endpoints) || data.base_route !== undefined || data.global_path_params !== undefined) {
        saveEndpointsForModule(db, id, endpointsToSave, modConfig);
      }
      sendJson(res, 200, { ok: true, success: true, data: hydrateModule(db, db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId)) });
      return true;
    }
    if (req.method === "DELETE") {
      const current = db.prepare(`SELECT * FROM test_modules WHERE id = ? AND user_id = ?`).get(id, userId);
      if (!current) {
        sendJson(res, 404, { ok: false, success: false, message: "Módulo não encontrado." });
        return true;
      }
      if (current.is_locked) {
        sendJson(res, 423, { ok: false, success: false, message: "Este módulo está travado e não pode ser excluído. Destrave-o primeiro." });
        return true;
      }
      db.prepare(`DELETE FROM test_module_endpoints WHERE module_id = ?`).run(id);
      db.prepare(`DELETE FROM test_modules WHERE id = ? AND user_id = ?`).run(id, userId);
      sendJson(res, 200, { ok: true, success: true, message: "Módulo excluído com sucesso" });
      return true;
    }
  }

  // CREDENCIAIS
  if (req.method === "GET" && pathname === "/api/tests/credentials") {
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const rows =
      projectId && projectId !== "ALL"
        ? db.prepare(`SELECT id, var_name, key_value, description, project_id, created_at, updated_at FROM api_credentials WHERE user_id = ? AND (project_id = 'all' OR project_id = ?) ORDER BY var_name ASC`).all(userId, projectId)
        : db.prepare(`SELECT id, var_name, key_value, description, project_id, created_at, updated_at FROM api_credentials WHERE user_id = ? ORDER BY var_name ASC`).all(userId);
    sendJson(res, 200, { ok: true, success: true, data: rows });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/tests/credentials") {
    const body = await readBody(req);
    const normalizedVar = String(body.var_name || "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!normalizedVar || !body.key_value) {
      sendJson(res, 400, { ok: false, success: false, message: "Nome da variável e valor da chave são obrigatórios." });
      return true;
    }
    const resDb = db.prepare(`
      INSERT INTO api_credentials (user_id, var_name, key_value, description, project_id)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, var_name) DO UPDATE SET
        key_value = excluded.key_value,
        description = excluded.description,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, normalizedVar, String(body.key_value).trim(), String(body.description || ""), String(body.project_id || "all"));
    sendJson(res, 201, { ok: true, success: true, data: { id: resDb.lastInsertRowid, var_name: normalizedVar, description: body.description || "" } });
    return true;
  }

  const credMatch = pathname.match(/^\/api\/tests\/credentials\/([^/]+)$/);
  if (req.method === "DELETE" && credMatch) {
    db.prepare(`DELETE FROM api_credentials WHERE id = ? AND user_id = ?`).run(Number(credMatch[1]), userId);
    sendJson(res, 200, { ok: true, success: true, message: "Credencial removida com sucesso" });
    return true;
  }

  // AMBIENTES / HOSTS
  if (req.method === "GET" && pathname === "/api/tests/environments") {
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const rows =
      projectId && projectId !== "ALL"
        ? db.prepare(`SELECT * FROM test_environments WHERE user_id = ? AND project_id = ? ORDER BY is_default DESC, id ASC`).all(userId, projectId)
        : db.prepare(`SELECT * FROM test_environments WHERE user_id = ? ORDER BY is_default DESC, id ASC`).all(userId);
    sendJson(res, 200, { ok: true, success: true, data: rows });
    return true;
  }

  const envIdMatch = pathname.match(/^\/api\/tests\/environments\/([^/]+)$/);
  if ((req.method === "POST" && pathname === "/api/tests/environments") || (req.method === "PUT" && envIdMatch)) {
    const body = await readBody(req);
    const id = envIdMatch ? Number(envIdMatch[1]) : body.id ? Number(body.id) : null;
    let cleanUrl = String(body.base_url || "").trim().replace(/\/+$/, "");
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) cleanUrl = "http://" + cleanUrl;
    const cleanProjectId = String(body.project_id || "site");
    if (body.is_default) db.prepare(`UPDATE test_environments SET is_default = 0 WHERE user_id = ? AND project_id = ?`).run(userId, cleanProjectId);

    if (id) {
      db.prepare(`UPDATE test_environments SET name = ?, type = ?, base_url = ?, is_default = ?, project_id = ? WHERE id = ? AND user_id = ?`).run(
        body.name,
        body.type || "LOCAL",
        cleanUrl,
        body.is_default ? 1 : 0,
        cleanProjectId,
        id,
        userId
      );
      sendJson(res, 200, { ok: true, success: true, data: { id, name: body.name, type: body.type || "LOCAL", base_url: cleanUrl, project_id: cleanProjectId } });
    } else {
      const r = db.prepare(`INSERT INTO test_environments (user_id, name, type, base_url, is_default, project_id) VALUES (?, ?, ?, ?, ?, ?)`).run(
        userId,
        body.name,
        body.type || "LOCAL",
        cleanUrl,
        body.is_default ? 1 : 0,
        cleanProjectId
      );
      sendJson(res, 200, { ok: true, success: true, data: { id: r.lastInsertRowid, name: body.name, type: body.type || "LOCAL", base_url: cleanUrl, project_id: cleanProjectId } });
    }
    return true;
  }

  if (req.method === "DELETE" && envIdMatch) {
    db.prepare(`DELETE FROM test_environments WHERE id = ? AND user_id = ?`).run(Number(envIdMatch[1]), userId);
    sendJson(res, 200, { ok: true, success: true, message: "Ambiente removido com sucesso" });
    return true;
  }

  // PROXY HTTP SEGURO (GET)
  if (req.method === "GET" && pathname === "/api/tests/proxy") {
    const connect = url.searchParams.get("connect");
    if (!connect) {
      sendJson(res, 400, { ok: false, success: false, message: "Parâmetro connect ausente" });
      return true;
    }
    const targetUrl = Buffer.from(connect, "base64").toString("utf8");
    const keyVar = url.searchParams.get("keyVar") || url.searchParams.get("key") || "";
    const authType = (url.searchParams.get("authType") || url.searchParams.get("type") || "NONE").toUpperCase();
    const headerName = url.searchParams.get("headerName") || "Authorization";
    const timeout = Number(url.searchParams.get("timeout") || 10000);
    const authResult = buildAuthHeaders(db, userId, { authType, keyVar, headerName });

    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(targetUrl, {
        method: "GET",
        headers: { Accept: "application/json", ...authResult.headers },
        signal: controller.signal,
      });
      const text = response.status === 204 || response.status === 205 ? "" : await response.text();
      res.writeHead(response.status, {
        "Content-Type": response.headers.get("content-type") || "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*",
      });
      res.end(text);
    } catch (error) {
      const isTimeout = error?.name === "AbortError";
      sendJson(res, isTimeout ? 504 : 502, {
        ok: false,
        success: false,
        message: isTimeout ? "Tempo limite (timeout) excedido ao consultar o servidor" : `Erro ao consultar a API: ${error.message}`,
      });
    } finally {
      clearTimeout(tid);
    }
    return true;
  }

  // INFERIR SCHEMA LIVE
  if (req.method === "POST" && pathname === "/api/tests/infer-schema") {
    const body = await readBody(req);
    const { targetUrl, moduleId, timeoutMs, directKeyValue } = body;
    let { authType, keyVar, headerName } = body;
    if (!targetUrl) {
      sendJson(res, 400, { ok: false, success: false, message: "URL de destino não informada" });
      return true;
    }
    if ((!authType || (String(authType).toUpperCase() !== "NONE" && !keyVar && !directKeyValue)) && moduleId) {
      const savedMod = db.prepare(`SELECT auth_type, auth_key_var, auth_header_name FROM test_modules WHERE id = ? AND user_id = ?`).get(String(moduleId), userId);
      if (savedMod) {
        if (!authType) authType = savedMod.auth_type;
        if (!keyVar) keyVar = savedMod.auth_key_var;
        if (!headerName) headerName = savedMod.auth_header_name;
      }
    }

    const authResult = buildAuthHeaders(db, userId, { authType, keyVar, headerName, directKeyValue });
    if (authResult.error) {
      sendJson(res, 400, {
        ok: false,
        success: false,
        authError: true,
        authType: authResult.authType,
        keyVar: authResult.keyVar,
        message: authResult.error,
      });
      return true;
    }

    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), Number(timeoutMs || 10000));
    try {
      const resp = await fetch(targetUrl, {
        method: "GET",
        headers: { Accept: "application/json", ...authResult.headers },
        signal: controller.signal,
      });
      const rawText = await resp.text();
      let parsedBody = null;
      try { parsedBody = rawText ? JSON.parse(rawText) : null; } catch {}

      if (!resp.ok) {
        const apiMsg = parsedBody?.message || parsedBody?.error || (typeof parsedBody === "string" ? parsedBody : "");
        let message = `A API de destino retornou status ${resp.status} (${resp.statusText}).`;
        if (resp.status === 401 || resp.status === 403) {
          message += authResult.authApplied
            ? ` Autenticação enviada: ${authResult.authType} (${authResult.keyVar || "chave direta"}).`
            : " Configure a Autenticação na aba 'Módulo & Autenticação'.";
        }
        if (apiMsg) message += ` Detalhe: ${apiMsg}`;
        sendJson(res, resp.status, { ok: false, success: false, status: resp.status, authApplied: authResult.authApplied, message });
        return true;
      }
      if (parsedBody === null) {
        sendJson(res, 422, { ok: false, success: false, status: resp.status, message: "A resposta não é um JSON válido para inferência." });
        return true;
      }
      sendJson(res, 200, {
        ok: true,
        success: true,
        status: resp.status,
        authApplied: authResult.authApplied,
        authType: authResult.authType,
        rawSample: parsedBody,
        inferredSchema: inferJsonSchema(parsedBody),
      });
    } catch (e) {
      const isTimeout = e?.name === "AbortError";
      sendJson(res, isTimeout ? 504 : 500, {
        ok: false,
        success: false,
        message: isTimeout ? "Tempo limite (timeout) excedido ao conectar à URL de destino." : `Falha ao conectar à URL de destino: ${e.message}`,
      });
    } finally {
      clearTimeout(tid);
    }
    return true;
  }

  // HISTÓRICO DE EXECUÇÕES (RUNS)
  if (req.method === "GET" && pathname === "/api/tests/runs") {
    const limit = parseInt(url.searchParams.get("limit") || "50", 10);
    const offset = parseInt(url.searchParams.get("offset") || "0", 10);
    const serverType = url.searchParams.get("serverType") || "";
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const conds = ["user_id = ?"];
    const params = [userId];
    if (projectId && projectId !== "ALL") { conds.push("project_id = ?"); params.push(projectId); }
    if (serverType && serverType !== "ALL") { conds.push("server_type = ?"); params.push(serverType.toUpperCase()); }
    const where = `WHERE ${conds.join(" AND ")}`;
    const rows = db
      .prepare(`
        SELECT id, module_id, module_name, module_type, server_type, server_host, project_id,
               status, passed_count, warning_count, failed_count, duration_ms, created_at
        FROM test_runs ${where} ORDER BY id DESC LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset);
    sendJson(res, 200, { ok: true, success: true, data: rows });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/tests/runs") {
    const b = await readBody(req);
    const normalizedServer = String(b.serverType || "LOCAL").toUpperCase();
    const validServer = ["LOCAL", "DEV", "PROD", "CUSTOM"].includes(normalizedServer) ? normalizedServer : "LOCAL";
    const r = db
      .prepare(`
        INSERT INTO test_runs (
          user_id, module_id, module_name, module_type, server_type, server_host, project_id,
          status, passed_count, warning_count, failed_count, duration_ms, logs_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        userId,
        String(b.moduleId || "unknown"),
        String(b.moduleName || "Módulo sem nome"),
        String(b.moduleType || ""),
        validServer,
        String(b.serverHost || "http://localhost:3000"),
        String(b.projectId || b.project_id || "site"),
        String(b.status || "passed"),
        Number(b.passedCount || 0),
        Number(b.warningCount || 0),
        Number(b.failedCount || 0),
        Number(b.durationMs || 0),
        JSON.stringify(b.logs || [])
      );
    sendJson(res, 201, { ok: true, success: true, data: { id: r.lastInsertRowid, success: true } });
    return true;
  }

  if (req.method === "DELETE" && pathname === "/api/tests/runs") {
    const serverType = url.searchParams.get("serverType") || "";
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const conds = ["user_id = ?"];
    const params = [userId];
    if (projectId && projectId !== "ALL") { conds.push("project_id = ?"); params.push(projectId); }
    if (serverType && serverType !== "ALL") { conds.push("server_type = ?"); params.push(serverType.toUpperCase()); }
    db.prepare(`DELETE FROM test_runs WHERE ${conds.join(" AND ")}`).run(...params);
    sendJson(res, 200, { ok: true, success: true, message: "Histórico de execuções limpo com sucesso" });
    return true;
  }

  const runIdMatch = pathname.match(/^\/api\/tests\/runs\/([^/]+)$/);
  if (req.method === "GET" && runIdMatch) {
    const row = db.prepare(`SELECT * FROM test_runs WHERE id = ? AND user_id = ?`).get(Number(runIdMatch[1]), userId);
    if (!row) {
      sendJson(res, 404, { ok: false, success: false, message: "Execução de teste não encontrada" });
      return true;
    }
    let logs = [];
    try { logs = JSON.parse(row.logs_json || "[]"); } catch {}
    const { logs_json, ...rest } = row;
    sendJson(res, 200, { ok: true, success: true, data: { ...rest, logs } });
    return true;
  }

  // ESTATÍSTICAS
  if (req.method === "GET" && pathname === "/api/tests/statistics") {
    const service = url.searchParams.get("service") || "";
    const serverType = url.searchParams.get("serverType") || "";
    const projectId = url.searchParams.get("projectId") || url.searchParams.get("project") || "";
    const conds = ["user_id = ?"];
    const params = [userId];
    if (projectId && projectId !== "ALL") { conds.push("project_id = ?"); params.push(projectId); }
    if (service && service !== "ALL") { conds.push("(module_id = ? OR module_name = ?)"); params.push(service, service); }
    if (serverType && serverType !== "ALL") { conds.push("server_type = ?"); params.push(serverType.toUpperCase()); }
    const where = `WHERE ${conds.join(" AND ")}`;

    const summary =
      db.prepare(`
        SELECT
          COUNT(*) as total_runs,
          COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) as passed_runs,
          COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0) as warning_runs,
          COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failed_runs,
          COALESCE(ROUND(AVG(duration_ms), 1), 0) as avg_duration,
          COALESCE(MIN(duration_ms), 0) as min_duration,
          COALESCE(MAX(duration_ms), 0) as max_duration,
          COALESCE(SUM(passed_count), 0) as total_cases_passed,
          COALESCE(SUM(warning_count), 0) as total_cases_warning,
          COALESCE(SUM(failed_count), 0) as total_cases_failed
        FROM test_runs ${where}
      `).get(...params) || {};

    const totalRuns = Number(summary.total_runs || 0);
    const passedRuns = Number(summary.passed_runs || 0);
    const successRate = totalRuns > 0 ? Number(((passedRuns / totalRuns) * 100).toFixed(1)) : 0;

    const byConds = ["user_id = ?"];
    const byParams = [userId];
    if (projectId && projectId !== "ALL") { byConds.push("project_id = ?"); byParams.push(projectId); }
    if (serverType && serverType !== "ALL") { byConds.push("server_type = ?"); byParams.push(serverType.toUpperCase()); }
    const byWhere = `WHERE ${byConds.join(" AND ")}`;

    const services = db
      .prepare(`
        SELECT module_id, module_name, module_type, COUNT(*) as runs_count,
               COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) as passed_count,
               COALESCE(SUM(CASE WHEN status = 'warning' THEN 1 ELSE 0 END), 0) as warning_count,
               COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) as failed_count,
               COALESCE(ROUND(AVG(duration_ms), 1), 0) as avg_duration,
               COALESCE(MIN(duration_ms), 0) as min_duration,
               COALESCE(MAX(duration_ms), 0) as max_duration,
               MAX(created_at) as last_run_at
        FROM test_runs ${byWhere}
        GROUP BY module_id, module_name, module_type
        ORDER BY runs_count DESC, module_name ASC
      `)
      .all(...byParams)
      .map((s) => ({
        ...s,
        success_rate: Number(s.runs_count) > 0 ? Number(((Number(s.passed_count) / Number(s.runs_count)) * 100).toFixed(1)) : 0,
      }));

    const timeline = db
      .prepare(`
        SELECT id, module_name, module_type, server_type, server_host, status, duration_ms, created_at
        FROM test_runs ${where} ORDER BY id ASC LIMIT 50
      `)
      .all(...params);

    sendJson(res, 200, {
      ok: true,
      success: true,
      data: {
        summary: { ...summary, success_rate: successRate },
        services,
        timeline,
      },
    });
    return true;
  }

  return false;
}
