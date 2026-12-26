import type { Language } from "./messages.ts";

const site = "https://agentram.github.io/xraykeeper/";
const apk = "https://github.com/agentram/xraykeeper-android/releases/latest/download/xraykeeper-tunnel-android.apk";

const labels = {
  en: { title: "Invitation", hint: "A ready text with the app, the access and the steps. Send it to one person in a private chat.", language: "Language of the text", copy: "Copy invitation", copied: "Copied", check: "Check the connection" },
  ru: { title: "Приглашение", hint: "Готовый текст: приложение, доступ и шаги. Отправьте его одному человеку в личном чате.", language: "Язык текста", copy: "Скопировать приглашение", copied: "Скопировано", check: "Проверить подключение" },
  zh: { title: "邀请", hint: "包含应用、访问方式和步骤的完整文字。请在私聊中只发送给一个人。", language: "文字语言", copy: "复制邀请", copied: "已复制", check: "检查连接" },
};
export function invitationCopy(language: Language) {
  return labels[language];
}

export type AccessKind = "code" | "subscription" | "link";

/** What the shared text is, or undefined when a person cannot connect with it. */
export function accessKind(content: string): AccessKind | undefined {
  const text = content.trim();
  if (/\s/.test(text)) return undefined;
  if (text.startsWith("OT1:")) return "code";
  if (text.startsWith("https://")) return "subscription";
  if (/^(vless|hysteria2|hy2):\/\//.test(text)) return "link";
  return undefined;
}

/** A message for the person who gets the access: the app, three steps and a warning. */
export function invitation(content: string, language: Language): string | undefined {
  const kind = accessKind(content);
  if (!kind) return undefined;
  const access = content.trim();
  // Not every app knows Hysteria2, and the guide begins with apps for the other links.
  const hysteria = /^(hysteria2|hy2):/.test(access);
  const guide = `${site}doc.html?doc=${language === "ru" ? "clients-ru.md" : "clients.md"}`;
  const text = {
    en: {
      hello: "Here is your personal VPN access.",
      app: kind === "code" ? `1. Install XrayKeeper Tunnel on Android: ${apk}` : hysteria ? `1. Install an app that supports Hysteria2, for example XrayKeeper Tunnel 0.7.0 or later on Android, or Hiddify: ${guide}` : `1. Install the app for your device: ${guide}`,
      add: { code: "2. Copy the code below, open the app and add it from the clipboard. The code works once and for 30 minutes.", subscription: "2. Copy the link below and add it in the app as a subscription.", link: "2. Copy the link below and add it in the app from the clipboard." }[kind],
      connect: "3. Connect and open any website.",
      warning: "This access is only for you. Do not forward it: anyone who has it uses the VPN in your name.",
    },
    ru: {
      hello: "Это ваш личный доступ к VPN.",
      app: kind === "code" ? `1. Установите XrayKeeper Tunnel на Android: ${apk}` : hysteria ? `1. Установите приложение с поддержкой Hysteria2, например XrayKeeper Tunnel 0.7.0 или новее на Android либо Hiddify: ${guide}` : `1. Установите приложение для своего устройства: ${guide}`,
      add: { code: "2. Скопируйте код ниже, откройте приложение и добавьте его из буфера обмена. Код действует 30 минут и только один раз.", subscription: "2. Скопируйте ссылку ниже и добавьте её в приложении как подписку.", link: "2. Скопируйте ссылку ниже и добавьте её в приложении из буфера обмена." }[kind],
      connect: "3. Подключитесь и откройте любой сайт.",
      warning: "Доступ только для вас. Не пересылайте его: любой, у кого он есть, пользуется VPN от вашего имени.",
    },
    zh: {
      hello: "这是您的个人 VPN 访问权限。",
      app: kind === "code" ? `1. 在 Android 上安装 XrayKeeper Tunnel：${apk}` : hysteria ? `1. 安装支持 Hysteria2 的应用，例如 Android 上的 XrayKeeper Tunnel 0.7.0 及以上，或 Hiddify：${guide}` : `1. 为您的设备安装应用：${guide}`,
      add: { code: "2. 复制下面的代码，打开应用并从剪贴板添加。代码在 30 分钟内有效，且只能使用一次。", subscription: "2. 复制下面的链接，在应用中添加为订阅。", link: "2. 复制下面的链接，在应用中从剪贴板添加。" }[kind],
      connect: "3. 连接后打开任意网站。",
      warning: "此访问权限仅供您本人使用，请勿转发：任何拿到它的人都会以您的名义使用 VPN。",
    },
  }[language];
  return [text.hello, "", text.app, text.add, text.connect, "", access, "", text.warning].join("\n");
}
