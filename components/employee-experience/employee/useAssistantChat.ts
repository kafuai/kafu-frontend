import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { ChatMessage } from "./types";

export function useAssistantChat(p: {
  isArabic: boolean;
  messages: ChatMessage[];
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  input: string;
  setInput: (v: string) => void;
  isTyping: boolean;
  setIsTyping: (v: boolean) => void;
  reloadRequests: () => Promise<void>;
}) {
  const locale = p.isArabic ? "ar" : "en";
  const time = () => new Intl.DateTimeFormat(p.isArabic ? "ar-SA" : "en-US", { hour: "2-digit", minute: "2-digit" }).format(new Date());
  const add = (type: "user" | "assistant", content: string, extra: Partial<ChatMessage> = {}) =>
    p.setMessages((c) => [...c, { id: `${type}-${Date.now()}`, type, content, time: time(), ...extra }]);
  const clearPending = (id: string) =>
    p.setMessages((c) => c.map((m) => (m.id === id ? { ...m, pending: undefined } : m)));

  async function call(body: object) {
    const res = await fetch("/api/employee-experience/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, locale }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.error ?? (p.isArabic ? "تعذر تنفيذ الطلب." : "Request failed."));
    return payload.data;
  }

  async function run(task: () => Promise<void>) {
    p.setIsTyping(true);
    try { await task(); }
    catch (e) { add("assistant", e instanceof Error ? e.message : "Error"); }
    finally { p.setIsTyping(false); }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = p.input.trim();
    if (!text || p.isTyping) return;
    const history = [
      ...p.messages.filter((m) => m.id !== "welcome").map((m) => ({
        role: m.type,
        content: m.pending ? `${m.content}\n${m.pending.summary}` : m.content,
      })),
      { role: "user", content: text },
    ].slice(-16);
    add("user", text);
    p.setInput("");
    await run(async () => {
      const data = await call({ messages: history });
      add("assistant", data.message, {
        pending: data.pending,
        sickForm: data.nextAction === "sick_leave_form" ? "open" : undefined,
      });
    });
  }

  async function confirmAction(messageId: string, token: string) {
    if (p.isTyping) return;
    clearPending(messageId); // prevents double submit
    await run(async () => {
      const data = await call({ confirmToken: token });
      add("assistant", data.message);
      await p.reloadRequests();
    });
  }

  return { handleSubmit, confirmAction, dismissAction: clearPending };
}