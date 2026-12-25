import { createRoot } from "react-dom/client";
import "../src/style.css";
import "../src/desk/style.css";
import { messages } from "../src/desk/strings/messages";
import "./demo.css";

const notes = {
  en: ["Demo with sample data. Nothing leaves this page.", "Start over"],
  ru: ["Демо на вымышленных данных. Страница ничего не отправляет.", "Начать заново"],
  zh: ["使用示例数据的演示，不会发送任何内容。", "重新开始"],
};

// Stands under the code in place of the advice to share it only with its owner.
const testCode = {
  en: "This is a test code. It gives no access: scanning it opens a page about the demo. In the app you get a working code for your own server here.",
  ru: "Это тестовый код. Доступа он не даёт: при сканировании откроется страница о демо. В приложении здесь будет рабочий код для вашего сервера.",
  zh: "这是测试代码，不提供任何访问权限：扫描后会打开演示说明页面。在应用中，这里会显示您自己服务器的有效代码。",
};
for (const language of ["en", "ru", "zh"] as const) messages(language).sensitive = testCode[language];

// The page that embeds the demo picks its look: ?theme=light&lang=ru
const query = new URLSearchParams(location.search);
for (const [name, key, allowed] of [
  ["theme", "xraykeeper-desk.theme", ["dark", "light"]],
  ["lang", "xraykeeper-desk.language", ["en", "ru", "zh"]],
] as const) {
  const value = query.get(name);
  try {
    if (value && (allowed as readonly string[]).includes(value)) localStorage.setItem(key, value);
  } catch {
    // Without storage Desk starts in English with the dark theme.
  }
}

// Desk is a desktop app: a phone shows it zoomed out instead of squeezed.
if (screen.width < 900)
  document.querySelector('meta[name="viewport"]')?.setAttribute("content", "width=1100");

function Note() {
  const language = document.documentElement.lang.slice(0, 2) as keyof typeof notes;
  const [text, reset] = notes[language] ?? notes.en;
  return (
    <>
      <span>{text}</span>
      <button onClick={() => location.reload()}>{reset}</button>
    </>
  );
}

const { App } = await import("../src/desk/App");
createRoot(document.getElementById("root")!).render(<App />);
const host = document.createElement("aside");
host.className = "demo-note";
document.body.append(host);
const note = createRoot(host);
note.render(<Note />);
new MutationObserver(() => note.render(<Note key={document.documentElement.lang} />)).observe(document.documentElement, {
  attributeFilter: ["lang"],
});
