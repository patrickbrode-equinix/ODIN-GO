import { lazy, Suspense } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { PageGuard } from "../../router/PageGuard";

const AdminSettings = lazy(() => import("./AdminSettings"));

/** Shift plan settings. Operations has its own page; old links with ?bereich=operations still lead there. */
export default function OdinSettings() {
  const [params] = useSearchParams();
  if (params.get("bereich") === "operations") {
    const rest = new URLSearchParams(params);
    rest.delete("bereich");
    const query = rest.toString();
    return <Navigate to={`/odin-go/operations-admin${query ? `?${query}` : ""}`} replace />;
  }
  return (
    <Suspense fallback={<div className="flex h-40 items-center justify-center" aria-busy="true"><span className="ops-spin" /></div>}>
      <PageGuard pageKey="admin_settings" min="write"><AdminSettings /></PageGuard>
    </Suspense>
  );
}
