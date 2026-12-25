import type { Action, Job, Result } from "./api";
import type { Language } from "./strings/messages.ts";
import { languageIndex } from "./strings/operator.ts";

export function commandHelp(action: Pick<Action, "id">): string {
  return `xraykeeper ${action.id.replaceAll(".", " ")} --help`;
}

const safePreviewFields = new Set(["server", "proxy", "backend", "from-server", "to-server", "version", "profile", "engine", "service", "json", "include-logs", "tail", "expect-status", "timeout", "max-bytes"]);
function shellValue(value: string) {
  if (!value) return "''";
  return /^[A-Za-z0-9_.:/-]+$/.test(value) ? value : "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

// Only recognized operator fields are shown. All other flag values use placeholders.
export function commandPreview(action: Action, values: Record<string, string>, args: string[]) {
  const positionals = action.arguments.map((field, index) =>
    previewValue(field.name, field.secret, args[index] || undefined),
  );
  const flags = action.fields
    .filter((field) => field.name in values || field.required)
    .map((field) => `--${field.name}=${previewValue(field.name, field.secret, values[field.name])}`);
  const argumentsAndFlags = positionals.some((value) => /^'?-/.test(value))
    ? [...flags, "--", ...positionals]
    : [...positionals, ...flags];
  return [`xraykeeper ${action.id.replaceAll(".", " ")}`, ...argumentsAndFlags].join(" ");
}
function previewValue(name: string, secret: boolean, value?: string) {
  if (!secret && value !== undefined && safePreviewFields.has(name) && !/[\x00-\x1f\x7f]/.test(value))
    return shellValue(value);
  return `<${name}>`;
}

const deployNeeded = new Set(["server.set-xray-version", "server.profile.enable", "server.profile.disable", "server.profile.switch"]);
export function requiresSeparateDeploy(action: string) {
  return deployNeeded.has(action);
}
export function deployCommand(server?: string) {
  const target = previewValue("server", false, server);
  return `xraykeeper deploy ${/^'?-/.test(target) ? "-- " : ""}${target}`;
}

export function maintenanceStages(action: string, language: Language) {
  if (action === "deploy") {
    return [
      ["Create and verify backups.", "Resolve runtime assets, render and upload the bundle over SSH.", "Validate staged Compose, TLS prerequisites and Xray configuration.", "Apply the bundle, bring services up and sync user policy.", "Check that the agent can reach the Xray API."],
      ["Создать и проверить резервные копии.", "Подготовить компоненты, собрать конфигурацию и загрузить её по SSH.", "Проверить Compose, требования TLS и конфигурацию Xray.", "Применить конфигурацию, запустить службы и синхронизировать политики пользователей.", "Убедиться, что агент видит API Xray."],
      ["创建并验证备份。", "准备运行组件并通过 SSH 上传部署包。", "验证暂存的 Compose、TLS 条件和 Xray 配置。", "应用部署包、启动服务并同步用户策略。", "检查代理程序能否访问 Xray API。"],
    ][languageIndex(language)];
  }
  if (action === "server.set-xray-version" || deployNeeded.has(action)) {
    return [
      ["Back up the local workspace.", "Save the desired setting in the workspace."],
      ["Создать локальную резервную копию.", "Сохранить новую настройку в рабочем пространстве."],
      ["备份本地工作区。", "在工作区保存目标设置。"],
    ][languageIndex(language)];
  }
  return [];
}

export interface ProfileRow {
  name: string;
  status: string;
  port: number;
  enabled: boolean;
  primary: boolean;
  description: string;
}
export function profileRows(result: Result): ProfileRow[] {
  const data = result.data;
  if (!data || typeof data !== "object" || !("profiles" in data) || !Array.isArray(data.profiles))
    return [];
  return data.profiles.filter((row): row is ProfileRow =>
    row && typeof row === "object" &&
    typeof row.name === "string" && typeof row.status === "string" &&
    Number.isInteger(row.port) && row.port > 0 && row.port <= 65535 &&
    typeof row.enabled === "boolean" && typeof row.primary === "boolean" &&
    typeof row.description === "string",
  );
}

export function actionValues(action: Action, values: Record<string, string> = {}) {
  return action.id === "doctor" && action.fields.some((field) => field.name === "json")
    ? { json: "true", ...values }
    : values;
}

export function diagnosticCode(error: unknown): string | undefined {
  const message = error instanceof Error ? error.message : String(error);
  return /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(message) && message.length <= 80 ? message : undefined;
}

export function activeOperation(job: Job) {
  return job.state === "queued" || job.state === "running";
}

const finishedSteps = new Set(["succeeded", "failed", "recovery_required", "blocked", "cancelled"]);
export function operationProgress(job: Job) {
  return {
    finished: job.steps.filter((step) => finishedSteps.has(step.state)).length,
    total: job.steps.length,
    current: activeOperation(job)
      ? job.steps.find((step) => ["backing_up", "applying", "running"].includes(step.state))
      : undefined,
  };
}

const checkLabels = { pass: "passed", warn: "warning", fail: "failed", skip: "skipped" } as const;
interface DiagnosticCheck {
  name: string;
  status: keyof typeof checkLabels;
  message: string;
  hint?: string;
}

export function diagnosticChecks(result: Result): DiagnosticCheck[] {
  let report = result.data;
  if (result.text) {
    try {
      report = JSON.parse(result.text);
    } catch {
      // Plain output remains available to the reader.
    }
  }
  if (!report || typeof report !== "object" || !("checks" in report) || !Array.isArray(report.checks))
    return [];
  return report.checks.filter((check): check is DiagnosticCheck =>
    check !== null && typeof check === "object" &&
    typeof check.name === "string" && typeof check.message === "string" && typeof check.status === "string" &&
    Object.hasOwn(checkLabels, check.status) &&
    (check.hint === undefined || typeof check.hint === "string"),
  );
}

export { checkLabels };
