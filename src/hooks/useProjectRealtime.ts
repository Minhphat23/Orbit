"use client";

import { useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";

export function useProjectRealtime(
  projectId: string | undefined,
  onChange: () => void
): void {
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!projectId) return;

    const channel = supabase
      .channel(`project-realtime-${projectId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `project_id=eq.${projectId}`,
        },
        () => {
          onChangeRef.current();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [projectId]);
}
