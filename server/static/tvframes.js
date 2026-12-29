// 取得電視畫面：拿到一張才要下一張，手機或網路慢時會自動降低張數，不會累積延遲
export function watch(show, active) {
  let after = -1, old = null, stopped = false;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  (async () => {
    while (!stopped) {
      if (!active()) { await wait(300); continue; }
      try {
        const r = await fetch("/api/tv/frame?after=" + after, { cache: "no-store" });
        if (r.status !== 200) { show(null); await wait(600); continue; }
        after = +r.headers.get("X-Frame");
        const url = URL.createObjectURL(await r.blob());
        show(url);
        if (old) setTimeout(URL.revokeObjectURL, 500, old);
        old = url;
      } catch { await wait(1500); }
    }
  })();
  return () => (stopped = true);
}
