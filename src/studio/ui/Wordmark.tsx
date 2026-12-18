export function Wordmark({ size = 28 }: { size?: number }) {
  return (
    <span role="img" aria-label="studio" className="st-word" style={{ fontSize: size }}>
      studi
      <svg width="0.56em" height="0.56em" viewBox="0 0 10 10" aria-hidden="true">
        <circle cx="5" cy="5" r="3.9" fill="none" stroke="currentColor" strokeWidth="2.2" />
        <circle cx="5" cy="5" r="1.3" fill="var(--st-acc)" />
      </svg>
    </span>
  );
}
