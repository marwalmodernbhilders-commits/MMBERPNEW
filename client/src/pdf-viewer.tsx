export function PdfViewer(props: { src: string; ariaLabel?: string; style?: React.CSSProperties }) {
  return <iframe src={props.src} title={props.ariaLabel || "PDF"} style={props.style} className="rounded-xl border border-[var(--border)]" />;
}
