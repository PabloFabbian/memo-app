export function Brand({ name }: { name: string }) {
  if (name.trim().toLowerCase() !== 'memo') return <>{name}</>;
  return (
    <span role="img" aria-label={name} className="inline-flex items-baseline font-extrabold tracking-[-0.045em]">
      mem
      <svg width="0.56em" height="0.56em" viewBox="0 0 10 10" aria-hidden="true" className="ml-[0.03em] flex-none">
        <circle cx="5" cy="5" r="4.2" fill="currentColor" />
      </svg>
    </span>
  );
}
