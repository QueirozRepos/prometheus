import { getAuthHeaders } from "../../core/auth";
import type { createTestsApi } from "./api";
import { extractStructure, parseSchemaObj, resolveEndpointRoute, validateNode } from "./schema-utils";
import type {
  ExecutionReportEntry,
  ExecutiveSummaryData,
  RunLogItem,
  ScenarioResult,
  TestEndpoint,
  TestEnvironment,
  TestModule,
  ValidationIssue,
} from "./types";

function encodeUrlBase64(url: string): string {
  const bytes = new TextEncoder().encode(url);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function formatBytes(bytes: number): string {
  if (!bytes || Number.isNaN(bytes)) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export interface RunCallbacks {
  onStatus: (text: string, type: "ready" | "running" | "success" | "warning" | "error") => void;
  onScenario: (scenario: ScenarioResult) => void;
  onSummary: (summary: ExecutiveSummaryData, report: ExecutionReportEntry[]) => void;
  onRunSaved?: () => void;
}

export async function executeModuleTests(params: {
  api: ReturnType<typeof createTestsApi>;
  moduleData: TestModule;
  activeEnv: TestEnvironment | null;
  projectId: string;
  callbacks: RunCallbacks;
  clearBefore?: boolean;
}) {
  const { api, moduleData, activeEnv, projectId, callbacks } = params;
  callbacks.onStatus(`Executando [${moduleData.name}]...`, "running");

  const currentServerType = activeEnv?.type || "LOCAL";
  const baseUrl = (activeEnv?.base_url || "http://localhost:3000").replace(/\/+$/, "");
  const startTime = performance.now();

  let endpointsToRun: Partial<TestEndpoint>[] = [];
  if (Array.isArray(moduleData.endpoints) && moduleData.endpoints.length > 0) {
    endpointsToRun = moduleData.endpoints;
  } else if (moduleData.route || moduleData.base_route) {
    endpointsToRun = [
      {
        route: moduleData.route || moduleData.base_route,
        use_base_route: Boolean(moduleData.base_route && !moduleData.route),
        expected_status: moduleData.expected_status || 200,
        acceptable_statuses: moduleData.acceptable_statuses || "200",
        schema_definition: moduleData.schema_definition,
      },
    ];
  }

  const totalCases = endpointsToRun.length;
  let passedCount = 0;
  let warningCount = 0;
  let failedCount = 0;
  const sessionLogs: RunLogItem[] = [];
  const executionReport: ExecutionReportEntry[] = [];

  for (let i = 0; i < endpointsToRun.length; i++) {
    const ep = endpointsToRun[i];
    const { resolvedRoute } = resolveEndpointRoute(ep, moduleData);
    const effectiveRoute = resolvedRoute || ep.route || "";
    const cleanRoute = /^https?:\/\//i.test(effectiveRoute)
      ? effectiveRoute
      : effectiveRoute.startsWith("/")
      ? effectiveRoute
      : `/${effectiveRoute}`;
    const fullTargetUrl = /^https?:\/\//i.test(effectiveRoute)
      ? effectiveRoute
      : `${baseUrl}${cleanRoute}`;

    const expectedStatus = Number(ep.expected_status || moduleData.expected_status || 200);
    const acceptableStatuses = String(
      ep.acceptable_statuses || moduleData.acceptable_statuses || "200"
    )
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n));
    if (!acceptableStatuses.includes(expectedStatus)) acceptableStatuses.push(expectedStatus);

    const schemaDef =
      ep.schemaParsed && Object.keys(ep.schemaParsed).length > 0
        ? ep.schemaParsed
        : parseSchemaObj(ep.schema_definition || moduleData.schema_definition);

    const reqStart = performance.now();
    let responseStatus = 0;
    let durationMs = 0;
    let responseBody: unknown = null;
    let rawText = "";
    const issues: ValidationIssue[] = [];
    let isWarning = false;
    let isError = false;

    try {
      const encodedUrl = encodeUrlBase64(fullTargetUrl);
      let proxyUrl = `${api.baseUrl}/api/tests/proxy?connect=${encodeURIComponent(encodedUrl)}`;
      if (moduleData.auth_type && moduleData.auth_type !== "NONE") {
        proxyUrl += `&authType=${encodeURIComponent(moduleData.auth_type)}`;
        if (moduleData.auth_key_var)
          proxyUrl += `&keyVar=${encodeURIComponent(moduleData.auth_key_var)}`;
        if (moduleData.auth_header_name)
          proxyUrl += `&headerName=${encodeURIComponent(moduleData.auth_header_name)}`;
      }
      if (moduleData.timeout_ms) proxyUrl += `&timeout=${moduleData.timeout_ms}`;

      const response = await fetch(proxyUrl, {
        method: "GET",
        headers: {
          ...getAuthHeaders(),
        },
      });
      durationMs = Math.round(performance.now() - reqStart);
      responseStatus = response.status;
      rawText = await response.text();
      try {
        responseBody = JSON.parse(rawText);
      } catch {
        responseBody = rawText;
      }

      if (responseStatus === expectedStatus) {
        // OK
      } else if (acceptableStatuses.includes(responseStatus)) {
        isWarning = true;
        issues.push({
          level: "warning",
          path: "HTTP Status",
          msg: `Status ${responseStatus} é aceitável, mas difere do esperado (${expectedStatus})`,
        });
      } else {
        isError = true;
        issues.push({
          level: "error",
          path: "HTTP Status",
          msg: `Status inesperado: ${responseStatus} (esperado ${expectedStatus})`,
        });
      }

      if (responseBody && typeof responseBody === "object") {
        const isStrict = schemaDef.strict_mode !== false;
        const bodyObj = responseBody as Record<string, unknown>;

        if (schemaDef.envelope?.properties) {
          validateNode(
            responseBody,
            { type: "object", properties: schemaDef.envelope.properties },
            "$",
            issues,
            false
          );
        }

        if (schemaDef.items) {
          const dataArray = Array.isArray(bodyObj.data)
            ? bodyObj.data
            : Array.isArray(responseBody)
            ? responseBody
            : null;
          if (Array.isArray(dataArray)) {
            dataArray.slice(0, 10).forEach((item, idx) => {
              validateNode(item, schemaDef.items, `$.data[${idx}]`, issues, isStrict);
            });
          } else if (bodyObj.data && typeof bodyObj.data === "object") {
            validateNode(bodyObj.data, schemaDef.items, "$.data", issues, isStrict);
          }
        }

        if (schemaDef.properties && !schemaDef.envelope) {
          validateNode(responseBody, schemaDef, "$", issues, isStrict);
        }
      } else if (!isError) {
        isError = true;
        issues.push({
          level: "error",
          path: "Payload",
          msg: "Resposta não é um objeto JSON válido.",
        });
      }

      const hasErrors = issues.some((iss) => iss.level === "error");
      const hasWarnings = issues.some((iss) => iss.level === "warning");
      if (hasErrors) {
        isError = true;
        failedCount++;
      } else if (hasWarnings || isWarning) {
        isWarning = true;
        warningCount++;
      } else {
        passedCount++;
      }
    } catch (err) {
      durationMs = Math.round(performance.now() - reqStart);
      isError = true;
      failedCount++;
      issues.push({
        level: "error",
        path: "Conexão",
        msg: `Falha de rede ou timeout: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    const outcome: ScenarioResult["outcome"] = isError
      ? "error"
      : isWarning
      ? "warning"
      : "success";
    const payloadSize = formatBytes(rawText.length);
    const time = new Date().toLocaleTimeString();

    callbacks.onScenario({
      id: `sc-${Date.now()}-${i}`,
      caseIndex: i + 1,
      totalCases,
      caseLabel: effectiveRoute,
      method: "GET",
      url: fullTargetUrl,
      status: responseStatus || 500,
      expectedStatus,
      acceptableStatuses,
      durationMs,
      payloadSize,
      outcome,
      issues,
      responseBody,
      time,
    });

    sessionLogs.push({
      time,
      type: outcome,
      message: `[${i + 1}/${totalCases}] GET ${fullTargetUrl} -> Status ${responseStatus} em ${durationMs} ms. ${
        issues.length ? `(${issues.length} notas)` : "OK"
      }`,
    });

    executionReport.push({
      title: effectiveRoute || cleanRoute || moduleData.route,
      method: "GET",
      status: responseStatus || 0,
      time: `${durationMs}ms`,
      size: payloadSize,
      structure: extractStructure(schemaDef),
    });
  }

  const totalDuration = Math.round(performance.now() - startTime);
  const finalStatus: "passed" | "warning" | "failed" =
    failedCount > 0 ? "failed" : warningCount > 0 ? "warning" : "passed";

  callbacks.onSummary(
    {
      moduleName: moduleData.name,
      targetRoute: moduleData.route,
      serverType: currentServerType,
      status: finalStatus,
      durationMs: totalDuration,
      passedCount,
      warningCount,
      failedCount,
      totalCases,
    },
    executionReport
  );

  callbacks.onStatus(
    finalStatus === "failed"
      ? "Concluído com falhas"
      : finalStatus === "warning"
      ? "Concluído com avisos"
      : "Concluído com sucesso",
    finalStatus === "failed" ? "error" : finalStatus === "warning" ? "warning" : "success"
  );

  try {
    await api.saveRun({
      moduleId: moduleData.id,
      moduleName: moduleData.name,
      moduleType: moduleData.category || "Geral",
      serverType: currentServerType,
      serverHost: baseUrl,
      projectId: moduleData.project_id || projectId || "site",
      status: finalStatus,
      passedCount,
      warningCount,
      failedCount,
      durationMs: totalDuration,
      logs: sessionLogs,
    });
    callbacks.onRunSaved?.();
  } catch (e) {
    console.error("Falha ao salvar run no SQLite:", e);
  }

  return {
    status: finalStatus,
    passedCount,
    warningCount,
    failedCount,
    durationMs: totalDuration,
    report: executionReport,
  };
}
