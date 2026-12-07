export interface TestProject {
  id: string;
  name: string;
  description: string;
  icon: string;
  is_default: number;
  created_at?: string;
  updated_at?: string;
}

export interface ApiCredential {
  id: number;
  var_name: string;
  key_value: string;
  description: string;
  project_id: string;
  created_at?: string;
  updated_at?: string;
}

export interface TestEnvironment {
  id: number;
  name: string;
  type: "LOCAL" | "DEV" | "PROD" | "CUSTOM" | string;
  base_url: string;
  is_default: number;
  project_id: string;
  created_at?: string;
}

export interface SchemaNode {
  type?: string | string[];
  required?: boolean;
  nullable?: boolean;
  enum?: unknown[];
  properties?: Record<string, SchemaNode>;
  items?: SchemaNode;
  root_type?: "object" | "array";
  strict_mode?: boolean;
  envelope?: {
    properties?: Record<string, SchemaNode>;
  };
}

export interface FlatAttributeRow {
  id: string;
  name: string;
  type: string;
  required: boolean;
  nullable: boolean;
  enumStr: string;
}

export interface TestEndpoint {
  id: string;
  module_id?: string;
  route: string;
  use_base_route: boolean;
  query_params_str: string;
  path_params: Record<string, string>;
  expected_status: number;
  acceptable_statuses: string;
  schema_definition?: string | SchemaNode;
  schemaParsed?: SchemaNode;
  order_index?: number;
}

export interface TestModule {
  id: string;
  name: string;
  category: string;
  description: string;
  route: string;
  method: string;
  expected_status: number;
  acceptable_statuses: string;
  auth_type: "NONE" | "BASIC" | "BEARER" | "HEADER" | string;
  auth_key_var: string;
  auth_header_name: string;
  schema_definition?: string | SchemaNode;
  schemaParsed?: SchemaNode;
  timeout_ms: number;
  is_active: number;
  is_locked: number;
  order_index: number;
  project_id: string;
  base_route: string;
  global_path_params: Record<string, string>;
  endpoints: TestEndpoint[];
  casesCount: number;
}

export interface ValidationIssue {
  level: "error" | "warning";
  path: string;
  msg: string;
  count?: number;
}

export interface ScenarioResult {
  id: string;
  caseIndex: number;
  totalCases: number;
  caseLabel: string;
  method: string;
  url: string;
  status: number;
  expectedStatus: number;
  acceptableStatuses: number[];
  durationMs: number;
  payloadSize: string;
  outcome: "success" | "warning" | "error";
  issues: ValidationIssue[];
  responseBody: unknown;
  time: string;
}

export interface ExecutionReportEntry {
  title: string;
  method: string;
  status: number;
  time: string;
  size: string;
  structure: unknown;
}

export interface ExecutiveSummaryData {
  moduleName: string;
  targetRoute: string;
  serverType: string;
  status: "passed" | "warning" | "failed";
  durationMs: number;
  passedCount: number;
  warningCount: number;
  failedCount: number;
  totalCases: number;
}

export interface RunLogItem {
  time: string;
  type: "success" | "warning" | "error";
  message: string;
}

export interface TestRunSummary {
  id: number;
  module_id: string;
  module_name: string;
  module_type: string;
  server_type: string;
  server_host: string;
  project_id: string;
  status: "passed" | "warning" | "failed" | string;
  passed_count: number;
  warning_count: number;
  failed_count: number;
  duration_ms: number;
  created_at: string;
  logs?: RunLogItem[];
}

export interface TestStatisticsData {
  summary: {
    total_runs: number;
    passed_runs: number;
    warning_runs: number;
    failed_runs: number;
    avg_duration: number;
    min_duration: number;
    max_duration: number;
    success_rate: number;
  };
  services: Array<{
    module_id: string;
    module_name: string;
    module_type: string;
    runs_count: number;
    passed_count: number;
    warning_count: number;
    failed_count: number;
    avg_duration: number;
    min_duration: number;
    max_duration: number;
    success_rate: number;
  }>;
  timeline: Array<{
    id: number;
    module_name: string;
    module_type: string;
    server_type: string;
    status: string;
    duration_ms: number;
    created_at: string;
  }>;
}
