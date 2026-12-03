export default function WorkspaceRouteLoading() {
  return (
    <div className="flex h-full w-full flex-col bg-[#030712] p-6">
      <div className="h-12 w-56 animate-pulse rounded-xl bg-white/[0.04]" />
      <div className="mt-6 flex-1 space-y-4">
        <div className="h-16 w-3/4 animate-pulse rounded-2xl bg-white/[0.03]" />
        <div className="h-16 w-1/2 animate-pulse rounded-2xl bg-white/[0.03]" />
        <div className="h-16 w-2/3 animate-pulse rounded-2xl bg-white/[0.03]" />
      </div>
    </div>
  );
}
