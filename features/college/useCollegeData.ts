"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/utils";
import type { CollegeData } from "@/lib/college-types";
export function useCollegeData() {
  const [data, setData] = useState<CollegeData | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    const result = await api<CollegeData>("/api/college");
    setData(result);
    setError("");
  }, []);
  const reload = useCallback(() => {
    void refresh().catch((e) => setError(e.message));
  }, [refresh]);
  useEffect(() => {
    reload();
  }, [reload]);
  async function mutate(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      await api("/api/college", body);
      setNotice("Saved successfully.");
      try {
        await refresh();
      } catch {
        setError(
          "Your changes were saved, but the list could not refresh. Refresh the list to reload it.",
        );
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { data, error, busy, notice, mutate, reload, setError };
}
