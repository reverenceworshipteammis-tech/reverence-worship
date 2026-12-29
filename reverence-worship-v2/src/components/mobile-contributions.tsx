import { useEffect, useState } from "react";
import type { getContributionOverview } from "@/lib/member-contributions";
import { MyContributionsClient } from "./my-contributions-client";

type Overview = Awaited<ReturnType<typeof getContributionOverview>>;
type Data = {
  overview: Overview;
};

export function MobileContributions({ request }: {
  request: (path: string, options: RequestInit) => Promise<Data | { ok: boolean; message: string }>;
}) {
  const [year, setYear] = useState<number>();
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Data>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const path = "/api/mobile/contributions" + (year ? "?year=" + year : "");
    request(path, { signal: controller.signal }).then((response) => {
      if (!("overview" in response)) throw new Error();
      if (!controller.signal.aborted) setData(response);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [request, year, revision]);

  function changeYear(value: number) {
    if (value === data?.overview.currentYear) return;
    setYear(value);
    setData(undefined);
  }

  async function save(form: FormData) {
    const selected = Number(form.get("year"));
    const result = await request("/api/mobile/contributions", {
      method: "POST",
      body: JSON.stringify({ year: selected, amount: form.get("annual_amount") }),
    });
    if (!("ok" in result)) throw new Error();
    if (result.ok) {
      setYear(selected);
      setRevision((current) => current + 1);
    }
    return result;
  }

  if (failed) return (
    <div role="alert" className="rounded-2xl bg-white p-5 text-center text-sm">
      <p>Couldn’t load your contributions.</p>
      <button onClick={() => { setFailed(false); setRevision((current) => current + 1); }}
        className="mt-3 rounded-xl bg-blue-700 px-5 font-bold text-white">Try again</button>
    </div>
  );
  if (!data) return <p role="status" className="py-8 text-center text-sm text-slate-600">Loading contributions…</p>;

  return <MyContributionsClient {...data.overview} mobile={{ changeYear, save }} />;
}
