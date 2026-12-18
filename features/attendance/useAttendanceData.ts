import { useEffect, useRef, useState } from "react";

/** Refresh on focus/minute; discard old requests on filter changes or logout. */
export function useAttendanceData<T>(url: string) {
  const [state, setState] = useState<{
    url: string;
    data: T | null;
    error: string;
    loading: boolean;
  }>({ url, data: null, error: "", loading: true });
  const refresh = useRef<() => Promise<T | null>>(async () => null);
  useEffect(() => {
    let active = true,
      requestId = 0,
      pending = 0;
    const controller = new AbortController();
    const load = async (): Promise<T | null> => {
      const id = ++requestId;
      pending++;
      setState((previous) => ({
        url,
        data: previous.url === url ? previous.data : null,
        error: "",
        loading: true,
      }));
      try {
        const response = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok)
          throw new Error(
            data.error || "Unable to load attendance. Please retry.",
          );
        if (active && id === requestId)
          setState({ url, data, error: "", loading: false });
        return data as T;
      } catch (error) {
        if (active && id === requestId)
          setState({
            url,
            data: null,
            loading: false,
            error:
              error instanceof Error
                ? error.message
                : "Unable to load attendance.",
          });
        return null;
      } finally {
        pending--;
      }
    };
    refresh.current = load;
    void load();
    const refreshVisible = () => {
      if (!document.hidden && !pending) void load();
    };
    const timer = window.setInterval(refreshVisible, 60000);
    window.addEventListener("focus", refreshVisible);
    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [url]);
  return {
    data: state.url === url ? state.data : null,
    error: state.url === url ? state.error : "",
    loading: state.url !== url || state.loading,
    reload: () => refresh.current(),
  };
}
