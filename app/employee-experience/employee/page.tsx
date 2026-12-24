"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useLocalization } from "@/components/localization/LocalizationContext";

// Components
import PageHeader from "@/components/employee-experience/employee/PageHeader";
import LeaveBalanceCard from "@/components/employee-experience/employee/LeaveBalanceCard";
import ChatArea from "@/components/employee-experience/employee/ChatArea";
import Sidebar from "@/components/employee-experience/employee/Sidebar";
import { useAssistantChat } from "@/components/employee-experience/employee/useAssistantChat";

// Hooks & Types
import { useAppCopy } from "@/components/employee-experience/employee/useAppCopy";
import {
  ChatMessage,
  HRRequest,
  HRRequestStatus,
  LeaveBalance,
  RequestCategory,
  SickFormState,
} from "@/components/employee-experience/employee/types";

export default function EmployeeExperiencePage() {
  const { locale } = useLocalization();
  const isArabic = locale === "ar";
  const { copy } = useAppCopy(isArabic);

  const initialMessages: ChatMessage[] = [
    {
      id: "welcome",
      type: "assistant",
      content: copy.welcomeMessage,
      time: isArabic ? "الآن" : "Now",
    },
  ];

  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [requests, setRequests] = useState<HRRequest[]>([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<RequestCategory | "all">("all");
  const [balance, setBalance] = useState<LeaveBalance | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);

  // Update welcome message on locale change
  useEffect(() => {
    setMessages((current) =>
      current.map((message) =>
        message.id === "welcome"
          ? {
              ...message,
              content: copy.welcomeMessage,
              time: isArabic ? "الآن" : "Now",
            }
          : message
      )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isArabic]);

  function getTime() {
    return new Intl.DateTimeFormat(isArabic ? "ar-SA" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date());
  }

  function mapApiStatusToHRStatus(status: string): HRRequestStatus {
    if (status === "approved") return "approved";
    if (status === "rejected") return "rejected";
    if (status === "cancelled") return "cancelled";
    return "pending";
  }

  async function loadMyRequests() {
    try {
      const response = await fetch("/api/employee-experience?mine=true", { method: "GET" });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to load requests.");
      }

      const mapped: HRRequest[] = (payload.data ?? []).map((item: any) => ({
        id: item.id,
        category: item.requestType,
        status: mapApiStatusToHRStatus(item.status),
        createdAt: item.createdAt,
        reviewedByName: item.reviewedByName ?? null,
        reviewedAt: item.reviewedAt ?? null,
        startDate: item.startDate ? Number(item.startDate) : null,
        endDate: item.endDate ? Number(item.endDate) : null,
        leaveType: item.leaveType ?? null,
      }));

      setRequests(mapped);
      setBalance(payload.balance ?? null);
    } catch (error) {
      console.error("Failed to load employee requests:", error);
    } finally {
      setInitialLoading(false);
    }
  }

  useEffect(() => {
    loadMyRequests();

    // لا نحدّث والتبويب مخفي، ونحدّث فورًا عند الرجوع للتطبيق (الجوال يوقف التايمر بالخلفية)
    const refresh = () => {
      if (document.visibilityState === "visible") void loadMyRequests();
    };
    const interval = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setSickFormState(messageId: string, state: SickFormState) {
    setMessages((current) =>
      current.map((m) => (m.id === messageId ? { ...m, sickForm: state } : m))
    );
  }

  async function handleSickSuccess(messageId: string, text: string) {
    setSickFormState(messageId, "submitted");
    setMessages((c) => [
      ...c,
      {
        id: `assistant-${Date.now()}`,
        type: "assistant",
        content: text,
        category: "leave",
        requestType: "request",
        time: getTime(),
      },
    ]);
    await loadMyRequests();
  }

  function setPermissionFormState(messageId: string, state: SickFormState) {
    setMessages((current) =>
      current.map((m) => (m.id === messageId ? { ...m, permissionForm: state } : m))
    );
  }

  async function handlePermissionSuccess(messageId: string, text: string) {
    setPermissionFormState(messageId, "submitted");
    setMessages((c) => [
      ...c,
      {
        id: `assistant-${Date.now()}`,
        type: "assistant",
        content: text,
        category: "permission",
        requestType: "request",
        time: getTime(),
      },
    ]);
    await loadMyRequests();
  }

  // على الجوال القائمة الجانبية تحت الشات: عند اختيار خدمة نكتب النص ونرجّع المستخدم للشات
  function pickPrompt(value: string) {
    setInput(value);
    document
      .getElementById("employee-chat")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const { handleSubmit, confirmAction, dismissAction } = useAssistantChat({
    isArabic,
    messages,
    setMessages,
    input,
    setInput,
    isTyping,
    setIsTyping,
    reloadRequests: loadMyRequests,
  });

  return (
    <main
      dir={isArabic ? "rtl" : "ltr"}
      className="min-h-[calc(100dvh-64px)] bg-[var(--background)] px-4 py-4 sm:px-6 sm:py-5 lg:px-8"
    >
      <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-4 sm:gap-5">

        <PageHeader isArabic={isArabic} />

        <LeaveBalanceCard
          balance={balance}
          initialLoading={initialLoading}
          isArabic={isArabic}
        />

        <section className="grid grid-cols-1 gap-4 sm:gap-5 xl:min-h-[680px] xl:grid-cols-[minmax(0,1fr)_360px]">

          <ChatArea
            isArabic={isArabic}
            messages={messages}
            input={input}
            setInput={setInput}
            isTyping={isTyping}
            handleSubmit={handleSubmit}
            confirmAction={confirmAction}
            dismissAction={dismissAction}
            setSickFormState={setSickFormState}
            handleSickSuccess={handleSickSuccess}
            setPermissionFormState={setPermissionFormState}
            handlePermissionSuccess={handlePermissionSuccess}
          />

          <Sidebar
            isArabic={isArabic}
            requests={requests}
            initialLoading={initialLoading}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            setInput={pickPrompt}
          />

        </section>

        {/* Footer Note */}
        <div className="flex items-center justify-center gap-2 pb-2 text-center text-[11px] text-slate-400">
          <CheckCircle2 size={12} className="shrink-0 text-emerald-500" />
          {copy.footerNote}
        </div>

      </div>
    </main>
  );
}