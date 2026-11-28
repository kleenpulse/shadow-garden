"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  createSupabaseBrowserClient,
  supabaseConfiguredClient,
} from "@/lib/supabase/client";

export type PresenceKind = "auth" | "anon";

interface OnlineCount {
  configured: boolean;
  ready: boolean;
  total: number;
}

function anonId(): string {
  const KEY = "sg_anon_id";
  let id = localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
  }
  return id;
}

export function useOnlineCount(kind: PresenceKind = "anon"): OnlineCount {
  const [total, setTotal] = useState(0);
  const [ready, setReady] = useState(false);
  const kindRef = useRef(kind);
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (!supabaseConfiguredClient) return;

    const supabase = createSupabaseBrowserClient();
    const channel = supabase.channel("presence:lobby", {
      config: { presence: { key: anonId() } },
    });

    channel.on("presence", { event: "sync" }, () => {
      setTotal(Object.keys(channel.presenceState()).length);
      setReady(true);
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        channelRef.current = channel;
        channel.track({ kind: kindRef.current });
      }
    });

    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    kindRef.current = kind;
    channelRef.current?.track({ kind });
  }, [kind]);

  return {
    configured: supabaseConfiguredClient,
    ready: supabaseConfiguredClient ? ready : true,
    total,
  };
}
