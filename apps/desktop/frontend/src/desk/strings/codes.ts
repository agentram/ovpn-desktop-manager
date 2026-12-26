import type { Language } from "./messages.ts";

/** Copies of the workspace, changes from another computer, settings and certificates (Core 2.2). */
export const codeTexts: Record<string, Record<Language, string>> = {
  COPY_FOLDER_MISSING: {
    en: "The folder for copies is not there. Connect the drive or choose another folder.",
    ru: "Папки для копий нет. Подключите диск или выберите другую папку.",
    zh: "副本文件夹不存在。请连接磁盘或选择其他文件夹。",
  },
  COPY_FILE_MISSING: {
    en: "There is no such file. Choose the file of the copy again.",
    ru: "Такого файла нет. Выберите файл копии ещё раз.",
    zh: "没有这个文件。请重新选择副本文件。",
  },
  COPY_PASSWORD_SHORT: {
    en: "The password needs at least 12 characters.",
    ru: "В пароле должно быть не меньше 12 символов.",
    zh: "密码至少需要 12 个字符。",
  },
  COPY_PASSWORD_INVALID: {
    en: "This password cannot be used. It must be one line and not longer than 1024 bytes.",
    ru: "Такой пароль использовать нельзя: он должен быть одной строкой и не длиннее 1024 байт.",
    zh: "无法使用此密码。密码必须为一行，且不超过 1024 字节。",
  },
  COPY_PASSWORD_WRONG: {
    en: "The password does not open this file. Use the one that was set when the copy was made. It cannot be reset.",
    ru: "Пароль не подходит к этому файлу. Нужен тот, который задали при создании копии. Сбросить его нельзя.",
    zh: "此密码无法打开该文件。请使用创建副本时设置的密码。密码无法重置。",
  },
  COPY_PASSWORD_NEEDED: {
    en: "Desk has no saved password for the copies. Type it again.",
    ru: "У Desk нет сохранённого пароля копий. Введите его ещё раз.",
    zh: "Desk 没有保存副本密码。请重新输入。",
  },
  KEYCHAIN_UNAVAILABLE: {
    en: "The keychain of this computer did not answer. Unlock it, or type the password.",
    ru: "Хранилище паролей этого компьютера не ответило. Разблокируйте его или введите пароль.",
    zh: "这台电脑的钥匙串没有响应。请解锁，或直接输入密码。",
  },
  COPY_DAMAGED: {
    en: "The file is damaged or not complete. Copy it again from where you keep it, or use another copy.",
    ru: "Файл повреждён или неполный. Скопируйте его ещё раз оттуда, где он хранится, или возьмите другую копию.",
    zh: "文件已损坏或不完整。请从保存位置重新复制，或使用其他副本。",
  },
  COPY_NOT_RECOGNIZED: {
    en: "This file is not a copy of a workspace. The name of a copy ends with .xkcopy.",
    ru: "Это не копия рабочих данных. Имя файла копии заканчивается на .xkcopy.",
    zh: "此文件不是工作区副本。副本文件名以 .xkcopy 结尾。",
  },
  COPY_RUNNING: {
    en: "A copy is being made right now. Wait until it is ready.",
    ru: "Копия уже делается. Подождите, пока она будет готова.",
    zh: "正在创建副本。请等待完成。",
  },
  COPY_SETTINGS_NOT_SAVED: {
    en: "The settings of the copies could not be saved on this computer. Check the free disk space.",
    ru: "Не удалось сохранить настройки копий на этом компьютере. Проверьте свободное место на диске.",
    zh: "无法在这台电脑上保存副本设置。请检查磁盘剩余空间。",
  },
  COPY_STATUS_UNAVAILABLE: {
    en: "Desk could not read when the last copy was made.",
    ru: "Desk не смог узнать, когда сделана последняя копия.",
    zh: "Desk 无法读取最近副本的时间。",
  },
  COPY_RESULT_UNKNOWN: {
    en: "The copy was written, but its report could not be read. Look into the folder.",
    ru: "Копия записана, но отчёт о ней прочитать не удалось. Проверьте папку.",
    zh: "副本已写入，但无法读取其报告。请查看文件夹。",
  },
  COMMAND_FAILED: {
    en: "It did not work, and nothing was changed. The details say why.",
    ru: "Не получилось, ничего не изменено. Причина указана в подробностях.",
    zh: "操作未成功，未做任何更改。详细信息中有原因。",
  },
  COMMAND_TIMEOUT: {
    en: "It took too long and was stopped. Check the drive and try again.",
    ru: "Это заняло слишком много времени и было остановлено. Проверьте диск и повторите.",
    zh: "操作耗时过长，已停止。请检查磁盘后重试。",
  },
  WORKSPACE_NOT_EMPTY: {
    en: "This computer already has servers or users, and Desk never replaces them with a copy. To replace them on purpose, use the command “xraykeeper workspace import” with --replace.",
    ru: "На этом компьютере уже есть серверы или пользователи, а заменять их копией Desk не станет. Чтобы заменить их намеренно, используйте команду «xraykeeper workspace import» с --replace.",
    zh: "这台电脑上已有服务器或用户，Desk 不会用副本替换它们。如需有意替换，请使用带 --replace 的命令 “xraykeeper workspace import”。",
  },
  WORKSPACE_UNREADABLE: {
    en: "The data on this computer could not be read, so nothing was restored.",
    ru: "Данные на этом компьютере прочитать не удалось, поэтому ничего не восстановлено.",
    zh: "无法读取这台电脑上的数据，因此未进行恢复。",
  },
  OPERATION_RUNNING: {
    en: "An operation is still running. Wait until it ends and try again.",
    ru: "Ещё выполняется операция. Дождитесь её окончания и повторите.",
    zh: "仍有操作正在运行。请等待结束后重试。",
  },
  DELIVERY_HELD: {
    en: "This workspace came from a copy, so its subscriptions wait. Open Users, compare the list and send the subscriptions. Then try again.",
    ru: "Эти данные восстановлены из копии, поэтому подписки ждут. Откройте «Пользователи», сверьте список и отправьте подписки. Затем повторите.",
    zh: "此工作区来自副本，因此订阅正在等待。请打开“用户”，核对列表并发送订阅，然后重试。",
  },
  STATE_OUTDATED: {
    en: "The server was changed from another computer, and this computer does not have that change. Nothing was changed on the server.",
    ru: "Сервер изменили с другого компьютера, и здесь этого изменения нет. На сервере ничего не изменено.",
    zh: "服务器已从另一台电脑更改，而这台电脑没有该更改。服务器未做任何更改。",
  },
  CHANGE_UNREADABLE: {
    en: "The server answers, but Desk could not read who changed it last. Nothing was changed. Check that the SSH user can use sudo without a password.",
    ru: "Сервер отвечает, но узнать, кто менял его последним, не удалось. Ничего не изменено. Проверьте, что SSH-пользователь может выполнять sudo без пароля.",
    zh: "服务器有响应，但 Desk 无法读取最近的更改来源。未做任何更改。请检查 SSH 用户是否可以免密码使用 sudo。",
  },
  SETTINGS_UNREADABLE: {
    en: "Desk could not read the settings that this server uses, such as the Telegram bot. Nothing was changed, because the next deploy would drop them. Check SSH access and try again.",
    ru: "Не удалось прочитать настройки, с которыми работает сервер, например бота Telegram. Ничего не изменено: следующее развёртывание потеряло бы их. Проверьте доступ по SSH и повторите.",
    zh: "Desk 无法读取此服务器正在使用的设置，例如 Telegram 机器人。未做任何更改，否则下次部署会丢失这些设置。请检查 SSH 访问后重试。",
  },
  SUBSCRIPTION_INFO_INVALID: {
    en: "The saved support contact or announcement is damaged. Save it again.",
    ru: "Сохранённые контакты поддержки или объявление повреждены. Сохраните их ещё раз.",
    zh: "已保存的支持联系方式或公告已损坏。请重新保存。",
  },
  CERTIFICATE_TERMS_REQUIRED: {
    en: "The certificate authority has terms. Read them and accept them to go on.",
    ru: "У центра сертификации есть условия. Прочитайте и примите их, чтобы продолжить.",
    zh: "证书颁发机构有使用条款。请阅读并接受后继续。",
  },
  CERTIFICATE_TERMS_CHANGED: {
    en: "The certificate authority wants you to do something on its own page first. Run “xraykeeper server certificate” in a terminal: it shows the link.",
    ru: "Центр сертификации просит сначала выполнить действие на его странице. Запустите в терминале «xraykeeper server certificate»: команда покажет ссылку.",
    zh: "证书颁发机构要求您先在其页面上完成操作。请在终端运行 “xraykeeper server certificate”，它会显示链接。",
  },
  CERTIFICATE_DOMAIN_ELSEWHERE: {
    en: "The domain does not lead to this server. Correct its DNS record, wait a few minutes and try again. A VPN on this computer can show wrong addresses: turn it off for the check.",
    ru: "Домен ведёт не на этот сервер. Исправьте запись DNS, подождите несколько минут и повторите. VPN на этом компьютере может показывать неверные адреса: отключите его на время проверки.",
    zh: "域名没有指向此服务器。请修正 DNS 记录，等待几分钟后重试。这台电脑上的 VPN 可能显示错误地址：检查时请关闭。",
  },
  CERTIFICATE_PORT_BUSY: {
    en: "Another program uses port 80 of the server. Stop it: the port must be free now and at each renewal.",
    ru: "Порт 80 сервера занят другой программой. Остановите её: порт нужен сейчас и при каждом продлении.",
    zh: "服务器的 80 端口被其他程序占用。请停止该程序：现在和每次续期时该端口都必须空闲。",
  },
  CERTIFICATE_PORT_CLOSED: {
    en: "The authority could not connect to port 80 of the server. Allow incoming TCP 80 in the provider's panel and in the firewall, and keep it open for renewals.",
    ru: "Центр сертификации не смог подключиться к порту 80 сервера. Разрешите входящий TCP 80 в панели провайдера и в файрволе и не закрывайте его: он нужен для продления.",
    zh: "颁发机构无法连接服务器的 80 端口。请在服务商面板和防火墙中允许 TCP 80 入站，并保持开放以便续期。",
  },
  CERTIFICATE_WRONG_ANSWER: {
    en: "Something else answered for the domain. Every address of the domain, also an IPv6 one, must be this server, without a proxy or CDN before it.",
    ru: "За домен ответил кто-то другой. Все адреса домена, в том числе IPv6, должны вести на этот сервер, без прокси и CDN перед ним.",
    zh: "域名由其他服务响应。域名的所有地址（包括 IPv6）都必须是此服务器，且前面没有代理或 CDN。",
  },
  CERTIFICATE_RATE_LIMITED: {
    en: "The authority does not take more attempts for now. Wait at least an hour and fix the earlier problem first.",
    ru: "Центр сертификации пока не принимает новые попытки. Подождите не меньше часа и сначала устраните прежнюю причину.",
    zh: "颁发机构暂时不接受更多尝试。请至少等待一小时，并先解决之前的问题。",
  },
  CERTIFICATE_CAA: {
    en: "A CAA record of the domain forbids this authority. Allow letsencrypt.org there, or remove the record.",
    ru: "Запись CAA домена запрещает этот центр сертификации. Разрешите в ней letsencrypt.org или удалите запись.",
    zh: "域名的 CAA 记录禁止此颁发机构。请在其中允许 letsencrypt.org，或删除该记录。",
  },
  CERTIFICATE_AUTHORITY_UNREACHABLE: {
    en: "The certificate authority did not answer the server. Check that the server can open HTTPS connections, and try later.",
    ru: "Центр сертификации не ответил серверу. Проверьте, что сервер может открывать HTTPS-соединения, и повторите позже.",
    zh: "证书颁发机构没有响应服务器。请检查服务器能否建立 HTTPS 连接，稍后再试。",
  },
  CERTIFICATE_REFUSED: {
    en: "The authority refused the certificate. Run “xraykeeper server certificate” in a terminal to see its answer.",
    ru: "Центр сертификации отказал в сертификате. Запустите в терминале «xraykeeper server certificate», чтобы увидеть ответ.",
    zh: "颁发机构拒绝签发证书。请在终端运行 “xraykeeper server certificate” 查看其回复。",
  },
  CERTIFICATE_FAILED: {
    en: "The certificate could not be saved on the server. Check its free disk space and try again.",
    ru: "Не удалось сохранить сертификат на сервере. Проверьте свободное место на нём и повторите.",
    zh: "无法在服务器上保存证书。请检查其磁盘剩余空间后重试。",
  },
  CERTIFICATE_NOT_MANAGED: {
    en: "The server has a certificate that XrayKeeper did not get, and it does not work for this domain now. Renew it where it comes from, or let XrayKeeper replace it.",
    ru: "На сервере есть сертификат, полученный не через XrayKeeper, и для этого домена он сейчас не подходит. Продлите его там, где он получен, или разрешите XrayKeeper заменить его.",
    zh: "服务器上有一个并非由 XrayKeeper 获取的证书，目前对该域名无效。请在其来源处续期，或让 XrayKeeper 替换它。",
  },
  RESTORE_RESULT_UNKNOWN: {
    en: "The restore ended, but Desk did not understand its report. Look at the servers and users before you do anything else. The details have the report.",
    ru: "Восстановление закончилось, но отчёт о нём Desk не понял. Сначала проверьте серверы и пользователей. Отчёт в подробностях.",
    zh: "恢复已结束，但 Desk 无法理解其报告。请先检查服务器和用户。报告见详细信息。",
  },
  OPERATION_RESULT_UNAVAILABLE: {
    en: "The operation ended well, but Desk could not read its answer. Close this window and open it again.",
    ru: "Операция завершилась успешно, но прочитать ответ не удалось. Закройте это окно и откройте снова.",
    zh: "操作已成功完成，但 Desk 无法读取其结果。请关闭此窗口后重新打开。",
  },
  SERVER_NOT_ACCEPTED: {
    en: "This server was adopted and waits for your answer, so nothing was changed on it. Run “xraykeeper server adopt --accept <server>” in a terminal: it shows the differences first.",
    ru: "Этот сервер принят из другого места и ждёт вашего ответа, поэтому на нём ничего не изменено. Запустите в терминале «xraykeeper server adopt --accept <сервер>»: сначала команда покажет отличия.",
    zh: "此服务器已被接管，正在等待您的确认，因此未做任何更改。请在终端运行 “xraykeeper server adopt --accept <服务器>”，它会先显示差异。",
  },
  USERS_NOT_COMPARED: {
    en: "This sends the subscriptions of the restored copy, and they wait until you have compared the list of users.",
    ru: "Это отправит подписки из восстановленной копии, а они ждут, пока вы не сверите список пользователей.",
    zh: "这会发送恢复的副本中的订阅，而它们正在等待您核对用户列表。",
  },
  DELIVERY_STATE_UNKNOWN: {
    en: "This sends subscriptions, and Desk could not check whether they wait after a restore. Compare the list of users first.",
    ru: "Это отправит подписки, а проверить, ждут ли они после восстановления, не удалось. Сначала сверьте список пользователей.",
    zh: "这会发送订阅，而 Desk 无法检查它们是否因恢复而等待。请先核对用户列表。",
  },
};
