import type { Language } from "./messages.ts";

// Plain names for what Core is doing inside a step (`Job.progress`, Core 1.20).
const en = {
  names: {
    lock: "Waiting for the server lock",
    preflight: "Checking what the server has",
    "install.docker": "Installing Docker, if it is missing",
    upload: "Copying the programs",
    start: "Downloading and starting the services",
    "backup.remote": "Backing up the server",
    "backup.local": "Backing up local data",
    "runtime.user.add": "Adding the user",
    "runtime.user.remove": "Removing the user",
    "config.persist": "Saving the configuration",
    "policy.users": "Updating access rules",
    "policy.quota": "Updating traffic limits",
    "quota.reset": "Resetting traffic",
    "subscriptions.refresh": "Updating subscriptions",
    notify: "Sending a notification",
    verify: "Checking the result",
  } as Record<string, string>,
  working: "Working",
  on: "{phase} on {server}",
  attempt: "attempt {n}",
};
const ru: typeof en = {
  names: {
    lock: "Ждём блокировку сервера",
    preflight: "Проверяем, что есть на сервере",
    "install.docker": "Устанавливаем Docker, если его нет",
    upload: "Копируем программы",
    start: "Загружаем и запускаем службы",
    "backup.remote": "Делаем резервную копию сервера",
    "backup.local": "Делаем резервную копию локальных данных",
    "runtime.user.add": "Добавляем пользователя",
    "runtime.user.remove": "Удаляем пользователя",
    "config.persist": "Сохраняем конфигурацию",
    "policy.users": "Обновляем правила доступа",
    "policy.quota": "Обновляем лимиты трафика",
    "quota.reset": "Сбрасываем трафик",
    "subscriptions.refresh": "Обновляем подписки",
    notify: "Отправляем уведомление",
    verify: "Проверяем результат",
  },
  working: "Выполняется",
  on: "{phase} · {server}",
  attempt: "попытка {n}",
};
const zh: typeof en = {
  names: {
    lock: "正在等待服务器锁",
    preflight: "正在检查服务器",
    "install.docker": "正在安装 Docker（如果缺少）",
    upload: "正在复制程序",
    start: "正在下载并启动服务",
    "backup.remote": "正在备份服务器",
    "backup.local": "正在备份本地数据",
    "runtime.user.add": "正在添加用户",
    "runtime.user.remove": "正在删除用户",
    "config.persist": "正在保存配置",
    "policy.users": "正在更新访问规则",
    "policy.quota": "正在更新流量限制",
    "quota.reset": "正在重置流量",
    "subscriptions.refresh": "正在更新订阅",
    notify: "正在发送通知",
    verify: "正在检查结果",
  },
  working: "执行中",
  on: "{server}：{phase}",
  attempt: "第 {n} 次尝试",
};

export function phaseCopy(language: Language) {
  return language === "ru" ? ru : language === "zh" ? zh : en;
}

/** A plain name for a Core step; an unknown step reads "Working", never Core's own name. */
export function phaseName(step: string, language: Language) {
  const copy = phaseCopy(language);
  return Object.hasOwn(copy.names, step) ? copy.names[step] : copy.working;
}
