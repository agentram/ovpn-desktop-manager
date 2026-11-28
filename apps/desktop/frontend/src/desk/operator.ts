import type { Action, Job, Result } from "./api";
import type { Language } from "./i18n";

const en = {
  quickActions: "Quick actions",
  addUser: "Set an access end date or traffic limit.",
  addServer: "Connect over SSH and set up OVPN.",
  diagnose: "Choose a server and check its services.",
  runProbe: "Check VPN connection",
  probe: "Choose a user and test a VPN profile from this computer.",
  reviewServer: "Deploy OVPN release and configuration",
  setXray: "Change desired Xray version",
  reviewDeploy: "Review deploy",
  desiredXray: "Configured Xray version",
  plannedXrayImage: "Xray image in this plan",
  workerVersion: "Matched OVPN worker",
  currentCommand: "CLI equivalent for this operation",
  placeholders: "Placeholders stand for unset or private values.",
  nextCommand: "Separate next operation",
  stages: "What Desk does",
  runtimeAssetsUnavailable: "Required Linux runtime assets are unavailable. Use a Desk build with matching server assets or provide the required binaries.",
  profilePort: "Port",
  saveXray: "Save desired version",
  profileTable: "Configured profiles",
  profileType: "Profile type",
  profileEnabled: "Enabled",
  profileDisabled: "Disabled",
  profilePrimary: "Primary",
  runDoctor: "Run server diagnostics",
  cli: "CLI command and help",
  appliesChanges: "Changes are reviewed before they are applied.",
  readsStatus: "Runs a check or retrieves information.",
  defaultProfile: "Server default",
  startDetails: "Opening the workspace",
  inventory: "Could not refresh servers and users.",
  catalog: "Could not load available actions.",
  telemetry: "Could not refresh live status. Last readings may be out of date.",
  history: "Could not refresh diagnostic history.",
  jobs: "Could not refresh operation progress.",
  tryAgain: "Retry now",
  runAgain: "Run again",
  stale: "Stale",
  serviceState: "Service health",
  latestReading: "Last service check",
  connectionChecks: "Profile checks from this computer",
  agentUnavailable: "Agent status unavailable",
  xrayUnavailable: "Agent cannot reach the Xray API",
  xrayReady: "Agent can reach the Xray API",
  healthNext: "Check SSH access and services to find the cause.",
  activeOperations: "Operations in progress",
  latestOperation: "Latest operation",
  steps: "Steps",
  progress: "Completed steps",
  processing: "Running command",
  notStarted: "Not started",
  activity: "View activity",
  viewResult: "View result",
  fetchResultError: "Output is unavailable for this operation.",
  wrap: "Wrap lines",
  result: "Result",
  check: "Check",
  passed: "Passed",
  warning: "Warning",
  failed: "Failed",
  skipped: "Skipped",
};
const ru: typeof en = {
  quickActions: "Быстрые действия",
  addUser: "Задайте срок доступа или лимит трафика.",
  addServer: "Подключитесь по SSH и настройте OVPN.",
  diagnose: "Выберите сервер и проверьте его службы.",
  runProbe: "Проверить VPN-подключение",
  probe: "Выберите пользователя и проверьте VPN-профиль с этого компьютера.",
  reviewServer: "Развернуть релиз и конфигурацию OVPN",
  setXray: "Изменить заданную версию Xray",
  reviewDeploy: "Посмотреть план развёртывания",
  desiredXray: "Заданная версия Xray",
  plannedXrayImage: "Образ Xray в плане",
  workerVersion: "Версия OVPN worker",
  currentCommand: "Эквивалент этой операции в CLI",
  placeholders: "Поля в угловых скобках скрывают незаданные или приватные значения.",
  nextCommand: "Следующая отдельная операция",
  stages: "Этапы операции",
  runtimeAssetsUnavailable: "Нет необходимых бинарников для Linux. Используйте сборку Desk с подходящими серверными компонентами или укажите их вручную.",
  profilePort: "Порт",
  saveXray: "Сохранить заданную версию",
  profileTable: "Настроенные профили",
  profileType: "Тип профиля",
  profileEnabled: "Включён",
  profileDisabled: "Выключен",
  profilePrimary: "Основной",
  runDoctor: "Запустить диагностику сервера",
  cli: "Команда CLI и справка",
  appliesChanges: "Перед применением покажем план изменений.",
  readsStatus: "Выполняет проверку или запрашивает сведения.",
  defaultProfile: "По умолчанию на сервере",
  startDetails: "Открываем рабочее пространство",
  inventory: "Не удалось обновить серверы и пользователей.",
  catalog: "Не удалось загрузить список действий.",
  telemetry: "Не удалось обновить состояние. Последние данные могли устареть.",
  history: "Не удалось обновить историю диагностики.",
  jobs: "Не удалось обновить ход операций.",
  tryAgain: "Повторить сейчас",
  runAgain: "Запустить снова",
  stale: "Данные устарели",
  serviceState: "Состояние служб",
  latestReading: "Последняя проверка служб",
  connectionChecks: "Проверки профилей с этого компьютера",
  agentUnavailable: "Нет данных от агента",
  xrayUnavailable: "Агент не видит API Xray",
  xrayReady: "API Xray доступен агенту",
  healthNext: "Проверьте доступ по SSH и состояние служб.",
  activeOperations: "Операции в работе",
  latestOperation: "Последняя операция",
  steps: "Шаги",
  progress: "Завершённые шаги",
  processing: "Выполняется команда",
  notStarted: "Не запущено",
  activity: "Открыть журнал операций",
  viewResult: "Открыть результат",
  fetchResultError: "Вывод этой операции недоступен.",
  wrap: "Переносить строки",
  result: "Результат",
  check: "Проверка",
  passed: "Пройдена",
  warning: "Предупреждение",
  failed: "Ошибка",
  skipped: "Пропущена",
};
const zh: typeof en = {
  quickActions: "快捷操作",
  addUser: "设置访问截止日期或流量上限。",
  addServer: "通过 SSH 连接并设置 OVPN。",
  diagnose: "选择服务器并检查其服务。",
  runProbe: "检查 VPN 连接",
  probe: "选择用户并从此电脑检查 VPN 配置。",
  reviewServer: "部署 OVPN 发行版和配置",
  setXray: "更改目标 Xray 版本",
  reviewDeploy: "查看部署计划",
  desiredXray: "已配置的 Xray 版本",
  plannedXrayImage: "计划使用的 Xray 镜像",
  workerVersion: "匹配的 OVPN 工作进程版本",
  currentCommand: "本次操作对应的 CLI 命令",
  placeholders: "尖括号表示未设置或私密的值。",
  nextCommand: "后续单独操作",
  stages: "操作步骤",
  runtimeAssetsUnavailable: "缺少所需的 Linux 运行组件。请使用包含匹配服务器组件的 Desk 构建，或提供所需的二进制文件。",
  profilePort: "端口",
  saveXray: "保存目标版本",
  profileTable: "已配置的连接方式",
  profileType: "配置类型",
  profileEnabled: "已启用",
  profileDisabled: "已禁用",
  profilePrimary: "主要",
  runDoctor: "运行服务器诊断",
  cli: "CLI 命令与帮助",
  appliesChanges: "应用更改之前会显示计划。",
  readsStatus: "运行检查或获取信息。",
  defaultProfile: "服务器默认配置",
  startDetails: "正在打开工作区",
  inventory: "无法刷新服务器和用户。",
  catalog: "无法加载可用操作。",
  telemetry: "无法刷新实时状态。最近的读数可能已过时。",
  history: "无法刷新诊断历史。",
  jobs: "无法刷新操作进度。",
  tryAgain: "立即重试",
  runAgain: "再次运行",
  stale: "数据已过时",
  serviceState: "服务状态",
  latestReading: "上次服务检查",
  connectionChecks: "此电脑上的配置检查",
  agentUnavailable: "代理程序状态不可用",
  xrayUnavailable: "代理程序无法访问 Xray API",
  xrayReady: "代理程序可以访问 Xray API",
  healthNext: "检查 SSH 访问和服务状态以查找原因。",
  activeOperations: "正在运行的操作",
  latestOperation: "最近的操作",
  steps: "步骤",
  progress: "已完成的步骤",
  processing: "正在运行命令",
  notStarted: "未启动",
  activity: "查看操作记录",
  viewResult: "查看结果",
  fetchResultError: "此操作的输出不可用。",
  wrap: "自动换行",
  result: "结果",
  check: "检查",
  passed: "通过",
  warning: "警告",
  failed: "失败",
  skipped: "已跳过",
};
export function operatorCopy(language: Language) {
  return language === "ru" ? ru : language === "zh" ? zh : en;
}

const operatorDescriptions: Record<string, [string, string, string]> = {
  deploy: [
    "Deploys the OVPN runtime and saved configuration over SSH. Existing services can restart.",
    "Развёртывает компоненты OVPN и сохранённую конфигурацию по SSH. Работающие службы могут перезапуститься.",
    "通过 SSH 部署 OVPN 运行组件和已保存的配置。现有服务可能会重启。",
  ],
  doctor: [
    "Checks SSH, configuration and OVPN services, then suggests what to check next.",
    "Проверяет SSH, конфигурацию и службы OVPN. В отчёте предлагает, что проверить дальше.",
    "检查 SSH、配置和 OVPN 服务，并给出后续排查建议。",
  ],
  "server.set-xray-version": [
    "Saves the desired Xray image tag in this workspace. Review and run a separate OVPN deploy to change the running version.",
    "Сохраняет выбранный тег образа Xray в рабочем пространстве. Для смены работающей версии отдельно подтвердите развёртывание OVPN.",
    "在工作区保存目标 Xray 镜像标签。要更改运行版本，请另行查看并确认 OVPN 部署。",
  ],
  "server.profile.list": [
    "Shows the connection methods saved in this workspace, including which are enabled and which is primary.",
    "Показывает сохранённые способы подключения, включая включённые и основной.",
    "显示工作区保存的连接方式，包括已启用方式和主配置。",
  ],
  "server.profile.enable": [
    "Enables this connection method in the workspace. Deploy OVPN separately before using its links.",
    "Включает способ подключения в рабочем пространстве. Перед использованием ссылок отдельно разверните OVPN.",
    "在工作区启用连接方式。使用对应链接前，请另行部署 OVPN。",
  ],
  "server.profile.disable": [
    "Disables this connection method in the workspace. A separate OVPN deploy applies the change to the server.",
    "Выключает способ подключения в рабочем пространстве. Изменение на сервере применяется отдельным развёртыванием OVPN.",
    "在工作区禁用连接方式。请另行部署 OVPN 以在服务器上应用更改。",
  ],
  "server.profile.switch": [
    "Changes the primary method for new links in the workspace. Deploy OVPN separately to apply the server configuration.",
    "Меняет основной способ для новых ссылок в рабочем пространстве. Конфигурация на сервере применяется отдельным развёртыванием OVPN.",
    "在工作区更改新链接的主连接方式。请另行部署 OVPN 以应用服务器配置。",
  ],
  "server.ha-apply": [
    "Applies the backend configuration first, then the entry server, and verifies the pool.",
    "Применяет конфигурацию серверов пула, затем входного сервера. В конце проверяет пул.",
    "先应用后端服务器配置，再应用入口配置并验证后端池。",
  ],
  "server.status": ["Shows the state of OVPN services on the server.", "Показывает состояние служб OVPN на сервере.", "显示服务器上的 OVPN 服务状态。"],
  "server.test": ["Checks SSH access and server requirements.", "Проверяет SSH-доступ и системные требования сервера.", "检查 SSH 访问和服务器系统要求。"],
  "server.logs": ["Shows recent log entries from the selected service.", "Показывает последние записи выбранной службы.", "显示所选服务器服务的最近日志。"],
  "server.backup": ["Creates a backup of the workspace and the server runtime.", "Создаёт резервную копию рабочего пространства и компонентов сервера.", "备份工作区和服务器运行组件。"],
  restart: ["Restarts Xray and the OVPN agent on the server.", "Перезапускает Xray и агент OVPN на сервере.", "重启服务器上的 Xray 和 OVPN 代理程序。"],
  "user.link": ["Shows the connection link for the selected server and user.", "Показывает ссылку подключения для выбранных сервера и пользователя.", "显示所选服务器和用户的连接链接。"],
  "user.probe": ["Tests HTTPS through the chosen VPN profile from this computer.", "Проверяет HTTPS через выбранный VPN-профиль с этого компьютера.", "从此电脑通过所选 VPN 配置检查 HTTPS。"],
};

function languageIndex(language: Language) {
  return language === "ru" ? 1 : language === "zh" ? 2 : 0;
}

export function actionDescription(action: Action, language: Language) {
  return operatorDescriptions[action.id]?.[languageIndex(language)] ?? action.description;
}

export function commandHelp(action: Pick<Action, "id">): string {
  return `ovpn ${action.id.replaceAll(".", " ")} --help`;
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
  return [`ovpn ${action.id.replaceAll(".", " ")}`, ...argumentsAndFlags].join(" ");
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
  return `ovpn deploy ${/^'?-/.test(target) ? "-- " : ""}${target}`;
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
