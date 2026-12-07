import type { FlatAttributeRow, SchemaNode, TestEndpoint, ValidationIssue } from "./types";

export function extractPathParamNames(routeStr: string): string[] {
  const str = String(routeStr || "").trim();
  if (!str) return [];
  const qIdx = str.indexOf("?");
  const pathPart = qIdx >= 0 ? str.slice(0, qIdx) : str;
  const queryPart = qIdx >= 0 ? str.slice(qIdx) : "";
  const found: string[] = [];

  const pathRegex = /(^|\/):([a-zA-Z_][a-zA-Z0-9_]*)/g;
  let m: RegExpExecArray | null;
  while ((m = pathRegex.exec(pathPart)) !== null) {
    if (!found.includes(m[2])) found.push(m[2]);
  }
  if (queryPart) {
    const queryRegex = /([?&][^=&]+)=:([a-zA-Z_][a-zA-Z0-9_]*)(?=&|$)/g;
    while ((m = queryRegex.exec(queryPart)) !== null) {
      if (!found.includes(m[2])) found.push(m[2]);
    }
  }
  return found;
}

export function appendParamToRoute(routeStr: string, paramName: string): string {
  const str = String(routeStr || "").trim();
  if (!str || !paramName) return str;
  if (extractPathParamNames(str).includes(paramName)) return str;
  const qIdx = str.indexOf("?");
  const pathPart = (qIdx >= 0 ? str.slice(0, qIdx) : str).replace(/\/+$/, "");
  const queryPart = qIdx >= 0 ? str.slice(qIdx) : "";
  return `${pathPart}/:${paramName}${queryPart}`;
}

export function removeParamFromRoute(routeStr: string, paramName: string): string {
  const str = String(routeStr || "").trim();
  if (!str || !paramName) return str;
  const qIdx = str.indexOf("?");
  let pathPart = qIdx >= 0 ? str.slice(0, qIdx) : str;
  const queryPart = qIdx >= 0 ? str.slice(qIdx) : "";
  pathPart = pathPart
    .replace(new RegExp(`\\/:${paramName}(?=\\/|$)`, "g"), "")
    .replace(new RegExp(`^:${paramName}(?=\\/|$)`), "");
  return `${pathPart}${queryPart}`;
}

export function parseParamsMap(raw: unknown): Record<string, string> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const key = String(k || "").replace(/^:+/, "").trim();
      if (key) clean[key] = v !== undefined && v !== null ? String(v).trim() : "";
    }
    return clean;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parseParamsMap(parsed);
      }
    } catch {}
  }
  return {};
}

export function resolveEndpointRoute(
  ep: Partial<TestEndpoint> = {},
  moduleConfig: { base_route?: string; global_path_params?: Record<string, string> } = {}
): { templateRoute: string; resolvedRoute: string; unresolvedParams: string[] } {
  const baseRoute = String(moduleConfig.base_route || "").trim();
  const globalParams = parseParamsMap(moduleConfig.global_path_params);
  const localParams = parseParamsMap(ep.path_params);

  let templateRoute = "";
  if (ep.use_base_route && baseRoute) {
    const rawQuery = String(ep.query_params_str || "").trim();
    if (!rawQuery) {
      templateRoute = baseRoute;
    } else {
      const cleanQuery = rawQuery.replace(/^\?+/, "");
      templateRoute = baseRoute.includes("?")
        ? `${baseRoute}&${cleanQuery}`
        : `${baseRoute}?${cleanQuery}`;
    }
  } else {
    templateRoute = String(ep.route || "").trim();
  }

  const mergedParams: Record<string, string> = { ...globalParams };
  for (const [k, v] of Object.entries(localParams)) {
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      mergedParams[k] = String(v).trim();
    }
  }

  const qIdx = templateRoute.indexOf("?");
  let pathPart = qIdx >= 0 ? templateRoute.slice(0, qIdx) : templateRoute;
  let queryPart = qIdx >= 0 ? templateRoute.slice(qIdx) : "";
  const unresolvedParams: string[] = [];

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

export function dotPathsToSchemaProperties(
  flatItems: Array<{ name: string; type: string; required: boolean; nullable: boolean; enum?: string[] }>
): Record<string, SchemaNode> {
  const root: Record<string, SchemaNode> = {};

  for (const item of flatItems) {
    if (!item.name) continue;
    const parts = item.name
      .split(".")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length === 0) continue;

    let current: Record<string, SchemaNode> = root;
    for (let i = 0; i < parts.length; i++) {
      const rawPart = parts[i];
      const isLeaf = i === parts.length - 1;
      const arrayMatch = rawPart.match(/^(.+?)((?:\[\])+)$/);
      const propName = arrayMatch ? arrayMatch[1] : rawPart;
      const arrayDepth = arrayMatch ? arrayMatch[2].length / 2 : 0;

      if (arrayDepth === 0) {
        if (isLeaf) {
          const existing = current[propName];
          const leafDef: SchemaNode = {
            type: item.type || "string",
            required: item.required !== false,
            nullable: !!item.nullable,
          };
          if (item.enum && item.enum.length > 0) leafDef.enum = item.enum;
          if (existing && typeof existing === "object") {
            if (existing.properties && leafDef.type === "object") leafDef.properties = existing.properties;
            if (existing.items && leafDef.type === "array") leafDef.items = existing.items;
          }
          current[propName] = leafDef;
        } else {
          if (!current[propName] || typeof current[propName] !== "object") {
            current[propName] = { type: "object", required: true, properties: {} };
          } else {
            current[propName].type = "object";
            if (!current[propName].properties) current[propName].properties = {};
          }
          current = current[propName].properties!;
        }
      } else {
        if (!current[propName] || typeof current[propName] !== "object") {
          current[propName] = {
            type: "array",
            required: isLeaf ? item.required !== false : true,
            items: {},
          };
        } else {
          current[propName].type = "array";
          if (!current[propName].items || typeof current[propName].items !== "object") {
            current[propName].items = {};
          }
        }

        let arrayNode = current[propName];
        for (let d = 0; d < arrayDepth - 1; d++) {
          if (!arrayNode.items || arrayNode.items.type !== "array") {
            arrayNode.items = { type: "array", items: {} };
          }
          arrayNode = arrayNode.items;
        }

        if (isLeaf) {
          const existingItems = arrayNode.items;
          const itemDef: SchemaNode = {
            type: item.type || "string",
            required: item.required !== false,
            nullable: !!item.nullable,
          };
          if (item.enum && item.enum.length > 0) itemDef.enum = item.enum;
          if (existingItems && existingItems.properties && itemDef.type === "object") {
            itemDef.properties = existingItems.properties;
          }
          arrayNode.items = itemDef;
        } else {
          if (!arrayNode.items || !arrayNode.items.properties) {
            arrayNode.items = { type: "object", properties: arrayNode.items?.properties || {} };
          }
          current = arrayNode.items.properties!;
        }
      }
    }
  }
  return root;
}

export function schemaPropertiesToDotPaths(
  properties?: Record<string, SchemaNode>,
  prefix = ""
): FlatAttributeRow[] {
  const list: FlatAttributeRow[] = [];
  if (!properties || typeof properties !== "object") return list;

  for (const [key, prop] of Object.entries(properties)) {
    if (!prop || typeof prop !== "object") continue;
    const fullPath = prefix ? `${prefix}.${key}` : key;
    const rowId = `attr_${fullPath}_${Math.random().toString(36).slice(2, 7)}`;

    if (prop.type === "object" && prop.properties && Object.keys(prop.properties).length > 0) {
      if (prop.nullable || prop.required === false) {
        list.push({
          id: rowId,
          name: fullPath,
          type: "object",
          required: prop.required !== false,
          nullable: !!prop.nullable,
          enumStr: "",
        });
      }
      list.push(...schemaPropertiesToDotPaths(prop.properties, fullPath));
    } else if (prop.type === "array" && prop.items && typeof prop.items === "object") {
      let arrayPath = `${fullPath}[]`;
      let itemNode: SchemaNode | undefined = prop.items;
      while (itemNode && itemNode.type === "array" && itemNode.items) {
        arrayPath += "[]";
        itemNode = itemNode.items;
      }

      if (itemNode && itemNode.type === "object" && itemNode.properties && Object.keys(itemNode.properties).length > 0) {
        if (prop.nullable || prop.required === false) {
          list.push({
            id: rowId,
            name: fullPath,
            type: "array",
            required: prop.required !== false,
            nullable: !!prop.nullable,
            enumStr: "",
          });
        }
        list.push(...schemaPropertiesToDotPaths(itemNode.properties, arrayPath));
      } else if (itemNode && typeof itemNode.type === "string" && itemNode.type !== "object") {
        list.push({
          id: rowId,
          name: arrayPath,
          type: itemNode.type || "any",
          required: prop.required !== false,
          nullable: !!itemNode.nullable,
          enumStr: (itemNode.enum || []).join(", "),
        });
      } else {
        list.push({
          id: rowId,
          name: fullPath,
          type: "array",
          required: prop.required !== false,
          nullable: !!prop.nullable,
          enumStr: (prop.enum || []).join(", "),
        });
      }
    } else {
      list.push({
        id: rowId,
        name: fullPath,
        type: typeof prop.type === "string" ? prop.type : "string",
        required: prop.required !== false,
        nullable: !!prop.nullable,
        enumStr: (prop.enum || []).join(", "),
      });
    }
  }
  return list;
}

export function extractStructure(schemaDef?: SchemaNode): unknown {
  if (!schemaDef || typeof schemaDef !== "object" || Object.keys(schemaDef).length === 0) {
    return {};
  }

  const extractNode = (val: SchemaNode | string | undefined): unknown => {
    if (!val) return "any";
    if (typeof val === "string") return val;
    if (val.properties && Object.keys(val.properties).length > 0) return extractProps(val.properties);
    if (val.items && typeof val.items === "object") return [extractNode(val.items)];
    return val.type || "any";
  };

  const extractProps = (propsObj?: Record<string, SchemaNode>): Record<string, unknown> => {
    if (!propsObj || typeof propsObj !== "object") return {};
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(propsObj)) {
      if (!val) continue;
      out[key] = extractNode(val);
    }
    return out;
  };

  const structure: Record<string, unknown> = {};
  if (schemaDef.envelope?.properties) {
    for (const [k, v] of Object.entries(schemaDef.envelope.properties)) {
      if (k === "data") {
        const isObjData = v && v.type === "object";
        if (schemaDef.items?.properties) {
          structure[k] = isObjData
            ? extractProps(schemaDef.items.properties)
            : [extractProps(schemaDef.items.properties)];
        } else if (schemaDef.items) {
          structure[k] = isObjData
            ? schemaDef.items.type || "object"
            : [schemaDef.items.type || "object"];
        } else if (v?.properties) {
          structure[k] = extractProps(v.properties);
        } else {
          structure[k] = v?.type || "array";
        }
      } else {
        structure[k] = v?.type || "any";
      }
    }
    return structure;
  }
  if (schemaDef.properties) return extractProps(schemaDef.properties);
  if (schemaDef.items?.properties) return [extractProps(schemaDef.items.properties)];
  return schemaDef;
}

function typeOfVal(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function describeType(v: unknown): string {
  const t = typeOfVal(v);
  return t === "number" && Number.isInteger(v) ? "integer" : t;
}

function matchesType(value: unknown, expectedType: string): boolean {
  if (expectedType === "any") return true;
  if (expectedType === "integer") return typeof value === "number" && Number.isInteger(value);
  if (expectedType === "number") return typeof value === "number" && Number.isFinite(value);
  if (expectedType === "null") return value === null;
  return typeOfVal(value) === expectedType;
}

export function validateNode(
  value: unknown,
  schema: SchemaNode | undefined,
  path: string,
  issues: ValidationIssue[],
  strictMode = true
): void {
  if (!schema) return;
  const expectedTypes = Array.isArray(schema.type)
    ? schema.type
    : schema.type
    ? [schema.type]
    : [];

  if (value === null) {
    if (!schema.nullable && !expectedTypes.includes("null")) {
      issues.push({
        level: "error",
        path,
        msg: `recebeu null, esperado tipo "${expectedTypes.join(" | ")}"`,
      });
    }
    return;
  }

  if (expectedTypes.length && !expectedTypes.some((t) => matchesType(value, t))) {
    issues.push({
      level: "error",
      path,
      msg: `tipo inválido: esperado "${expectedTypes.join(" | ")}", recebido "${describeType(value)}"`,
    });
    return;
  }

  if (schema.enum && Array.isArray(schema.enum) && schema.enum.length > 0) {
    if (!schema.enum.includes(value) && !schema.enum.includes(String(value))) {
      issues.push({
        level: "warning",
        path,
        msg: `valor "${String(value)}" fora da lista permitida (${schema.enum.join(", ")})`,
      });
    }
  }

  if (typeOfVal(value) === "object" && schema.properties) {
    const obj = value as Record<string, unknown>;
    for (const [key, propDef] of Object.entries(schema.properties)) {
      const childPath = `${path}.${key}`;
      if (!(key in obj) || obj[key] === undefined) {
        if (propDef.required) {
          issues.push({ level: "error", path: childPath, msg: "atributo obrigatório ausente" });
        }
        continue;
      }
      validateNode(obj[key], propDef, childPath, issues, strictMode);
    }

    if (strictMode) {
      const expectedKeys = Object.keys(schema.properties);
      for (const actualKey of Object.keys(obj)) {
        if (!expectedKeys.includes(actualKey)) {
          issues.push({
            level: "warning",
            path: `${path}.${actualKey}`,
            msg: "atributo não mapeado no schema retornado pela API",
          });
        }
      }
    }
  }

  if (Array.isArray(value) && schema.items) {
    value.forEach((item, idx) => {
      validateNode(item, schema.items, `${path}[${idx}]`, issues, strictMode);
    });
  }
}

export function parseSchemaObj(raw: string | SchemaNode | undefined): SchemaNode {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw) as SchemaNode;
  } catch {
    return {};
  }
}
