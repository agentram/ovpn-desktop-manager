import type { Language } from "./messages.ts";
const en = {
  filters: "Show users",
  filterAll: "All",
  filterOnline: "Online",
  filterAttention: "Needs attention",
  filterDisabled: "Disabled",
  accessEnds: "Access ends",
  noEndDate: "No end date",
  endsToday: "Ends today",
  endsIn: "In {n} days",
  endsInOne: "In 1 day",
  ended: "Ended",
  noMatches: "No users match this filter.",
  createAndShare: "Create and share",
  shareNext: "Preparing access to share…",
  serverDefault: "Server default",
  quotaPresets: "Traffic limit presets",
  expiryPresets: "Access end presets",
  gigabytes: "{n} GB",
  months1: "1 month",
  months3: "3 months",
  months12: "1 year",
};
const ru: typeof en = {
  filters: "Показать пользователей",
  filterAll: "Все",
  filterOnline: "Онлайн",
  filterAttention: "Внимание",
  filterDisabled: "Отключены",
  accessEnds: "Доступ до",
  noEndDate: "Без срока",
  endsToday: "Заканчивается сегодня",
  endsIn: "Через {n} дн.",
  endsInOne: "Через 1 дн.",
  ended: "Закончился",
  noMatches: "Нет пользователей под этот фильтр.",
  createAndShare: "Создать и поделиться",
  shareNext: "Готовим доступ, чтобы поделиться…",
  serverDefault: "По умолчанию сервера",
  quotaPresets: "Готовые лимиты трафика",
  expiryPresets: "Готовые сроки доступа",
  gigabytes: "{n} ГБ",
  months1: "1 месяц",
  months3: "3 месяца",
  months12: "1 год",
};
const zh: typeof en = {
  filters: "显示用户",
  filterAll: "全部",
  filterOnline: "在线",
  filterAttention: "需要关注",
  filterDisabled: "已停用",
  accessEnds: "访问截止",
  noEndDate: "无截止日期",
  endsToday: "今天结束",
  endsIn: "{n} 天后",
  endsInOne: "1 天后",
  ended: "已结束",
  noMatches: "没有符合此筛选的用户。",
  createAndShare: "创建并分享",
  shareNext: "正在准备分享的访问…",
  serverDefault: "服务器默认",
  quotaPresets: "流量限额预设",
  expiryPresets: "访问截止预设",
  gigabytes: "{n} GB",
  months1: "1 个月",
  months3: "3 个月",
  months12: "1 年",
};
const copy = { en, ru, zh };
export function usersCopy(language: Language) {
  return copy[language] ?? en;
}

/** "1 server", "2 servers": the number of servers with the right plural form. */
export function serverCount(n: number, language: Language): string {
  if (language === "zh") return `${n} 台服务器`;
  if (language === "ru") {
    const one = n % 10 === 1 && n % 100 !== 11;
    const few = [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100);
    return `${n} ${one ? "сервер" : few ? "сервера" : "серверов"}`;
  }
  return `${n} ${n === 1 ? "server" : "servers"}`;
}
