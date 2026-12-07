import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Code2,
  Box,
  Globe,
  KeyRound,
  ListOrdered,
  Lock,
  LockOpen,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { createTestsApi } from "../api";
import {
  appendParamToRoute,
  dotPathsToSchemaProperties,
  extractPathParamNames,
  parseSchemaObj,
  removeParamFromRoute,
  resolveEndpointRoute,
  schemaPropertiesToDotPaths,
} from "../schema-utils";
import type {
  ApiCredential,
  FlatAttributeRow,
  SchemaNode,
  TestEndpoint,
  TestEnvironment,
  TestModule,
  TestProject,
} from "../types";

interface ModuleModalProps {
  open: boolean;
  onClose: () => void;
  editingModule: TestModule | null;
  projects: TestProject[];
  currentProjectId: string;
  credentials: ApiCredential[];
  activeEnv: TestEnvironment | null;
  api: ReturnType<typeof createTestsApi>;
  onSaved: () => Promise<void>;
  onUnlockModule: (modId: string) => Promise<boolean>;
  onOpenCredentials: () => void;
  notify: (msg: string, variant?: "info" | "success" | "error") => void;
}

interface EndpointDraft extends TestEndpoint {
  rootType: "object" | "array";
  hasEnvelope: boolean;
  strictMode: boolean;
  envelopeProps?: Record<string, SchemaNode>;
  attrs: FlatAttributeRow[];
  rawJson: string;
}

function buildSchemaFromDraft(draft: EndpointDraft): SchemaNode {
  const flatItems = draft.attrs
    .filter((a) => a.name.trim())
    .map((a) => ({
      name: a.name.trim(),
      type: a.type || "string",
      required: a.required,
      nullable: a.nullable,
      enum: a.enumStr
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    }));
  const properties = dotPathsToSchemaProperties(flatItems);
  const schemaObj: SchemaNode = {
    root_type: draft.rootType,
    strict_mode: draft.strictMode,
  };

  if (draft.hasEnvelope) {
    const dataType = draft.envelopeProps?.data?.type || "array";
    const envProps: Record<string, SchemaNode> =
      draft.envelopeProps && Object.keys(draft.envelopeProps).length > 0
        ? { ...draft.envelopeProps, data: { type: dataType, required: true } }
        : {
            success: { type: "boolean", required: true },
            status: { type: "integer", required: true },
            data: { type: dataType, required: true },
          };
    schemaObj.envelope = { properties: envProps };
    schemaObj.items = { type: "object", properties };
  } else if (draft.rootType === "array") {
    schemaObj.items = { type: "object", properties };
  } else {
    schemaObj.properties = properties;
  }
  return schemaObj;
}

function endpointToDraft(ep: Partial<TestEndpoint>, fallbackIdx: number): EndpointDraft {
  const schemaObj =
    ep.schemaParsed && Object.keys(ep.schemaParsed).length > 0
      ? ep.schemaParsed
      : parseSchemaObj(ep.schema_definition);

  let rootType: "object" | "array" = schemaObj.root_type === "array" ? "array" : "object";
  let hasEnvelope = false;
  let attrs: FlatAttributeRow[] = [];

  if (schemaObj.envelope && schemaObj.items) {
    hasEnvelope = true;
    attrs = schemaPropertiesToDotPaths(schemaObj.items.properties);
  } else if (!schemaObj.envelope && schemaObj.items?.properties) {
    hasEnvelope = false;
    rootType = "array";
    attrs = schemaPropertiesToDotPaths(schemaObj.items.properties);
  } else if (schemaObj.properties) {
    hasEnvelope = false;
    attrs = schemaPropertiesToDotPaths(schemaObj.properties);
  } else {
    hasEnvelope = true;
    attrs = [
      { id: `a_id_${fallbackIdx}`, name: "id", type: "integer", required: true, nullable: false, enumStr: "" },
      { id: `a_t_${fallbackIdx}`, name: "title", type: "string", required: true, nullable: false, enumStr: "" },
    ];
  }

  return {
    id: ep.id || `ep_${Date.now()}_${fallbackIdx}`,
    route: ep.route || "",
    use_base_route: Boolean(ep.use_base_route),
    query_params_str: ep.query_params_str || "",
    path_params: ep.path_params && typeof ep.path_params === "object" ? { ...ep.path_params } : {},
    expected_status: Number(ep.expected_status || 200),
    acceptable_statuses: String(ep.acceptable_statuses || "200"),
    rootType,
    hasEnvelope,
    strictMode: schemaObj.strict_mode !== false,
    envelopeProps: schemaObj.envelope?.properties,
    attrs,
    rawJson: JSON.stringify(schemaObj, null, 2),
  };
}

export function ModuleModal({
  open,
  onClose,
  editingModule,
  projects,
  currentProjectId,
  credentials,
  activeEnv,
  api,
  onSaved,
  onUnlockModule,
  onOpenCredentials,
  notify,
}: ModuleModalProps) {
  const [tab, setTab] = useState<"general" | "endpoints">("general");
  const [isLocked, setIsLocked] = useState(false);

  // Tab 1 fields
  const [projectId, setProjectId] = useState(currentProjectId);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Geral");
  const [description, setDescription] = useState("");
  const [timeoutMs, setTimeoutMs] = useState(5000);
  const [authType, setAuthType] = useState("NONE");
  const [authKeyVar, setAuthKeyVar] = useState("");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [isActive, setIsActive] = useState(true);

  // Tab 2 fields
  const [baseRoute, setBaseRoute] = useState("");
  const [globalParams, setGlobalParams] = useState<Record<string, string>>({});
  const [endpoints, setEndpoints] = useState<EndpointDraft[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [inferring, setInferring] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab("general");
    setShowJsonEditor(false);

    if (editingModule) {
      setIsLocked(Boolean(editingModule.is_locked));
      setProjectId(editingModule.project_id || currentProjectId);
      setName(editingModule.name || "");
      setCategory(editingModule.category || "Geral");
      setDescription(editingModule.description || "");
      setTimeoutMs(editingModule.timeout_ms || 5000);
      setAuthType(editingModule.auth_type || "NONE");
      setAuthKeyVar(editingModule.auth_key_var || "");
      setAuthHeaderName(editingModule.auth_header_name || "Authorization");
      setIsActive(editingModule.is_active !== 0);
      setBaseRoute(editingModule.base_route || "");
      setGlobalParams(
        editingModule.global_path_params && typeof editingModule.global_path_params === "object"
          ? { ...editingModule.global_path_params }
          : {}
      );

      if (Array.isArray(editingModule.endpoints) && editingModule.endpoints.length > 0) {
        setEndpoints(editingModule.endpoints.map((ep, i) => endpointToDraft(ep, i)));
      } else {
        setEndpoints([
          endpointToDraft(
            {
              route: editingModule.route || "",
              expected_status: editingModule.expected_status || 200,
              acceptable_statuses: editingModule.acceptable_statuses || "200",
              schema_definition: editingModule.schema_definition,
            },
            0
          ),
        ]);
      }
      setActiveIdx(0);
    } else {
      setIsLocked(false);
      setProjectId(currentProjectId);
      setName("");
      setCategory("Geral");
      setDescription("");
      setTimeoutMs(5000);
      setAuthType("NONE");
      setAuthKeyVar("");
      setAuthHeaderName("Authorization");
      setIsActive(true);
      setBaseRoute("");
      setGlobalParams({});
      setEndpoints([
        endpointToDraft(
          {
            route: "/api/v1/languages?lang=*",
            expected_status: 200,
            acceptable_statuses: "200",
            schema_definition: {
              root_type: "object",
              envelope: {
                properties: {
                  success: { type: "boolean", required: true },
                  status: { type: "integer", required: true },
                  data: { type: "array", required: true },
                },
              },
              items: {
                type: "object",
                properties: {
                  id: { type: "integer", required: true },
                  title: { type: "string", required: true },
                },
              },
            },
          },
          0
        ),
      ]);
      setActiveIdx(0);
    }
  }, [open, editingModule, currentProjectId]);

  if (!open) return null;

  const activeEp = endpoints[activeIdx] || endpoints[0];
  const modRouteConfig = { base_route: baseRoute, global_path_params: globalParams };

  const updateActiveEp = (updater: (ep: EndpointDraft) => EndpointDraft) => {
    setEndpoints((prev) =>
      prev.map((ep, idx) => {
        if (idx !== activeIdx) return ep;
        const next = updater(ep);
        return { ...next, rawJson: JSON.stringify(buildSchemaFromDraft(next), null, 2) };
      })
    );
  };

  const moveEndpoint = (from: number, to: number) => {
    if (isLocked || from === to || to < 0 || to >= endpoints.length) return;
    setEndpoints((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
    if (activeIdx === from) setActiveIdx(to);
    else if (from < activeIdx && to >= activeIdx) setActiveIdx((i) => i - 1);
    else if (from > activeIdx && to <= activeIdx) setActiveIdx((i) => i + 1);
  };

  const addEndpoint = () => {
    const hasGlobal = Boolean(baseRoute.trim());
    const created = endpointToDraft(
      {
        id: `ep_${Date.now()}`,
        route: hasGlobal ? baseRoute : "",
        use_base_route: hasGlobal,
        expected_status: 200,
        acceptable_statuses: "200",
      },
      endpoints.length
    );
    setEndpoints((prev) => [...prev, created]);
    setActiveIdx(endpoints.length);
  };

  const removeActiveEndpoint = () => {
    if (endpoints.length <= 1) {
      notify("O módulo precisa conter ao menos um endpoint para teste.", "error");
      return;
    }
    if (!confirm("Tem certeza que deseja excluir este endpoint?")) return;
    setEndpoints((prev) => prev.filter((_, i) => i !== activeIdx));
    setActiveIdx((i) => Math.max(0, i - 1));
  };

  const addGlobalParam = () => {
    const raw = prompt("Nome da variável global de rota (sem dois pontos, ex: id, slug, lang):");
    if (!raw) return;
    const clean = raw.replace(/^:+/, "").trim().replace(/[^a-zA-Z0-9_]/g, "");
    if (!clean || !/^[a-zA-Z_]/.test(clean)) {
      notify("Nome inválido. Use letras, números ou underscore.", "error");
      return;
    }
    setGlobalParams((prev) => (clean in prev ? prev : { ...prev, [clean]: "" }));
    if (baseRoute && !extractPathParamNames(baseRoute).includes(clean)) {
      setBaseRoute(appendParamToRoute(baseRoute, clean));
    }
  };

  const addLocalParam = () => {
    if (!activeEp) return;
    const raw = prompt("Nome do parâmetro local de rota (sem dois pontos, ex: id):");
    if (!raw) return;
    const clean = raw.replace(/^:+/, "").trim().replace(/[^a-zA-Z0-9_]/g, "");
    if (!clean || !/^[a-zA-Z_]/.test(clean)) {
      notify("Nome inválido.", "error");
      return;
    }
    updateActiveEp((ep) => {
      const nextParams = { ...ep.path_params };
      if (!(clean in nextParams)) nextParams[clean] = "";
      let nextRoute = ep.route;
      if (!ep.use_base_route && nextRoute && !extractPathParamNames(nextRoute).includes(clean)) {
        nextRoute = appendParamToRoute(nextRoute, clean);
      }
      return { ...ep, route: nextRoute, path_params: nextParams };
    });
  };

  const handleApplyRawJson = () => {
    if (!activeEp) return;
    try {
      const parsed = JSON.parse(activeEp.rawJson) as SchemaNode;
      const converted = endpointToDraft({ ...activeEp, schemaParsed: parsed }, activeIdx);
      setEndpoints((prev) => prev.map((ep, i) => (i === activeIdx ? converted : ep)));
      notify("JSON Schema aplicado à tabela de atributos!", "success");
    } catch (e) {
      notify(`JSON inválido: ${e instanceof Error ? e.message : String(e)}`, "error");
    }
  };

  const handleInferSchema = async () => {
    if (!activeEp) return;
    const { resolvedRoute, unresolvedParams } = resolveEndpointRoute(activeEp, modRouteConfig);
    if (!resolvedRoute.trim()) {
      notify("Informe a rota deste endpoint (ou o Endpoint Padrão global).", "error");
      return;
    }
    if (unresolvedParams.length > 0) {
      notify(
        `Preencha os parâmetros pendentes antes de inferir: ${unresolvedParams.map((p) => `:${p}`).join(", ")}`,
        "error"
      );
      return;
    }
    if (authType !== "NONE" && !authKeyVar) {
      notify("Selecione a variável de chave na aba 1 (Módulo & Autenticação).", "error");
      setTab("general");
      return;
    }

    const baseUrl = (activeEnv?.base_url || "http://localhost:3000").replace(/\/+$/, "");
    const targetUrl = /^https?:\/\//i.test(resolvedRoute)
      ? resolvedRoute
      : `${baseUrl}${resolvedRoute.startsWith("/") ? resolvedRoute : `/${resolvedRoute}`}`;

    setInferring(true);
    try {
      const res = await api.inferSchema({
        targetUrl,
        authType,
        keyVar: authKeyVar,
        headerName: authHeaderName,
        moduleId: editingModule?.id || null,
        timeoutMs,
      });

      const inferred = res.inferredSchema;
      updateActiveEp((ep) => {
        let nextRoot: "object" | "array" = "object";
        let nextEnv = false;
        let nextEnvProps: Record<string, SchemaNode> | undefined;
        let nextAttrs: FlatAttributeRow[] = [];

        if (inferred.type === "object" && inferred.properties?.data) {
          nextEnv = true;
          nextRoot = "object";
          const dataSchema = inferred.properties.data;
          const dataType =
            dataSchema.type === "array"
              ? "array"
              : dataSchema.type === "object"
              ? "object"
              : "any";
          nextEnvProps = {};
          for (const [k, v] of Object.entries(inferred.properties)) {
            if (k === "data") nextEnvProps.data = { type: dataType, required: true };
            else if (v?.type) nextEnvProps[k] = { type: v.type, required: true };
          }
          const itemsSchema =
            dataSchema.type === "array"
              ? dataSchema.items?.properties
              : dataSchema.type === "object"
              ? dataSchema.properties
              : {};
          nextAttrs = schemaPropertiesToDotPaths(itemsSchema);
        } else if (inferred.type === "array") {
          nextEnv = false;
          nextRoot = "array";
          nextAttrs = schemaPropertiesToDotPaths(inferred.items?.properties);
        } else if (inferred.type === "object" && inferred.properties) {
          nextEnv = false;
          nextRoot = "object";
          nextAttrs = schemaPropertiesToDotPaths(inferred.properties);
        }

        return {
          ...ep,
          expected_status: res.status || 200,
          rootType: nextRoot,
          hasEnvelope: nextEnv,
          envelopeProps: nextEnvProps,
          attrs: nextAttrs,
        };
      });

      notify(`Sucesso! Status ${res.status} e schema inferido automaticamente.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao inferir schema.", "error");
    } finally {
      setInferring(false);
    }
  };

  const handleSave = async () => {
    if (isLocked) {
      notify("Este módulo está travado. Destrave-o antes de salvar.", "error");
      return;
    }
    if (!name.trim()) {
      notify("O nome do módulo é obrigatório.", "error");
      setTab("general");
      return;
    }
    if (endpoints.length === 0) {
      notify("Adicione ao menos um endpoint.", "error");
      setTab("endpoints");
      return;
    }

    const emptyIdx = endpoints.findIndex((ep) => !resolveEndpointRoute(ep, modRouteConfig).resolvedRoute.trim());
    if (emptyIdx !== -1) {
      notify(`O Endpoint #${emptyIdx + 1} precisa de uma rota preenchida.`, "error");
      setTab("endpoints");
      setActiveIdx(emptyIdx);
      return;
    }

    const preparedEndpoints = endpoints.map((ep) => {
      const schemaObj = buildSchemaFromDraft(ep);
      const { resolvedRoute } = resolveEndpointRoute(ep, modRouteConfig);
      return {
        id: ep.id,
        route: ep.use_base_route ? resolvedRoute || ep.route : ep.route,
        use_base_route: ep.use_base_route,
        query_params_str: ep.query_params_str,
        path_params: ep.path_params,
        expected_status: ep.expected_status,
        acceptable_statuses: ep.acceptable_statuses,
        schema_definition: schemaObj,
      };
    });

    const firstResolved =
      resolveEndpointRoute(endpoints[0], modRouteConfig).resolvedRoute || endpoints[0].route;

    const payload = {
      id: editingModule?.id || undefined,
      name: name.trim(),
      project_id: projectId,
      category: category.trim() || "Geral",
      description: description.trim(),
      base_route: baseRoute.trim(),
      global_path_params: globalParams,
      route: firstResolved,
      method: "GET",
      expected_status: preparedEndpoints[0].expected_status || 200,
      acceptable_statuses: preparedEndpoints[0].acceptable_statuses || "200",
      auth_type: authType,
      auth_key_var: authKeyVar,
      auth_header_name: authHeaderName,
      timeout_ms: timeoutMs,
      is_active: isActive ? 1 : 0,
      is_locked: isLocked ? 1 : 0,
      endpoints: preparedEndpoints,
    };

    setSaving(true);
    try {
      if (editingModule) {
        await api.updateModule(editingModule.id, payload);
        notify(`Módulo "${name}" atualizado no SQLite!`, "success");
      } else {
        await api.createModule(payload);
        notify(`Módulo "${name}" criado no SQLite!`, "success");
      }
      await onSaved();
      onClose();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Erro ao salvar módulo.", "error");
    } finally {
      setSaving(false);
    }
  };

  // Global params keys
  const baseParamNames = extractPathParamNames(baseRoute);
  const allGlobalParamKeys = Array.from(new Set([...baseParamNames, ...Object.keys(globalParams)]));
  const isParamUsedAnywhere = (paramName: string) =>
    baseParamNames.includes(paramName) ||
    endpoints.some((ep) =>
      extractPathParamNames(resolveEndpointRoute(ep, modRouteConfig).templateRoute).includes(paramName)
    );

  // Active endpoint params & resolved preview
  const activeRouteInfo = activeEp
    ? resolveEndpointRoute(activeEp, modRouteConfig)
    : { templateRoute: "", resolvedRoute: "", unresolvedParams: [] as string[] };
  const activeRouteParamNames = extractPathParamNames(activeRouteInfo.templateRoute);
  const activeLocalKeys = activeEp
    ? Array.from(new Set([...activeRouteParamNames, ...Object.keys(activeEp.path_params || {})]))
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs">
      <div className="w-full max-w-6xl bg-white dark:bg-night-card rounded-xl shadow-2xl border border-slate-200 dark:border-night-line flex flex-col max-h-[94vh] overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-indigo-600/30 text-indigo-400 flex items-center justify-center border border-indigo-500/40">
              <Box className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold uppercase tracking-wide">
                {editingModule
                  ? isLocked
                    ? "Visualizar Módulo de Teste (Travado)"
                    : "Editar Módulo de Teste"
                  : "Novo Módulo de Teste"}
              </h3>
              <p className="text-xs text-slate-400">
                Configure rotas, parâmetros (:param), validação de atributos e autenticação.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 dark:border-night-line bg-slate-50 dark:bg-night-bg px-6">
          <button
            type="button"
            onClick={() => setTab("general")}
            className={`px-4 py-2.5 text-xs uppercase tracking-wider cursor-pointer ${
              tab === "general"
                ? "border-b-2 border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 font-medium"
            }`}
          >
            1. Módulo & Autenticação
          </button>
          <button
            type="button"
            onClick={() => setTab("endpoints")}
            className={`px-4 py-2.5 text-xs uppercase tracking-wider cursor-pointer ${
              tab === "endpoints"
                ? "border-b-2 border-indigo-600 text-indigo-600 dark:text-indigo-400 font-bold"
                : "text-slate-500 hover:text-slate-800 dark:text-slate-400 font-medium"
            }`}
          >
            2. Endpoints & Schemas Próprios ({endpoints.length})
          </button>
        </div>

        {/* Locked Banner */}
        {isLocked && editingModule && (
          <div className="px-6 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/50 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold">
              <Lock className="w-4 h-4 text-amber-500" />
              <span>
                Este módulo está travado para alterações. Os campos estão em modo somente leitura.
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await onUnlockModule(editingModule.id);
                if (ok) setIsLocked(false);
              }}
              className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded flex items-center gap-1.5 cursor-pointer"
            >
              <LockOpen className="w-3.5 h-3.5" /> Destravar para Editar
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {tab === "general" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Projeto Alvo *
                  </label>
                  <select
                    disabled={isLocked}
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-2 font-bold disabled:opacity-60"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Nome do Módulo *
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="ex: Languages, Products, Clientes"
                    className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-2 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Categoria / Grupo
                  </label>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="ex: Catálogo, Fiscal, Geral"
                    className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-2 disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Breve explicação do que este conjunto de testes valida..."
                  className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-2 disabled:opacity-60"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Método HTTP
                  </label>
                  <select
                    disabled
                    value="GET"
                    className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-slate-100 dark:bg-night-card2 px-3 py-2 font-bold opacity-75"
                  >
                    <option value="GET">GET (Autorizado)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Timeout Máximo por Requisição (ms)
                  </label>
                  <input
                    type="number"
                    disabled={isLocked}
                    value={timeoutMs}
                    onChange={(e) => setTimeoutMs(Number(e.target.value) || 5000)}
                    className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-2 font-mono disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Autenticação */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-3">
                <div className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Autenticação dos Endpoints
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de Autorização
                  </label>
                  <select
                    disabled={isLocked}
                    value={authType}
                    onChange={(e) => setAuthType(e.target.value)}
                    className="w-full sm:w-80 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card px-3 py-2 disabled:opacity-60"
                  >
                    <option value="NONE">Sem Autenticação (Rotas Públicas)</option>
                    <option value="BASIC">Basic Auth (Authorization: Basic &lt;chave&gt;)</option>
                    <option value="BEARER">Bearer Token (Authorization: Bearer &lt;chave&gt;)</option>
                    <option value="HEADER">Header Personalizado (&lt;Header&gt;: &lt;chave&gt;)</option>
                  </select>
                </div>

                {authType !== "NONE" && (
                  <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-night-line">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 dark:text-slate-300">
                          Variável da Chave de API no SQLite
                        </label>
                        {!isLocked && (
                          <button
                            type="button"
                            onClick={onOpenCredentials}
                            className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" /> + Gerenciar Chaves no BD
                          </button>
                        )}
                      </div>
                      <select
                        disabled={isLocked}
                        value={authKeyVar}
                        onChange={(e) => setAuthKeyVar(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card px-3 py-2 font-mono disabled:opacity-60"
                      >
                        <option value="">-- Selecione uma variável cadastrada --</option>
                        {credentials.map((c) => (
                          <option key={c.id} value={c.var_name}>
                            {c.var_name} — {c.description || "Chave de API"}
                          </option>
                        ))}
                        {authKeyVar && !credentials.some((c) => c.var_name === authKeyVar) && (
                          <option value={authKeyVar}>{authKeyVar} — (Variável configurada)</option>
                        )}
                      </select>
                    </div>

                    {authType === "HEADER" && (
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                          Nome do Header Personalizado
                        </label>
                        <input
                          type="text"
                          disabled={isLocked}
                          value={authHeaderName}
                          onChange={(e) => setAuthHeaderName(e.target.value)}
                          placeholder="ex: X-API-Key"
                          className="w-full sm:w-80 rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-card px-3 py-2 font-mono disabled:opacity-60"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Módulo Ativo para Execuções em Lote
                </label>

                <label className="inline-flex items-center gap-2 font-bold text-amber-700 dark:text-amber-400 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={isLocked}
                    onChange={(e) => setIsLocked(e.target.checked)}
                  />
                  <Lock className="w-3.5 h-3.5" /> Travar alterações deste módulo
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top info + Add endpoint */}
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/40 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-indigo-900 dark:text-indigo-200">
                    Rotas & Schemas de Resposta Independentes
                  </div>
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300">
                    Use <code className="font-mono font-bold">:param</code> (ex:{" "}
                    <code className="font-mono">:id</code>) para variáveis globais ou locais.
                  </div>
                </div>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={addEndpoint}
                    className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Inserir Endpoint
                  </button>
                )}
              </div>

              {/* Endpoint Padrão Global & Global :params */}
              <div className="p-3.5 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                  <div className="lg:col-span-7">
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      <Globe className="w-3.5 h-3.5 inline text-indigo-500 mr-1" />
                      Endpoint Padrão (Global do Módulo)
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={baseRoute}
                      onChange={(e) => setBaseRoute(e.target.value)}
                      placeholder="ex: /api/v1/products/rent/:id"
                      className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-slate-50 dark:bg-night-bg px-3 py-1.5 font-mono font-bold disabled:opacity-60"
                    />
                  </div>
                  <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-2">
                    {baseRoute.trim() && (
                      <div className="text-[11px] font-mono px-2.5 py-1.5 rounded bg-slate-100 dark:bg-night-bg border border-slate-200 dark:border-night-line truncate max-w-full">
                        <span className="text-slate-400 mr-1">Base:</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">
                          {
                            resolveEndpointRoute(
                              { use_base_route: true, query_params_str: "", path_params: {} },
                              modRouteConfig
                            ).resolvedRoute
                          }
                        </span>
                      </div>
                    )}
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={addGlobalParam}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-night-card2 hover:bg-slate-200 border border-slate-300 dark:border-night-line flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3 text-indigo-500" /> Variável Global (:param)
                      </button>
                    )}
                  </div>
                </div>

                {allGlobalParamKeys.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-200 dark:border-night-line space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Valores Globais de Parâmetros (:param)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {allGlobalParamKeys.map((pKey) => {
                        const used = isParamUsedAnywhere(pKey);
                        const fromBase = baseParamNames.includes(pKey);
                        return (
                          <div
                            key={pKey}
                            className={`flex flex-col gap-1 bg-slate-50 dark:bg-night-bg border px-2 py-1.5 rounded-lg ${
                              used ? "border-slate-200 dark:border-night-line" : "border-amber-400/70"
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                                :{pKey}
                              </span>
                              <span className="text-slate-400">=</span>
                              <input
                                type="text"
                                disabled={isLocked}
                                value={globalParams[pKey] ?? ""}
                                onChange={(e) =>
                                  setGlobalParams((prev) => ({ ...prev, [pKey]: e.target.value }))
                                }
                                placeholder="ex: 123"
                                className="flex-1 min-w-0 bg-white dark:bg-night-card border border-slate-300 dark:border-night-line px-2 py-0.5 rounded font-mono"
                              />
                              {!isLocked && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGlobalParams((prev) => {
                                      const next = { ...prev };
                                      delete next[pKey];
                                      return next;
                                    });
                                    if (fromBase) setBaseRoute(removeParamFromRoute(baseRoute, pKey));
                                  }}
                                  className="text-slate-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            {!used && baseRoute && !isLocked && (
                              <button
                                type="button"
                                onClick={() => setBaseRoute(appendParamToRoute(baseRoute, pKey))}
                                className="self-end text-[10px] font-mono font-bold text-amber-600 hover:underline cursor-pointer"
                              >
                                + /:{pKey} na base
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 2 Columns: Endpoints Sidebar + Active Endpoint Editor */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left Sidebar */}
                <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-night-line bg-white dark:bg-night-card overflow-hidden">
                  <div className="p-2.5 bg-slate-100 dark:bg-night-card2 border-b border-slate-200 dark:border-night-line flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                      <ListOrdered className="w-3.5 h-3.5 text-indigo-500" /> Ordem dos Testes
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300">
                      {endpoints.length} endpoint{endpoints.length !== 1 ? "s" : ""}
                    </span>
                  </div>

                  <div className="p-2 space-y-1.5 max-h-[520px] overflow-y-auto">
                    {endpoints.map((ep, idx) => {
                      const isActiveItem = idx === activeIdx;
                      const { resolvedRoute } = resolveEndpointRoute(ep, modRouteConfig);
                      const hasLocal = Object.values(ep.path_params || {}).some((v) =>
                        String(v || "").trim()
                      );

                      return (
                        <div
                          key={ep.id}
                          draggable={!isLocked}
                          onDragStart={() => setDragIdx(idx)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragIdx !== null && dragIdx !== idx) moveEndpoint(dragIdx, idx);
                            setDragIdx(null);
                          }}
                          onClick={() => setActiveIdx(idx)}
                          className={`p-2.5 rounded-lg border transition flex items-center justify-between gap-2 cursor-pointer select-none ${
                            isActiveItem
                              ? "bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-500 ring-1 ring-indigo-500/20"
                              : "bg-white dark:bg-night-card hover:bg-slate-50 dark:hover:bg-night-card2 border-slate-200 dark:border-night-line"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className={`w-6 h-6 rounded flex items-center justify-center text-[10px] font-mono font-bold shrink-0 ${
                                isActiveItem
                                  ? "bg-indigo-600 text-white"
                                  : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-mono font-bold truncate text-slate-800 dark:text-slate-100">
                                {resolvedRoute || ep.route || `(Endpoint #${idx + 1})`}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1.5">
                                <span>
                                  Status:{" "}
                                  <strong className="text-emerald-500">{ep.expected_status}</strong>
                                </span>
                                {ep.use_base_route && (
                                  <span className="px-1 rounded bg-indigo-500/15 text-indigo-500 text-[9px] font-bold">
                                    PADRÃO
                                  </span>
                                )}
                                {hasLocal && (
                                  <span className="px-1 rounded bg-emerald-500/15 text-emerald-500 text-[9px] font-bold">
                                    :LOCAL
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {!isLocked && (
                            <div
                              className="flex items-center gap-0.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveEndpoint(idx, idx - 1)}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-20 cursor-pointer"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === endpoints.length - 1}
                                onClick={() => moveEndpoint(idx, idx + 1)}
                                className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-20 cursor-pointer"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Active Endpoint Editor */}
                {activeEp && (
                  <div className="lg:col-span-8 rounded-xl p-4 bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded bg-indigo-600 text-white font-bold text-[10px] font-mono">
                          ENDPOINT #{activeIdx + 1} DE {endpoints.length}
                        </span>
                        {!isLocked && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={activeIdx === 0}
                              onClick={() => moveEndpoint(activeIdx, activeIdx - 1)}
                              className="px-2 py-0.5 text-[11px] bg-white dark:bg-night-card border border-slate-300 dark:border-night-line rounded font-bold inline-flex items-center gap-1 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3 text-indigo-500" /> Subir
                            </button>
                            <button
                              type="button"
                              disabled={activeIdx >= endpoints.length - 1}
                              onClick={() => moveEndpoint(activeIdx, activeIdx + 1)}
                              className="px-2 py-0.5 text-[11px] bg-white dark:bg-night-card border border-slate-300 dark:border-night-line rounded font-bold inline-flex items-center gap-1 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3 text-indigo-500" /> Descer
                            </button>
                          </div>
                        )}
                      </div>
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={removeActiveEndpoint}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-500/20 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Excluir Endpoint
                        </button>
                      )}
                    </div>

                    {/* Route, Status, Local Params */}
                    <div className="p-3 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-night-line">
                        <label className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={activeEp.use_base_route}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateActiveEp((ep) => {
                                let nextQuery = ep.query_params_str;
                                let nextRoute = ep.route;
                                if (checked && ep.route) {
                                  const qIdx = ep.route.indexOf("?");
                                  const pathPart = qIdx >= 0 ? ep.route.slice(0, qIdx) : ep.route;
                                  const qPart = qIdx >= 0 ? ep.route.slice(qIdx + 1) : "";
                                  if (!nextQuery && qPart) nextQuery = qPart;
                                  if (!baseRoute && pathPart) setBaseRoute(pathPart);
                                } else if (!checked && !nextRoute) {
                                  nextRoute = resolveEndpointRoute(
                                    { ...ep, use_base_route: true },
                                    modRouteConfig
                                  ).templateRoute;
                                }
                                return {
                                  ...ep,
                                  use_base_route: checked,
                                  query_params_str: nextQuery,
                                  route: nextRoute,
                                };
                              });
                            }}
                          />
                          Usar Endpoint Padrão (Global)
                        </label>
                        {!isLocked && (
                          <button
                            type="button"
                            onClick={addLocalParam}
                            className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Parâmetro Local (:param)
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        {!activeEp.use_base_route ? (
                          <div className="sm:col-span-6">
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              Rota com Query Params *
                            </label>
                            <input
                              type="text"
                              disabled={isLocked}
                              value={activeEp.route}
                              onChange={(e) =>
                                updateActiveEp((ep) => ({ ...ep, route: e.target.value }))
                              }
                              placeholder="/api/v1/products/:id?lang=pt"
                              className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-1.5 font-mono font-bold disabled:opacity-60"
                            />
                          </div>
                        ) : (
                          <div className="sm:col-span-6">
                            <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                              Query Params desta Rota
                            </label>
                            <div className="flex items-stretch">
                              <span className="px-2 py-1.5 rounded-l-lg bg-slate-100 dark:bg-night-card2 border border-r-0 border-slate-300 dark:border-night-line font-mono font-bold">
                                ?
                              </span>
                              <input
                                type="text"
                                disabled={isLocked}
                                value={activeEp.query_params_str}
                                onChange={(e) =>
                                  updateActiveEp((ep) => ({
                                    ...ep,
                                    query_params_str: e.target.value.replace(/^\?+/, ""),
                                  }))
                                }
                                placeholder="lang=pt&view=full"
                                className="w-full rounded-r-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-2.5 py-1.5 font-mono font-bold disabled:opacity-60"
                              />
                            </div>
                          </div>
                        )}

                        <div className="sm:col-span-3">
                          <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Status Esperado *
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            value={activeEp.expected_status}
                            onChange={(e) =>
                              updateActiveEp((ep) => ({
                                ...ep,
                                expected_status: Number(e.target.value) || 200,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-1.5 font-mono disabled:opacity-60"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                            Status Aceitáveis
                          </label>
                          <input
                            type="text"
                            disabled={isLocked}
                            value={activeEp.acceptable_statuses}
                            onChange={(e) =>
                              updateActiveEp((ep) => ({
                                ...ep,
                                acceptable_statuses: e.target.value,
                              }))
                            }
                            placeholder="200, 204"
                            className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-3 py-1.5 font-mono disabled:opacity-60"
                          />
                        </div>
                      </div>

                      {activeLocalKeys.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 dark:border-night-line space-y-2">
                          <div className="text-[11px] font-bold uppercase text-slate-500">
                            Parâmetros Locais (:param — vazio herda o global)
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {activeLocalKeys.map((pKey) => {
                              const gVal = globalParams[pKey];
                              return (
                                <div
                                  key={pKey}
                                  className="flex items-center gap-1.5 bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line px-2 py-1.5 rounded-lg"
                                >
                                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    :{pKey}
                                  </span>
                                  <span className="text-slate-400">=</span>
                                  <input
                                    type="text"
                                    disabled={isLocked}
                                    value={activeEp.path_params[pKey] ?? ""}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        path_params: { ...ep.path_params, [pKey]: e.target.value },
                                      }))
                                    }
                                    placeholder={gVal ? `Global: ${gVal}` : `Valor de :${pKey}`}
                                    className="flex-1 min-w-0 bg-white dark:bg-night-card border border-slate-300 dark:border-night-line px-2 py-0.5 rounded font-mono"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Resolved Route Preview */}
                      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-night-bg border border-slate-200 dark:border-night-line text-[11px] font-mono">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-[10px]">
                            GET
                          </span>
                          <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                            {activeRouteInfo.resolvedRoute || "(Informe a rota)"}
                          </span>
                        </div>
                        {activeRouteInfo.unresolvedParams.length > 0 && (
                          <span className="text-[10px] font-sans font-bold text-amber-600 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Sem valor: {activeRouteInfo.unresolvedParams.map((p) => `:${p}`).join(", ")}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Schema Options & Infer Live */}
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-white dark:bg-night-card border border-slate-200 dark:border-night-line">
                      <div className="flex flex-wrap items-center gap-4 font-bold">
                        <div className="flex items-center gap-1.5">
                          <span>Tipo Raiz:</span>
                          <select
                            disabled={isLocked}
                            value={activeEp.rootType}
                            onChange={(e) =>
                              updateActiveEp((ep) => ({
                                ...ep,
                                rootType: e.target.value as "object" | "array",
                              }))
                            }
                            className="rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-2 py-1"
                          >
                            <option value="object">Objeto ({"{ ... }"})</option>
                            <option value="array">Array ([ ... ])</option>
                          </select>
                        </div>

                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={activeEp.hasEnvelope}
                            onChange={(e) =>
                              updateActiveEp((ep) => ({ ...ep, hasEnvelope: e.target.checked }))
                            }
                          />
                          Envelopada (data)
                        </label>

                        <label className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={activeEp.strictMode}
                            onChange={(e) =>
                              updateActiveEp((ep) => ({ ...ep, strictMode: e.target.checked }))
                            }
                          />
                          Alertar Extras (Strict)
                        </label>
                      </div>

                      {!isLocked && (
                        <button
                          type="button"
                          disabled={inferring}
                          onClick={handleInferSchema}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles className={`w-3.5 h-3.5 ${inferring ? "animate-spin" : ""}`} />
                          {inferring ? "Conectando..." : "Testar & Inferir Atributos"}
                        </button>
                      )}
                    </div>

                    {/* Attributes Table */}
                    <div className="rounded-xl border border-slate-200 dark:border-night-line bg-white dark:bg-night-card overflow-hidden">
                      <div className="p-2.5 bg-slate-100 dark:bg-night-card2 border-b border-slate-200 dark:border-night-line flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Atributos Esperados ({activeEp.attrs.length})
                        </span>
                        {!isLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveEp((ep) => ({
                                ...ep,
                                attrs: [
                                  ...ep.attrs,
                                  {
                                    id: `attr_${Date.now()}`,
                                    name: "",
                                    type: "string",
                                    required: true,
                                    nullable: false,
                                    enumStr: "",
                                  },
                                ],
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Adicionar Atributo
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-night-line uppercase text-slate-500 bg-slate-50 dark:bg-night-bg text-[10px]">
                              <th className="py-2 px-2">Caminho (ex: id, flag.pt.alt)</th>
                              <th className="py-2 px-2">Tipo</th>
                              <th className="py-2 px-2 text-center">Obrig.</th>
                              <th className="py-2 px-2 text-center">Null</th>
                              <th className="py-2 px-2">Enum</th>
                              <th className="py-2 px-2 text-center">Ação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-night-line">
                            {activeEp.attrs.map((attr) => (
                              <tr key={attr.id}>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    disabled={isLocked}
                                    value={attr.name}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        attrs: ep.attrs.map((a) =>
                                          a.id === attr.id ? { ...a, name: e.target.value } : a
                                        ),
                                      }))
                                    }
                                    placeholder="ex: title, flag.pt"
                                    className="w-full rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-2 py-1 font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <select
                                    disabled={isLocked}
                                    value={attr.type}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        attrs: ep.attrs.map((a) =>
                                          a.id === attr.id ? { ...a, type: e.target.value } : a
                                        ),
                                      }))
                                    }
                                    className="rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-2 py-1"
                                  >
                                    <option value="string">string</option>
                                    <option value="integer">integer</option>
                                    <option value="number">number</option>
                                    <option value="boolean">boolean</option>
                                    <option value="object">object</option>
                                    <option value="array">array</option>
                                    <option value="any">any</option>
                                  </select>
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isLocked}
                                    checked={attr.required}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        attrs: ep.attrs.map((a) =>
                                          a.id === attr.id
                                            ? { ...a, required: e.target.checked }
                                            : a
                                        ),
                                      }))
                                    }
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    disabled={isLocked}
                                    checked={attr.nullable}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        attrs: ep.attrs.map((a) =>
                                          a.id === attr.id
                                            ? { ...a, nullable: e.target.checked }
                                            : a
                                        ),
                                      }))
                                    }
                                  />
                                </td>
                                <td className="py-1.5 px-2">
                                  <input
                                    type="text"
                                    disabled={isLocked}
                                    value={attr.enumStr}
                                    onChange={(e) =>
                                      updateActiveEp((ep) => ({
                                        ...ep,
                                        attrs: ep.attrs.map((a) =>
                                          a.id === attr.id ? { ...a, enumStr: e.target.value } : a
                                        ),
                                      }))
                                    }
                                    placeholder="pt, en, es"
                                    className="w-full rounded border border-slate-300 dark:border-night-line bg-white dark:bg-night-bg px-2 py-1 font-mono"
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  {!isLocked && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateActiveEp((ep) => ({
                                          ...ep,
                                          attrs: ep.attrs.filter((a) => a.id !== attr.id),
                                        }))
                                      }
                                      className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Raw JSON Schema */}
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowJsonEditor((v) => !v)}
                        className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        {showJsonEditor ? "Ocultar" : "Alternar Visualização do"} JSON Schema
                      </button>

                      {showJsonEditor && (
                        <div className="space-y-2">
                          <textarea
                            rows={7}
                            disabled={isLocked}
                            value={activeEp.rawJson}
                            onChange={(e) =>
                              setEndpoints((prev) =>
                                prev.map((ep, i) =>
                                  i === activeIdx ? { ...ep, rawJson: e.target.value } : ep
                                )
                              )
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-night-line bg-slate-950 text-emerald-400 p-3 font-mono text-xs"
                          />
                          {!isLocked && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={handleApplyRawJson}
                                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5" /> Atualizar Tabela com este JSON
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-slate-100 dark:bg-night-bg border-t border-slate-200 dark:border-night-line flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-night-card2 hover:bg-slate-300 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
          >
            Cancelar
          </button>
          {!isLocked && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? "Salvando..." : "Salvar Módulo no Banco"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
