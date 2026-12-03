export default function DashboardRouteLoading() {
  return (
    <div className="min-h-screen bg-[#03060F] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6 animate-pulse">
        <div className="h-40 rounded-3xl border border-white/10 bg-white/[0.03]" />
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
          <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
          <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
          <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="h-44 rounded-3xl border border-white/10 bg-white/[0.03]" />
          <div className="h-44 rounded-3xl border border-white/10 bg-white/[0.03]" />
          <div className="h-44 rounded-3xl border border-white/10 bg-white/[0.03]" />
        </div>
      </div>
    </div>
  );
}
