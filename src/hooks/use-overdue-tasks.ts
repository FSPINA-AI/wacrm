"use client";

import { useEffect, useState } from "react";
import { startOfDay } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** Overdue tasks assigned to the current user, for the sidebar badge. */
export function useOverdueTasks(): number {
  const { accountId, profile } = useAuth();
  const profileId = profile?.id;
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!accountId || !profileId) return;
    const supabase = createClient();
    let cancelled = false;

    const load = async () => {
      const now = new Date();
      const { count: overdue, error } = await supabase
        .from("tasks")
        .select("id", { count: "exact", head: true })
        .eq("account_id", accountId)
        .eq("assigned_to", profileId)
        .eq("status", "open")
        .or(
          `and(all_day.eq.false,due_at.lt.${now.toISOString()}),and(all_day.eq.true,due_at.lt.${startOfDay(now).toISOString()})`,
        );
      if (!cancelled && !error) setCount(overdue ?? 0);
    };

    void load();
    // Tasks become overdue by the clock alone, without any database event.
    const timer = setInterval(load, 60_000);
    const channel = supabase
      .channel(`tasks-overdue:${accountId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tasks" },
        () => void load(),
      )
      .subscribe();

    return () => {
      cancelled = true;
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [accountId, profileId]);

  return count;
}
