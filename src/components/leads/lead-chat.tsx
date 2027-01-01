"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MessageSquare } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CONVERSATION_SELECT, normalizeConversation } from "@/lib/inbox/conversations";
import {
  applyMessageUpdate,
  applyRealtimeInsert,
  mergeFetchedPage,
  prependOlderMessages,
} from "@/lib/inbox/optimistic-messages";
import { useRealtime } from "@/hooks/use-realtime";
import { MessageThread } from "@/components/inbox/message-thread";
import type { Contact, Conversation, Message } from "@/types";
import { LeadComposer, LeadNoteCard, LeadPinnedNotes, useLeadActivity } from "./lead-activity";

/** The WhatsApp conversation of the lead's contact, same thread as the inbox. */
export function LeadChat({ contact }: { contact: Contact | null }) {
  const t = useTranslations("Lead");
  const supabase = createClient();
  const lead = useLeadActivity();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [resyncToken, setResyncToken] = useState(0);
  const contactId = contact?.id;

  const load = useCallback(async () => {
    if (!contactId) return setLoaded(true);
    const { data, error } = await supabase
      .from("conversations")
      .select(CONVERSATION_SELECT)
      .eq("contact_id", contactId)
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    if (error) console.error("[lead-chat]", error);
    if (data) setConversation(normalizeConversation(data));
    setLoaded(true);
  }, [supabase, contactId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Catch up on messages missed while the tab was in the background.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && setResyncToken((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useRealtime({
    channelName: `lead-chat-${contactId ?? "none"}`,
    enabled: !!contactId,
    onMessageEvent: ({ eventType, new: msg }) => {
      if (!conversation || msg.conversation_id !== conversation.id) return;
      if (eventType === "INSERT") setMessages((prev) => applyRealtimeInsert(prev, msg));
      if (eventType === "UPDATE") setMessages((prev) => applyMessageUpdate(prev, msg.id, msg));
    },
    onConversationEvent: ({ eventType, new: conv }) => {
      if (conversation && conv.id === conversation.id && eventType === "UPDATE")
        setConversation((prev) => (prev ? { ...prev, ...conv } : prev));
      // The client's first message opens the conversation.
      else if (!conversation && eventType === "INSERT" && conv.contact_id === contactId) void load();
    },
  });

  if (!conversation || !contact) {
    const digits = contact?.phone?.replace(/\D/g, "");
    return (
      <div className="flex h-full flex-col bg-background bg-[url('/inbox-doodle.svg')] bg-repeat">
        <LeadPinnedNotes />
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
        {loaded && (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <MessageSquare className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">{t("noChat")}</p>
            <p className="max-w-sm text-xs text-muted-foreground">{t("noChatHint")}</p>
            {digits && (
              <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" className="mt-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                {t("openWhatsApp")}
              </a>
            )}
          </div>
        )}
        {lead?.notes.filter((n) => !n.pinned_at).map((note) => <LeadNoteCard key={note.id} note={note} />)}
        </div>
        <LeadComposer />
      </div>
    );
  }

  return (
    <MessageThread
      conversation={conversation}
      contact={contact}
      messages={messages}
      onMessagesLoaded={(rows, id) => setMessages((prev) => mergeFetchedPage(prev, rows, id))}
      onOlderMessagesLoaded={(older) => setMessages((prev) => prependOlderMessages(prev, older))}
      onNewMessage={(msg) => setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))}
      onUpdateMessage={(id, updates) => setMessages((prev) => applyMessageUpdate(prev, id, updates))}
      onStatusChange={(_, status) => setConversation((prev) => (prev ? { ...prev, status } : prev))}
      onAssignChange={(_, agent) =>
        setConversation((prev) => (prev ? { ...prev, assigned_agent_id: agent ?? undefined } : prev))
      }
      resyncToken={resyncToken}
      onRefresh={() => setResyncToken((n) => n + 1)}
    />
  );
}
