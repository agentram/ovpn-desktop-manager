import type { Language } from "./messages.ts";
const en = {
  filters: "Show operations",
  all: "All",
  attention: "Needs attention",
  changes: "Changes",
  checks: "Checks",
  dismissed: "Dismissed",
  actions: "Next step",
  dismiss: "Dismiss",
  restore: "Restore",
  createAgain: "Create again",
  recreateHint: "No user was created. Create it again: this operation cannot be continued.",
  today: "Today",
  yesterday: "Yesterday",
  noMatches: "No operations match this filter.",
  findActions: "Every action is available from search. Press ⌘K or Ctrl+K on any screen.",
  openSearch: "Search actions",
};
const ru: typeof en = {
  filters: "Показать операции",
  all: "Все",
  attention: "Требуют внимания",
  changes: "Изменения",
  checks: "Проверки",
  dismissed: "Скрытые",
  actions: "Следующий шаг",
  dismiss: "Скрыть",
  restore: "Вернуть",
  createAgain: "Создать заново",
  recreateHint: "Пользователь не создан. Создайте его заново: эту операцию нельзя продолжить.",
  today: "Сегодня",
  yesterday: "Вчера",
  noMatches: "Нет операций для этого фильтра.",
  findActions: "Все действия доступны через поиск. Нажмите ⌘K или Ctrl+K на любом экране.",
  openSearch: "Найти действие",
};
const zh: typeof en = {
  filters: "显示操作",
  all: "全部",
  attention: "需要处理",
  changes: "更改",
  checks: "检查",
  dismissed: "已隐藏",
  actions: "下一步",
  dismiss: "隐藏",
  restore: "恢复",
  createAgain: "重新创建",
  recreateHint: "未创建用户。请重新创建：此操作无法继续。",
  today: "今天",
  yesterday: "昨天",
  noMatches: "没有符合此筛选条件的操作。",
  findActions: "所有操作都可以通过搜索找到。在任意页面按 ⌘K 或 Ctrl+K。",
  openSearch: "搜索操作",
};
const copy = { en, ru, zh };
export function activityCopy(language: Language) {
  return copy[language] ?? en;
}
