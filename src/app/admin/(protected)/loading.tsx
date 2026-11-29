export default function AdminLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando painel administrativo"
      className="space-y-6"
    >
      <div className="h-24 animate-pulse rounded-[14px] border border-slate-200 bg-white" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-32 animate-pulse rounded-[14px] border border-slate-200 bg-white"
          />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-[14px] border border-slate-200 bg-white" />
    </div>
  );
}
